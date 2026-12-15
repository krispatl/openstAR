// Studio flow against a real server: login → project → target upload → compile → content →
// autosave → publish → open the published viewer (mock tracker) and check it built everything.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { serveDir } from '../../scripts/static-server.mjs';

export async function runStudio({ browser, root, out, check, newPage }) {
  console.log('\n[studio + server]');
  const data = mkdtempSync(join(tmpdir(), 'tether-e2e-'));
  const port = 8800 + Math.floor(Math.random() * 150);
  const token = 'e2e-token';
  const srv = spawn(process.execPath, ['--import', 'tsx', join(root, 'apps/server/src/main.ts')], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DATA_DIR: data, ADMIN_TOKEN: token, HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srv.stdout.on('data', (d) => (srvLog += d));
  srv.stderr.on('data', (d) => (srvLog += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  const { page, logs, ctx } = await newPage(1440, 900);
  try {
    await page.goto(`${base}/studio/`, { waitUntil: 'domcontentloaded' });
    await page.fill('input[type=password]', token);
    await page.click('button.primary');
    await page.waitForSelector('.new-project input', { timeout: 15000 });
    check('studio: login', true);

    await page.fill('.new-project input', 'E2E Poster');
    await page.click('.new-project button.primary');
    await page.waitForSelector('.editor .viewport-host canvas', { timeout: 20000 });
    check('studio: project created + editor opened', true);

    await page.locator('select:has(option[value=mindar])').selectOption('mindar');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.outline-head .file-btn')]);
    await chooser.setFiles(join(root, 'examples/demo/assets/poster.jpg'));
    await page.waitForSelector('.target-row img', { timeout: 20000 });
    check('studio: target image uploaded', true);

    // compile targets in the browser
    await page.waitForSelector('.compile.stale button', { timeout: 10000 });
    await page.click('.compile.stale button');
    const compiled = await page
      .waitForSelector('.compile.ok', { timeout: 180000 })
      .then(() => true)
      .catch(() => false);
    check('studio: targets compiled in browser', compiled);

    // add content through the outline
    const addContent = async (type) => {
      await page.selectOption('.add-row select', type);
      await page.waitForTimeout(300);
    };
    await addContent('primitive');
    await page.selectOption('.inspector .section:has-text("Primitive") select', 'torus');
    await addContent('particles');
    await addContent('text');
    await addContent('model');
    const [mchooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('.inspector .asset-picker button'),
    ]);
    await mchooser.setFiles(join(root, 'examples/demo/assets/crystal.glb'));
    await page.waitForFunction(() => document.querySelector('.inspector .asset-picker select')?.value === 'assets/crystal.glb', null, {
      timeout: 15000,
    });
    const items = await page.$$eval('.outline-row.item', (els) => els.length);
    check('studio: 4 content items in outline', items === 4, `${items}`);

    // behaviour on the model
    await page.selectOption('.section:has-text("Behaviors") .add-select', 'spin');
    await page.waitForSelector('.card:has-text("spin")');

    // autosave
    const saved = await page
      .waitForFunction(() => /saved/.test(document.querySelector('.save')?.textContent ?? '') && !/unsaved/.test(document.querySelector('.save')?.textContent ?? ''), null, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    check('studio: autosaved', saved, await page.textContent('.save'));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(out, 'studio-editor.png') });

    // undo/redo round trip
    await page.click('.viewport-hud button');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
    const afterUndo = await page.$$eval('.card', (e) => e.length);
    await page.keyboard.press('Control+Shift+z');
    await page.waitForTimeout(200);
    const afterRedo = await page.$$eval('.card', (e) => e.length);
    check('studio: undo/redo', afterUndo === 0 && afterRedo === 1, `undo ${afterUndo} redo ${afterRedo}`);

    // publish
    await page.click('.topbar button.primary');
    await page.click('.modal .row-actions button.primary');
    await page.waitForSelector('.modal .qr svg', { timeout: 15000 });
    check('studio: published (QR shown)', true);
    await page.screenshot({ path: join(out, 'studio-publish.png') });
    const viewerUrl = await page.$eval('.modal .link-row a', (a) => a.href);

    // the published viewer, desktop mock
    const v = await newPage(390, 844);
    await v.page.goto(`${viewerUrl}?mock=1`, { waitUntil: 'domcontentloaded' });
    await v.page.waitForFunction(() => window.tether?.status === 'tracking', null, { timeout: 60000 }).catch(() => {});
    await v.page.waitForTimeout(2000);
    const built = await v.page.evaluate(() =>
      window.tether ? [...window.tether.contents.values()].map((h) => [h.item.type, !!h.instance]) : [],
    );
    check(
      'studio → viewer: published project loads with all content',
      built.length === 4 && built.every(([, ok]) => ok),
      JSON.stringify(built),
    );
    await v.page.screenshot({ path: join(out, 'studio-viewer.png') });

    // static export: unzip and serve the bundle on its own
    const projectId = await page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('p'));
    const zr = await fetch(`${base}/api/admin/projects/${projectId}/export`, { headers: { Authorization: `Bearer ${token}` } });
    const files = unzipSync(new Uint8Array(await zr.arrayBuffer()));
    const exportDir = join(data, 'export');
    for (const [name, bytes] of Object.entries(files)) {
      mkdirSync(dirname(join(exportDir, name)), { recursive: true });
      writeFileSync(join(exportDir, name), bytes);
    }
    const ex = await serveDir(exportDir);
    const e = await newPage(390, 844);
    // park the studio tab: its software-GL render loop starves everything else in headless runs
    await page.goto('about:blank');
    await e.page.goto(`http://127.0.0.1:${ex.address().port}/?mock=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await e.page.waitForFunction(() => window.tether?.status === 'tracking', null, { timeout: 60000 }).catch(() => {});
    await e.page.waitForTimeout(1500);
    const exBuilt = await e.page.evaluate(() =>
      window.tether ? [...window.tether.contents.values()].filter((h) => h.instance).length : 0,
    );
    check('studio: exported zip runs as a static site', exBuilt === 4, `${Object.keys(files).length} files, ${exBuilt} items built`);
    await e.ctx.close();
    ex.close();
    const errs = [...logs, ...v.logs].filter(
      (l) => (l.startsWith('[pageerror]') || l.startsWith('[http')) && !/fonts\.(googleapis|gstatic)|favicon/.test(l),
    );
    check('studio: no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
    await v.ctx.close();
  } catch (e) {
    check('studio: flow', false, e.message.split('\n')[0]);
    await page.screenshot({ path: join(out, 'studio-failure.png') }).catch(() => {});
    console.log(logs.slice(-15).join('\n'));
    console.log(srvLog.slice(-1500));
  } finally {
    await ctx.close();
    srv.kill();
    rmSync(data, { recursive: true, force: true });
  }
}

