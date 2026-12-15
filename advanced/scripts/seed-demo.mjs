#!/usr/bin/env node
// Load examples/demo into a running Tether server as a published project.
//   node scripts/seed-demo.mjs [--url http://localhost:8787] [--token …]
// The token defaults to $ADMIN_TOKEN, then data/admin-token.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const url = (arg('--url') ?? process.env.TETHER_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const tokenFile = join(process.env.DATA_DIR ?? join(root, 'data'), 'admin-token');
const token = arg('--token') ?? process.env.ADMIN_TOKEN ?? (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
if (!token) {
  console.error('No admin token: start the server once (it writes data/admin-token) or pass --token.');
  process.exit(1);
}
// self-signed local HTTPS (HTTPS=1)
const host = new URL(url).hostname;
if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const H = { Authorization: `Bearer ${token}` };
async function call(method, path, body) {
  const r = await fetch(`${url}/api/admin${path}`, {
    method,
    headers: { ...H, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path}: ${j.error ?? r.status}`);
  return j;
}

const demo = join(root, 'examples/demo');
const manifest = JSON.parse(readFileSync(join(demo, 'manifest.json'), 'utf8'));
const p = await call('POST', '/projects', { title: manifest.title });
for (const f of readdirSync(join(demo, 'assets'))) {
  const fd = new FormData();
  fd.append('file', new File([readFileSync(join(demo, 'assets', f))], f));
  fd.append('name', f);
  await call('POST', `/projects/${p.id}/assets`, fd);
  console.log(`  ↑ ${f}`);
}
manifest.meta = { ...(manifest.meta ?? {}), targetsKey: JSON.stringify(manifest.targets.map((t) => t.image ?? '')) };
await call('PUT', `/projects/${p.id}`, { manifest });
const pub = await call('POST', `/projects/${p.id}/publish`);
console.log(`\n  published "${pub.title}" v${pub.version}`);
console.log(`  viewer   ${pub.links.viewer}`);
console.log(`  desktop  ${pub.links.mock}`);
console.log(`  studio   ${url}/studio/#p=${p.id}\n`);
