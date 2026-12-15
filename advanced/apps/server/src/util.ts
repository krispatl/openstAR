import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const id = (n = 10) => randomBytes(n).toString('base64url').slice(0, n);

export function sha256(buf: Uint8Array) {
  return createHash('sha256').update(buf).digest('hex');
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const RESERVED_SLUGS = new Set(['assets', '_tether', 'decoders', 'api', 'studio', 'p', 'v', 'index.html']);

export function slugify(s: string) {
  const base =
    s
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'project';
  return RESERVED_SLUGS.has(base) ? base + '-1' : base;
}

/** keep a readable, URL-safe asset file name */
export function safeFileName(input: string) {
  const name = (input.split(/[\\/]/).pop() ?? '').replace(/^\.+/, '');
  const dot = name.lastIndexOf('.');
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'file';
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : '';
  return ext ? `${stem}.${ext}` : stem;
}

const MIME: Record<string, string> = {
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  bin: 'application/octet-stream',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  ktx2: 'image/ktx2',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  json: 'application/json',
  mind: 'application/octet-stream',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  html: 'text/html; charset=utf-8',
  wasm: 'application/wasm',
  woff2: 'font/woff2',
  ico: 'image/x-icon',
  txt: 'text/plain; charset=utf-8',
};

export function mimeFor(name: string, fallback = 'application/octet-stream') {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME[ext] ?? fallback;
}

/** every "assets/…" string referenced anywhere in a manifest */
export function referencedAssets(manifest: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      if (v.startsWith('assets/')) out.add(v.slice('assets/'.length));
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(manifest);
  return out;
}
