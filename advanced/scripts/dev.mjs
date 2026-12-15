#!/usr/bin/env node
// One command for local work: builds the viewer once, then runs the server (watch) and the
// studio dev server. Studio: http://localhost:5174/studio/  ·  Server: http://localhost:8787
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const bin = (pkg, rel) => join(root, 'node_modules', pkg, rel);

console.log('building viewer…');
const b = spawnSync(node, [bin('vite', 'bin/vite.js'), 'build'], { cwd: join(root, 'apps/viewer'), stdio: 'inherit' });
if (b.status !== 0) process.exit(b.status ?? 1);

const procs = [
  { name: 'server', color: 36, cmd: [bin('tsx', 'dist/cli.mjs'), 'watch', 'apps/server/src/main.ts'], cwd: root },
  { name: 'studio', color: 35, cmd: [bin('vite', 'bin/vite.js')], cwd: join(root, 'apps/studio') },
];

const children = procs.map((p) => {
  const c = spawn(node, p.cmd, { cwd: p.cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `\x1b[${p.color}m${p.name.padEnd(6)}\x1b[0m │ `;
  const pipe = (s) => s.on('data', (d) => process.stdout.write(d.toString().replace(/^(?=.)/gm, tag)));
  pipe(c.stdout);
  pipe(c.stderr);
  c.on('exit', (code) => {
    console.log(`${tag}exited (${code})`);
    shutdown();
  });
  return c;
});

setTimeout(() => console.log('\n  → studio: http://localhost:5174/studio/   (token is printed by the server above)\n'), 2500);

let down = false;
function shutdown() {
  if (down) return;
  down = true;
  for (const c of children) c.kill();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
