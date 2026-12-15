#!/usr/bin/env node
// End-to-end checks in headless Chromium:
//   1. mock tracker: demo loads, every content item builds, particles run, tap → burst
//   2. MindAR: a fake webcam feed showing the test card → target found → content shown
//   3. studio (if built): log in, create a project, add content, compile a target, publish
//
//   node tests/e2e/run.mjs [--skip-build] [--only mock|mindar|studio]
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync, spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../scripts/browser.mjs';
import { serveDir } from '../../scripts/static-server.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const out = join(here, '.out');
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
mkdirSync(out, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ' — ' + detail : ''}`);
};

if (!args.includes('--skip-build')) {
  console.log('building viewer…');
  execSync('npm run build -w @tether/viewer', { cwd: root, stdio: 'inherit' });
}

// static site = viewer build + demo manifest/assets (what a studio export produces)
const site = join(out, 'site');
rmSync(site, { recursive: true, force: true });
cpSync(join(root, 'apps/viewer/dist'), site, { recursive: true });
cpSync(join(root, 'examples/demo/manifest.json'), join(site, 'manifest.json'));
cpSync(join(root, 'examples/demo/assets'), join(site, 'assets'), { recursive: true });
// Playwright's Chromium has no H.264: test the video pipeline with a VP9 copy of the demo clip
const webm = join(out, 'orb-stacked.webm');
if (!existsSync(webm)) {
  execSync(`ffmpeg -y -loglevel error -i "${join(root, 'examples/demo/assets/orb-stacked.mp4')}" -c:v libvpx-vp9 -b:v 600k "${webm}"`);
}
cpSync(webm, join(site, 'assets/orb-stacked.webm'));
const demo = JSON.parse(readFileSync(join(site, 'manifest.json'), 'utf8'));
for (const t of demo.targets) for (const c of t.content) if (c.src === 'assets/orb-stacked.mp4') c.src = 'assets/orb-stacked.webm';
writeFileSync(join(site, 'manifest.json'), JSON.stringify(demo, null, 2));
const server = await serveDir(site);
const base = `http://127.0.0.1:${server.address().port}`;

// fake webcam: the test card drifting over a noisy background
const cam = join(out, 'camera.y4m');
if (!existsSync(cam)) {
  console.log('rendering fake camera feed…');
  execSync(
    `ffmpeg -y -loglevel error -f lavfi -i "color=c=0x202428:s=640x480:d=8:r=15,noise=alls=12:allf=t" ` +
      `-loop 1 -i "${join(root, 'examples/demo/assets/poster.jpg')}" ` +
      `-filter_complex "[1:v]scale=270:360[p];[0:v][p]overlay=x='185+18*sin(t*1.3)':y='60+10*cos(t)':shortest=1,format=yuv420p" ` +
      `-t 8 -pix_fmt yuv420p "${cam}"`,
    { stdio: 'inherit' },
  );
}

