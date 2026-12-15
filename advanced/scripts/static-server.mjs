// Tiny static file server with Range support (used by e2e tests; also handy for testing exports).
//   node scripts/static-server.mjs <dir> [port]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
  '.mind': 'application/octet-stream',
};

export function serveDir(dir, port = 0, host = '127.0.0.1') {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = resolve(join(root, normalize(decodeURIComponent(u.pathname))));
    if (p !== root && !p.startsWith(root + sep)) return res.writeHead(403).end();
    let st;
    try {
      st = statSync(p);
      if (st.isDirectory()) {
        p = join(p, 'index.html');
        st = statSync(p);
      }
    } catch {
      return res.writeHead(404).end('not found');
    }
    const headers = { 'Content-Type': TYPES[extname(p).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    if (range) {
      const start = +range[1];
      const end = range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      return createReadStream(p, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    createReadStream(p).pipe(res);
  });
  return new Promise((r) => server.listen(port, host, () => r(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? '.';
  const s = await serveDir(dir, Number(process.argv[3] ?? 8080), '0.0.0.0');
  console.log(`serving ${resolve(dir)} on http://localhost:${s.address().port}`);
}
