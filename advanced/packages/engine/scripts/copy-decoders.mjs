#!/usr/bin/env node
// Copy three.js Draco + Basis (KTX2) decoders into a public folder.
// usage: node copy-decoders.mjs <dest-dir>
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const dest = resolve(process.argv[2] ?? 'public/decoders');
const require = createRequire(import.meta.url);
// three's exports map hides package.json; climb from the main entry instead
let threeRoot = dirname(require.resolve('three'));
while (!existsSync(join(threeRoot, 'package.json'))) threeRoot = dirname(threeRoot);
const libs = join(threeRoot, 'examples', 'jsm', 'libs');

for (const dir of ['draco', 'basis']) {
  const from = join(libs, dir);
  const to = join(dest, dir);
  if (!existsSync(from)) {
    console.warn(`[tether] missing ${from}`);
    continue;
  }
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}
console.log(`[tether] decoders → ${dest}`);
