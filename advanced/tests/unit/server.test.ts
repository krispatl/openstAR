import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { createApp } from '../../apps/server/src/app';
import { referencedAssets, safeFileName, slugify } from '../../apps/server/src/util';

const TOKEN = 'test-token';
let dir: string; let db: ReturnType<typeof createApp>["db"];
let app: ReturnType<typeof createApp>['app'];
const auth = { Authorization: `Bearer ${TOKEN}` };
const json = { ...auth, 'Content-Type': 'application/json' };

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'tether-test-'));
  ({app,db} = createApp({ dataDir: dir, adminToken: TOKEN, studioDist: join(dir, 'none'), viewerDist: join(dir, 'none') }));
});
afterAll(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

const req = (path: string, init?: RequestInit) => app.request(`http://localhost${path}`, init);

async function createProject(title = 'Love Is In The Air') {
  const r = await req('/api/admin/projects', { method: 'POST', headers: json, body: JSON.stringify({ title }) });
  expect(r.status).toBe(201);
  return (await r.json()) as { id: string; slug: string };
}

async function upload(id: string, name: string, bytes: Uint8Array, extra: Record<string, string> = {}) {
  const fd = new FormData();
  fd.append('file', new File([bytes], name));
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return req(`/api/admin/projects/${id}/assets`, { method: 'POST', headers: auth, body: fd });
}

describe('server', () => {
  it('requires the admin token', async () => {
    expect((await req('/api/admin/projects')).status).toBe(401);
    expect((await req('/api/admin/projects', { headers: { Authorization: 'Bearer nope' } })).status).toBe(401);
    expect((await req('/api/admin/projects', { headers: auth })).status).toBe(200);
  });

  it('creates unique slugs', async () => {
    const a = await createProject('Same Name');
    const b = await createProject('Same Name');
    expect(a.slug).toBe('same-name');
    expect(b.slug).toBe('same-name-2');
  });

  it('uploads, dedupes by hash, renames on collision, replaces on request', async () => {
    const p = await createProject();
    const r1 = await (await upload(p.id, 'clip.mp4', new Uint8Array([1, 2, 3]))).json();
    expect(r1.path).toBe('assets/clip.mp4');
    const r2 = await (await upload(p.id, 'other.mp4', new Uint8Array([1, 2, 3]))).json();
    expect(r2.name).toBe('clip.mp4'); // same bytes → same asset
    const r3 = await (await upload(p.id, 'clip.mp4', new Uint8Array([9]))).json();
    expect(r3.name).toBe('clip-2.mp4');
    const r4 = await (await upload(p.id, 'clip.mp4', new Uint8Array([7, 7]), { replace: '1' })).json();
    expect(r4).toMatchObject({ name: 'clip.mp4', size: 2 });
  });

  it('validates manifests on save', async () => {
    const p = await createProject();
    const bad = await req(`/api/admin/projects/${p.id}`, {
      method: 'PUT',
      headers: json,
      body: JSON.stringify({ manifest: { targets: [{ id: 't', content: [{ id: 'v', type: 'video' }] }] } }),
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).issues[0].path).toBe('targets.0.content.0.src');
  });

  it('publish → public manifest, range requests, 409 on deleting used assets, export zip', async () => {
    const p = await createProject('Publish Me');
    const bytes = new Uint8Array(1000).map((_, i) => i % 256);
    await upload(p.id, 'video.mp4', bytes);
    await upload(p.id, 'unused.png', new Uint8Array([5, 5, 5]));
    const manifest = { targets: [{ id: 't', content: [{ id: 'v', type: 'video', src: 'assets/video.mp4' }] }] };
    const put = await req(`/api/admin/projects/${p.id}`, { method: 'PUT', headers: json, body: JSON.stringify({ manifest }) });
    expect(put.status).toBe(200);
    expect((await put.json()).title).toBe('Publish Me'); // manifest without title keeps the project title

    expect((await req(`/p/${p.slug}/manifest.json`)).status).toBe(404); // not published yet
    const pub = await req(`/api/admin/projects/${p.id}/publish`, { method: 'POST', headers: auth });
    expect(pub.status).toBe(200);
    const pm = await (await req(`/p/${p.slug}/manifest.json`)).json();
    expect(pm.targets[0].content[0].src).toBe('assets/video.mp4');
    expect(pm.id).toBe(p.slug);

    const range = await req(`/p/${p.slug}/assets/video.mp4`, { headers: { Range: 'bytes=10-19' } });
    expect(range.status).toBe(206);
    expect(range.headers.get('content-range')).toBe('bytes 10-19/1000');
    expect([...new Uint8Array(await range.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);

    expect((await req(`/api/admin/projects/${p.id}/assets/video.mp4`, { method: 'DELETE', headers: auth })).status).toBe(409);
    expect((await req(`/api/admin/projects/${p.id}/assets/unused.png`, { method: 'DELETE', headers: auth })).status).toBe(200);

    const zip = await req(`/api/admin/projects/${p.id}/export`, { headers: auth });
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['assets/video.mp4', 'manifest.json']);
    expect(JSON.parse(strFromU8(files['manifest.json'])).targets[0].id).toBe('t');
  });

  it('refuses to publish with missing assets', async () => {
    const p = await createProject();
    const manifest = { targets: [{ id: 't', content: [{ id: 'm', type: 'model', src: 'assets/nope.glb' }] }] };
    await req(`/api/admin/projects/${p.id}`, { method: 'PUT', headers: json, body: JSON.stringify({ manifest }) });
    const r = await req(`/api/admin/projects/${p.id}/publish`, { method: 'POST', headers: auth });
    expect(r.status).toBe(400);
    expect((await r.json()).missing).toEqual(['nope.glb']);
  });

  it('preview tokens expose the draft only with a valid token', async () => {
    const p = await createProject('Draft');
    expect((await req(`/p/${p.slug}/manifest.json?preview=bogus`)).status).toBe(403);
    const { token } = await (await req(`/api/admin/projects/${p.id}/preview-token`, { method: 'POST', headers: auth })).json();
    const r = await req(`/p/${p.slug}/manifest.json?preview=${token}`);
    expect(r.status).toBe(200);
    expect((await r.json()).title).toBe('Draft');
  });

  it('duplicates projects with their assets', async () => {
    const p = await createProject('Original');
    await upload(p.id, 'a.png', new Uint8Array([1]));
    const d = await (await req(`/api/admin/projects/${p.id}/duplicate`, { method: 'POST', headers: auth })).json();
    const detail = await (await req(`/api/admin/projects/${d.id}`, { headers: auth })).json();
    expect(detail.title).toBe('Original (copy)');
    expect(detail.assets.map((a: { name: string }) => a.name)).toEqual(['a.png']);
    const bytes = readFileSync(join(dir, 'projects', d.id, 'assets', 'a.png'));
    expect([...bytes]).toEqual([1]);
  });

  it('refuses path traversal in asset names', async () => {
    const p = await createProject();
    const r = await (await upload(p.id, '../../evil.js', new Uint8Array([1]))).json();
    expect(r.name).toBe('evil.js');
  });
});

describe('util', () => {
  it('slugify', () => {
    expect(slugify('Love Is In The Air!')).toBe('love-is-in-the-air');
    expect(slugify('Espronceda · Barceloña')).toBe('espronceda-barcelona');
    expect(slugify('assets')).toBe('assets-1');
    expect(slugify('***')).toBe('project');
  });
  it('safeFileName', () => {
    expect(safeFileName('My Model (final).GLB')).toBe('My-Model-final.glb');
    expect(safeFileName('../../x.js')).toBe('x.js');
  });
  it('referencedAssets', () => {
    expect([...referencedAssets({ a: 'assets/x.png', b: [{ c: 'assets/y.glb' }], d: 'https://x/assets/z' })]).toEqual(['x.png', 'y.glb']);
  });
});

