import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { mimeFor } from './util';

/** stream a file with Range support (iOS Safari requires it for video) */
export function fileResponse(
  path: string,
  req: Request,
  opts: { cache?: string; etag?: string; mime?: string } = {},
): Response {
  let st;
  try {
    st = statSync(path);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!st.isFile()) return new Response('Not found', { status: 404 });
  const headers = new Headers({
    'Content-Type': opts.mime ?? mimeFor(path),
    'Accept-Ranges': 'bytes',
    'Cache-Control': opts.cache ?? 'public, max-age=300',
    'Access-Control-Allow-Origin': '*',
  });
  const etag = opts.etag ? `"${opts.etag}"` : `W/"${st.size.toString(16)}-${st.mtimeMs.toString(16)}"`;
  headers.set('ETag', etag);
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });

  const range = req.headers.get('range');
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      let start = m[1] ? parseInt(m[1], 10) : NaN;
      let end = m[2] ? parseInt(m[2], 10) : st.size - 1;
      if (isNaN(start)) {
        start = Math.max(0, st.size - end);
        end = st.size - 1;
      }
      end = Math.min(end, st.size - 1);
      if (start > end || start >= st.size) {
        headers.set('Content-Range', `bytes */${st.size}`);
        return new Response(null, { status: 416, headers });
      }
      headers.set('Content-Range', `bytes ${start}-${end}/${st.size}`);
      headers.set('Content-Length', String(end - start + 1));
      if (req.method === 'HEAD') return new Response(null, { status: 206, headers });
      const s = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
      return new Response(s, { status: 206, headers });
    }
  }
  headers.set('Content-Length', String(st.size));
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers });
  return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream, { status: 200, headers });
}

/** resolve `rel` under `root`, refusing traversal */
export function safeJoin(root: string, rel: string): string | null {
  const r = resolve(root);
  const p = resolve(join(r, normalize(rel)));
  return p === r || p.startsWith(r + sep) ? p : null;
}

/** serve a built SPA directory; unknown paths fall back to index.html */
export function spa(root: string) {
  const ok = existsSync(join(root, 'index.html'));
  return (rel: string, req: Request): Response => {
    if (!ok) {
      return new Response(
        `Not built: ${root}\nRun "npm run build" at the repo root, or use the Vite dev servers (npm run dev).`,
        { status: 503, headers: { 'Content-Type': 'text/plain' } },
      );
    }
    const p = safeJoin(root, rel || 'index.html');
    if (p && existsSync(p) && statSync(p).isFile()) {
      const immutable = rel.startsWith('assets/') || rel.startsWith('_tether/');
      return fileResponse(p, req, { cache: immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
    }
    return fileResponse(join(root, 'index.html'), req, { cache: 'no-cache' });
  };
}