const gl = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await launchBrowser({
  args: [
    ...gl,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-video-capture=${cam}`,
    '--autoplay-policy=no-user-gesture-required',
  ],
});

async function newPage(w = 390, h = 844) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, permissions: ['camera'] });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => r.status() >= 400 && logs.push(`[http ${r.status()}] ${r.url()}`));
  return { page, logs, ctx };
}

try {
  // ------------------------------------------------------------ 1. mock
  if (!only || only === 'mock') {
    console.log('\n[mock tracker]');
    const { page, logs, ctx } = await newPage();
    await page.goto(`${base}/?mock=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.tether?.status === 'tracking', null, { timeout: 60000 }).catch(() => {});
    const st = await page.evaluate(() => window.tether.status);
    check('mock: tracking after load', st === 'tracking', st);
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => {
      const e = window.tether;
      const items = [...e.contents.values()].map((h) => ({ id: h.id, ok: !!h.instance, type: h.item.type }));
      return { items, visible: e.anchors[0].visible };
    });
    check('mock: anchor visible', info.visible);
    const failed = info.items.filter((i) => !i.ok).map((i) => i.id);
    check(`mock: all ${info.items.length} content items built`, failed.length === 0, failed.join(', '));
    await page.screenshot({ path: join(out, 'mock.png') });
    // tap the crystal → sparks burst
    const pos = await page.evaluate(() => window.tether.screenPosition('crystal'));
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(150);
    const sparks = await page.evaluate(() => {
      const h = window.tether.getContent('sparks');
      const pts = h.instance.object.parent && window.tether.scene.getObjectByName('particles');
      // world-space system lives in the scene root; count live particles via birth attribute
      let alive = 0;
      window.tether.scene.traverse((o) => {
        if (o.isPoints && o.geometry.getAttribute('aBirth')) {
          const b = o.geometry.getAttribute('aBirth').array;
          const t = o.material.uniforms.uTime.value;
          const l = o.geometry.getAttribute('aLife').array;
          if (o.parent === window.tether.scene) for (let i = 0; i < b.length; i++) if (t - b[i] < l[i] && t >= b[i]) alive++;
        }
      });
      return { alive, hasPts: !!pts };
    });
    check('mock: tap crystal → spark burst', sparks.alive > 100, `${sparks.alive} live sparks`);
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(out, 'mock-burst.png') });
    // lost → fade → hidden
    await page.keyboard.press('l');
    // software GL is slow and dt is clamped per frame, so give the 0.45 s fade generous headroom
    await page.waitForFunction(() => window.tether.anchors[0].state === 'hidden', null, { timeout: 8000 }).catch(() => {});
    const hidden = await page.evaluate(() => window.tether.anchors[0].state);
    check('mock: lost → fade → hidden', hidden === 'hidden', hidden);
    // the sandbox blocks Google Fonts; that's not ours
    const errs = logs.filter(
      (l) => (l.startsWith('[pageerror]') || l.startsWith('[http')) && !/fonts\.(googleapis|gstatic)|favicon/.test(l),
    );
    check('mock: no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
    writeFileSync(join(out, 'mock.log'), logs.join('\n'));
    await ctx.close();
  }

  // ------------------------------------------------------------ 2. mindar
  if (!only || only === 'mindar') {
    console.log('\n[mindar + fake camera]');
    const { page, logs, ctx } = await newPage(480, 640);
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.tether-start:not(.tether-hidden) .tether-btn', { timeout: 90000 });
    check('mindar: start screen shown', true);
    await page.click('.tether-btn');
    const t0 = Date.now();
    const found = await page
      .waitForFunction(() => window.tether?.anchors?.[0]?.tracked, null, { timeout: 150000, polling: 500 })
      .then(() => true)
      .catch(() => false);
    check('mindar: target found in camera feed', found, found ? `${((Date.now() - t0) / 1000).toFixed(1)}s` : 'timeout');
    if (found) {
      await page.waitForTimeout(2500);
      const pose = await page.evaluate(() => {
        const e = window.tether;
        const a = e.anchors[0];
        const p = a.group.position.clone().setFromMatrixPosition(a.group.matrix);
        const s = Math.hypot(...a.group.matrix.elements.slice(0, 3));
        // where does the anchor centre land on screen?
        const v = p.clone().project(e.camera);
        return { z: p.z, scale: s, sx: v.x, sy: v.y, state: a.state };
      });
      // the card sits roughly mid-frame: its centre should project near the screen centre
      check(
        'mindar: pose projects inside the frame',
        Math.abs(pose.sx) < 0.8 && Math.abs(pose.sy) < 0.8 && pose.z < 0,
        `ndc (${pose.sx.toFixed(2)}, ${pose.sy.toFixed(2)}) z ${pose.z.toFixed(0)}`,
      );
      await page.screenshot({ path: join(out, 'mindar.png') });
    }
    writeFileSync(join(out, 'mindar.log'), logs.join('\n'));
    const errs = logs.filter((l) => l.startsWith('[pageerror]'));
    check('mindar: no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ------------------------------------------------------------ 3. studio
  if ((!only || only === 'studio') && existsSync(join(root, 'apps/studio/dist/index.html'))) {
    const { runStudio } = await import('./studio.mjs');
    await runStudio({ browser, root, out, check, newPage });
  }
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots in ${out}`);
process.exit(failed.length ? 1 : 0);
