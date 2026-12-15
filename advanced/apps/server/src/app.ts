import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync, type Zippable } from 'fflate';
import { emptyManifest, safeParseManifest } from '@tether/engine/manifest';
import { openDb, type ProjectRow } from './db';
import { fileResponse, safeJoin, spa } from './files';
import { id, mimeFor, referencedAssets, safeEqual, safeFileName, sha256, slugify, RESERVED_SLUGS } from './util';

export interface AppConfig {
  dataDir: string;
  adminToken: string;
  /** absolute base url for share links; otherwise derived from the request */
  publicUrl?: string;
  studioDist: string;
  viewerDist: string;
  maxUploadMB?: number;
}

type Vars = { Variables: { project: ProjectRow } };

export function createApp(cfg: AppConfig) {
  const db = openDb(cfg.dataDir);
  const projectDir = (pid: string) => join(cfg.dataDir, 'projects', pid);
  const assetDir = (pid: string) => join(projectDir(pid), 'assets');
  const previewTokens = new Map<string, { pid: string; exp: number }>();
  const serveStudio = spa(cfg.studioDist);
  const serveViewer = spa(cfg.viewerDist);

  const app = new Hono<Vars>();

  const baseUrl = (c: Context) => {
    if (cfg.publicUrl) return cfg.publicUrl.replace(/\/$/, '');
    const u = new URL(c.req.url);
    const proto = c.req.header('x-forwarded-proto') ?? u.protocol.replace(':', '');
    const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? u.host;
    return `${proto}://${host}`;
  };

  const links = (c: Context, p: { slug: string }) => {
    const b = baseUrl(c);
    return {
      viewer: `${b}/v/${p.slug}`,
      mock: `${b}/v/${p.slug}?mock=1`,
      manifest: `${b}/p/${p.slug}/manifest.json`,
    };
  };

  const summary = (c: Context, p: Omit<ProjectRow, 'draft' | 'published'>) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    version: p.version,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    publishedAt: p.published_at,
    links: links(c, p),
  });

  // ---------------------------------------------------------------- public

  app.use('/p/*', cors());
  app.get('/api/health', (c) => c.json({ ok: true, name: 'tether', version: '0.1.0' }));

  app.get('/p/:slug/manifest.json', (c) => {
    const p = db.getBySlug(c.req.param('slug'));
    if (!p) return c.json({ error: 'not found' }, 404);
    const preview = c.req.query('preview');
    if (preview) {
      const t = previewTokens.get(preview);
      if (!t || t.pid !== p.id || t.exp < Date.now()) return c.json({ error: 'preview link expired' }, 403);
      c.header('Cache-Control', 'no-store');
      return c.body(p.draft, 200, { 'Content-Type': 'application/json' });
    }
    if (!p.published) return c.json({ error: 'not published' }, 404);
    c.header('Cache-Control', 'no-cache');
    return c.body(p.published, 200, { 'Content-Type': 'application/json' });
  });

  const serveAsset = (c: Context) => {
    const p = db.getBySlug(c.req.param('slug')!);
    if (!p) return c.text('not found', 404);
    const name = c.req.param('name')!;
    const a = db.getAsset(p.id, name);
    if (!a) return c.text('not found', 404);
    const path = safeJoin(assetDir(p.id), name);
    if (!path) return c.text('bad path', 400);
    return fileResponse(path, c.req.raw, { etag: a.sha256, mime: a.mime, cache: 'public, max-age=3600' });
  };
  app.on(['GET', 'HEAD'], '/p/:slug/assets/:name', serveAsset);

  // viewer at /v/<slug>, its built files at /v/assets/* and /v/decoders/*
  app.get('/v', (c) => c.redirect('/studio/'));
  app.on(['GET', 'HEAD'], '/v/*', (c) => {
    const rel = c.req.path.replace(/^\/v\/?/, '');
    const parts = rel.split('/');
    if (RESERVED_SLUGS.has(parts[0]) || (parts.length === 1 && rel.includes('.'))) return serveViewer(rel, c.req.raw);
    // /v/<slug>/assets/x.js (trailing-slash urls) → viewer file
    if (parts.length > 1 && parts.slice(1).join('/')) return serveViewer(parts.slice(1).join('/'), c.req.raw);
    return serveViewer('index.html', c.req.raw);
  });
  app.on(['GET', 'HEAD'], '/studio', (c) => c.redirect('/studio/'));
  app.on(['GET', 'HEAD'], '/studio/*', (c) => serveStudio(c.req.path.replace(/^\/studio\/?/, ''), c.req.raw));
  app.get('/', (c) => c.redirect('/studio/'));

  // ---------------------------------------------------------------- admin

  const admin = new Hono<Vars>();
  admin.use('*', async (c, next) => {
    const h = c.req.header('authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!token || !safeEqual(token, cfg.adminToken)) return c.json({ error: 'unauthorized' }, 401);
    await next();
  });
  admin.use('/projects/:id/*', async (c, next) => {
    const p = db.getProject(c.req.param('id')!);
    if (!p) return c.json({ error: 'project not found' }, 404);
    c.set('project', p);
    await next();
  });
  admin.use('/projects/:id', async (c, next) => {
    if (c.req.method === 'GET' || c.req.method === 'PUT' || c.req.method === 'DELETE') {
      const p = db.getProject(c.req.param('id')!);
      if (!p) return c.json({ error: 'project not found' }, 404);
      c.set('project', p);
    }
    await next();
  });

  admin.get('/config', (c) => c.json({ publicUrl: baseUrl(c), maxUploadMB: cfg.maxUploadMB ?? 300 }));

  admin.get('/projects', (c) => c.json(db.listProjects().map((p) => summary(c, p))));

  const uniqueSlug = (want: string, selfId?: string) => {
    const base = slugify(want);
    let s = base;
    for (let i = 2; ; i++) {
      const hit = db.getBySlug(s);
      if (!hit || hit.id === selfId) return s;
      s = `${base}-${i}`;
    }
  };

  admin.post('/projects', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { title?: string; slug?: string; manifest?: unknown };
    const title = (body.title ?? 'Untitled').toString().slice(0, 120) || 'Untitled';
    const slug = uniqueSlug(body.slug || title);
    const pid = id(10);
    let manifest = emptyManifest(slug, title);
    if (body.manifest) {
      const r = safeParseManifest(body.manifest);
      if (!r.ok) return c.json({ error: r.error.message, issues: r.error.issues }, 400);
      manifest = { ...r.manifest, id: slug, title };
    }
    db.insertProject({ id: pid, slug, title, draft: JSON.stringify(manifest) });
    mkdirSync(assetDir(pid), { recursive: true });
    return c.json(summary(c, db.getProject(pid)!), 201);
  });

  const assetList = (c: Context, p: ProjectRow) =>
    db.listAssets(p.id).map((a) => ({
      name: a.name,
      path: `assets/${a.name}`,
      original: a.original,
      mime: a.mime,
      size: a.size,
      createdAt: a.created_at,
      url: `${baseUrl(c)}/p/${p.slug}/assets/${encodeURIComponent(a.name)}`,
    }));

  admin.get('/projects/:id', (c) => {
    const p = c.get('project');
    return c.json({
      ...summary(c, p),
      manifest: JSON.parse(p.draft),
      published: p.published ? JSON.parse(p.published) : null,
      assets: assetList(c, p),
      assetBase: `${baseUrl(c)}/p/${p.slug}/`,
    });
  });

  admin.put('/projects/:id', async (c) => {
    const p = c.get('project');
    const body = (await c.req.json().catch(() => null)) as { manifest?: unknown; title?: string; slug?: string } | null;
    if (!body) return c.json({ error: 'invalid json' }, 400);
    let draft = p.draft;
    let title = body.title?.toString().slice(0, 120) || p.title;
    const slug = body.slug ? uniqueSlug(body.slug, p.id) : p.slug;
    const inputTitle = (body.manifest as { title?: unknown } | undefined)?.title;
    if (body.title === undefined && typeof inputTitle === 'string' && inputTitle) title = inputTitle.slice(0, 120);
    const r = safeParseManifest(body.manifest !== undefined ? body.manifest : JSON.parse(p.draft));
    if (!r.ok) return c.json({ error: r.error.message, issues: r.error.issues }, 400);
    draft = JSON.stringify({ ...r.manifest, id: slug, title });
    db.updateDraft(p.id, draft, title, slug);
    const np = db.getProject(p.id)!;
    return c.json({ ...summary(c, np), manifest: JSON.parse(np.draft) });
  });

  admin.delete('/projects/:id', (c) => {
    const p = c.get('project');
    db.deleteProject(p.id);
    rmSync(projectDir(p.id), { recursive: true, force: true });
    return c.json({ ok: true });
  });

  admin.post('/projects/:id/duplicate', async (c) => {
    const p = c.get('project');
    const pid = id(10);
    const title = `${p.title} (copy)`;
    const slug = uniqueSlug(title);
    db.insertProject({ id: pid, slug, title, draft: p.draft });
    mkdirSync(assetDir(pid), { recursive: true });
    for (const a of db.listAssets(p.id)) {
      const from = join(assetDir(p.id), a.name);
      if (!existsSync(from)) continue;
      writeFileSync(join(assetDir(pid), a.name), readFileSync(from));
      db.insertAsset({ ...a, id: id(12), project_id: pid, created_at: new Date().toISOString() });
    }
    return c.json(summary(c, db.getProject(pid)!), 201);
  });

  // assets
  const limitMB = cfg.maxUploadMB ?? 300;
  admin.post(
    '/projects/:id/assets',
    bodyLimit({ maxSize: limitMB * 1024 * 1024, onError: (c) => c.json({ error: `upload over ${limitMB} MB` }, 413) }),
    async (c) => {
      const p = c.get('project');
      const form = await c.req.parseBody();
      const file = form.file;
      if (!(file instanceof File)) return c.json({ error: 'expected multipart field "file"' }, 400);
      const replace = form.replace === '1' || form.replace === 'true';
      const want = safeFileName((typeof form.name === 'string' && form.name) || file.name || 'file');
      const buf = new Uint8Array(await file.arrayBuffer());
      const hash = sha256(buf);
      const mime = file.type && file.type !== 'application/octet-stream' ? file.type : mimeFor(want);
      mkdirSync(assetDir(p.id), { recursive: true });
      let name = want;
      const existing = db.getAsset(p.id, want);
      if (existing && replace) {
        writeFileSync(join(assetDir(p.id), name), buf);
        db.replaceAsset(p.id, name, { size: buf.length, sha256: hash, mime, original: file.name || want });
      } else {
        const same = db.findAssetByHash(p.id, hash);
        if (same && !replace) {
          name = same.name;
        } else {
          if (existing) {
            const dot = want.lastIndexOf('.');
            const stem = dot > 0 ? want.slice(0, dot) : want;
            const ext = dot > 0 ? want.slice(dot) : '';
            for (let i = 2; db.getAsset(p.id, (name = `${stem}-${i}${ext}`)); i++);
          }
          writeFileSync(join(assetDir(p.id), name), buf);
          db.insertAsset({
            id: id(12),
            project_id: p.id,
            name,
            original: file.name || want,
            mime,
            size: buf.length,
            sha256: hash,
            created_at: new Date().toISOString(),
          });
        }
      }
      const a = db.getAsset(p.id, name)!;
      return c.json(
        {
          name: a.name,
          path: `assets/${a.name}`,
          mime: a.mime,
          size: a.size,
          url: `${baseUrl(c)}/p/${p.slug}/assets/${encodeURIComponent(a.name)}`,
        },
        201,
      );
    },
  );

  admin.get('/projects/:id/assets', (c) => c.json(assetList(c, c.get('project'))));

  admin.delete('/projects/:id/assets/:name', (c) => {
    const p = c.get('project');
    const name = c.req.param('name');
    if (!db.getAsset(p.id, name)) return c.json({ error: 'asset not found' }, 404);
    const refs = new Set([
      ...referencedAssets(JSON.parse(p.draft)),
      ...(p.published ? referencedAssets(JSON.parse(p.published)) : []),
    ]);
    if (refs.has(name) && c.req.query('force') !== '1') {
      return c.json({ error: 'asset is used by the draft or the published version', name }, 409);
    }
    db.deleteAsset(p.id, name);
    const path = safeJoin(assetDir(p.id), name);
    if (path) rmSync(path, { force: true });
    return c.json({ ok: true });
  });

  // publish
  admin.post('/projects/:id/publish', (c) => {
    const p = c.get('project');
    const r = safeParseManifest(JSON.parse(p.draft));
    if (!r.ok) return c.json({ error: r.error.message, issues: r.error.issues }, 400);
    const missing = [...referencedAssets(r.manifest)].filter((n) => !db.getAsset(p.id, n));
    if (missing.length) return c.json({ error: `missing assets: ${missing.join(', ')}`, missing }, 400);
    const warnings: string[] = [];
    if (r.manifest.tracking.provider === 'mindar' && !r.manifest.tracking.targetsFile)
      warnings.push('No compiled targets file: compile targets before sharing.');
    if (!r.manifest.targets.length) warnings.push('No targets.');
    db.publish(p.id, JSON.stringify(r.manifest));
    const np = db.getProject(p.id)!;
    return c.json({ ...summary(c, np), warnings });
  });

  admin.post('/projects/:id/unpublish', (c) => {
    db.unpublish(c.get('project').id);
    return c.json({ ok: true });
  });

  admin.post('/projects/:id/preview-token', (c) => {
    const p = c.get('project');
    const token = id(24);
    const exp = Date.now() + 1000 * 60 * 60 * 6;
    previewTokens.set(token, { pid: p.id, exp });
    for (const [k, v] of previewTokens) if (v.exp < Date.now()) previewTokens.delete(k);
    return c.json({ token, expiresAt: new Date(exp).toISOString(), url: `${links(c, p).viewer}?preview=${token}` });
  });

  /**
   * Static bundle: viewer build + manifest.json + assets/. Unzip anywhere (Vercel, Netlify, any
   * HTTPS host) — the viewer loads ./manifest.json when it isn't under /v/<slug>.
   */
  admin.get('/projects/:id/export', (c) => {
    const p = c.get('project');
    const useDraft = c.req.query('draft') === '1' || !p.published;
    const json = useDraft ? p.draft : p.published!;
    const manifest = JSON.parse(json);
    const files: Zippable = {};
    files['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
    for (const name of referencedAssets(manifest)) {
      const path = safeJoin(assetDir(p.id), name);
      if (path && existsSync(path)) files[`assets/${name}`] = [new Uint8Array(readFileSync(path)), { level: 0 }];
    }
    if (existsSync(join(cfg.viewerDist, 'index.html'))) {
      const walk = (dir: string) => {
        for (const e of readdirSync(dir)) {
          const full = join(dir, e);
          const rel = relative(cfg.viewerDist, full).split('\\').join('/');
          if (statSync(full).isDirectory()) walk(full);
          else files[rel] = new Uint8Array(readFileSync(full));
        }
      };
      walk(cfg.viewerDist);
    }
    const zip = zipSync(files, { level: 6 });
    return c.body(zip as unknown as ArrayBuffer, 200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${p.slug}${useDraft ? '-draft' : ''}.zip"`,
    });
  });

  app.route('/api/admin', admin);

  app.onError((err, c) => {
    console.error('[tether]', err);
    return c.json({ error: err.message || 'server error' }, 500);
  });

  return { app, db };
}
