#!/usr/bin/env node
// Compile image targets to a MindAR .mind file from the command line (headless Chromium).
//
//   node scripts/compile-targets.mjs poster.jpg flyer.png -o targets.mind [--max 1024]
//
// Target order = argument order. Prints each target's aspect (height / width) for the manifest.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const vendor = resolve(here, '../packages/engine/vendor/mindar');

const args = process.argv.slice(2);
let out = 'targets.mind';
let max = 1024;
const images = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '-o' || args[i] === '--out') out = args[++i];
  else if (args[i] === '--max') max = Number(args[++i]);
  else images.push(resolve(args[i]));
}
if (!images.length) {
  console.log('usage: node scripts/compile-targets.mjs <image...> -o targets.mind [--max 1024]');
  process.exit(1);
}

const types = { '.js': 'text/javascript', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const page = `<!doctype html><meta charset="utf-8"><script type="module">
import { Compiler } from '/mindar/mindar-image.prod.js';
window.compile = async (urls, max) => {
  const imgs = [];
  for (const u of urls) {
    const img = new Image(); img.src = u; await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    if (k < 1) {
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      imgs.push(c);
    } else imgs.push(img);
  }
  const compiler = new Compiler();
  await compiler.compileImageTargets(imgs, (p) => console.log('progress ' + p.toFixed(0)));
  const data = new Uint8Array(compiler.exportData());
  let s = ''; for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return { b64: btoa(s), dims: imgs.map((i) => [i.width || i.naturalWidth, i.height || i.naturalHeight]) };
};
window.ready = true;
</script>`;

const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(page);
  if (u.pathname.startsWith('/mindar/')) {
    const f = join(vendor, basename(u.pathname));
    try {
      return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(readFileSync(f));
    } catch {
      return res.writeHead(404).end();
    }
  }
  const m = /^\/img\/(\d+)$/.exec(u.pathname);
  if (m && images[+m[1]]) {
    const f = images[+m[1]];
    return res.writeHead(200, { 'Content-Type': types[extname(f).toLowerCase()] ?? 'application/octet-stream' }).end(readFileSync(f));
  }
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await launchBrowser({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const p = await browser.newPage();
  let last = -1;
  p.on('console', (m) => {
    const t = m.text();
    const mm = /^progress (\d+)/.exec(t);
    if (mm && +mm[1] >= last + 10) {
      last = +mm[1];
      process.stdout.write(`\r  compiling ${last}%   `);
    }
  });
  await p.goto(`http://127.0.0.1:${port}/`);
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
  const res = await p.evaluate(
    ([n, mx]) => window.compile(Array.from({ length: n }, (_, i) => `/img/${i}`), mx),
    [images.length, max],
  );
  writeFileSync(out, Buffer.from(res.b64, 'base64'));
  console.log(`\r  wrote ${out} (${(Buffer.from(res.b64, 'base64').length / 1024).toFixed(0)} KB)`);
  res.dims.forEach(([w, h], i) =>
    console.log(`  [${i}] ${basename(images[i])}  ${w}×${h}  aspect ${(h / w).toFixed(4)}`),
  );
} finally {
  await browser.close();
  server.close();
}
