import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export interface ProjectRow {
  id: string;
  slug: string;
  title: string;
  draft: string;
  published: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface AssetRow {
  id: string;
  project_id: string;
  name: string;
  original: string;
  mime: string;
  size: number;
  sha256: string;
  created_at: string;
}

export function openDb(dataDir: string) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'tether.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      draft TEXT NOT NULL,
      published TEXT,
      version INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      published_at TEXT
    );
    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      original TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(project_id, name)
    );
  `);

  const q = {
    listProjects: db.prepare(
      'SELECT id, slug, title, version, created_at, updated_at, published_at FROM projects ORDER BY updated_at DESC',
    ),
    getProject: db.prepare('SELECT * FROM projects WHERE id = ?'),
    getBySlug: db.prepare('SELECT * FROM projects WHERE slug = ?'),
    insertProject: db.prepare(
      'INSERT INTO projects (id, slug, title, draft, version, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    ),
    updateDraft: db.prepare('UPDATE projects SET draft = ?, title = ?, slug = ?, updated_at = ? WHERE id = ?'),
    publish: db.prepare(
      'UPDATE projects SET published = ?, version = version + 1, published_at = ?, updated_at = ? WHERE id = ?',
    ),
    unpublish: db.prepare('UPDATE projects SET published = NULL, published_at = NULL WHERE id = ?'),
    deleteProject: db.prepare('DELETE FROM projects WHERE id = ?'),
    listAssets: db.prepare('SELECT * FROM assets WHERE project_id = ? ORDER BY created_at'),
    getAsset: db.prepare('SELECT * FROM assets WHERE project_id = ? AND name = ?'),
    findAssetByHash: db.prepare('SELECT * FROM assets WHERE project_id = ? AND sha256 = ?'),
    insertAsset: db.prepare(
      'INSERT INTO assets (id, project_id, name, original, mime, size, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ),
    replaceAsset: db.prepare('UPDATE assets SET size = ?, sha256 = ?, mime = ?, original = ? WHERE project_id = ? AND name = ?'),
    deleteAsset: db.prepare('DELETE FROM assets WHERE project_id = ? AND name = ?'),
  };

  return {
    close: () => db.close(),
    raw: db,
    listProjects: () => q.listProjects.all() as unknown as Omit<ProjectRow, 'draft' | 'published'>[],
    getProject: (id: string) => q.getProject.get(id) as unknown as ProjectRow | undefined,
    getBySlug: (slug: string) => q.getBySlug.get(slug) as unknown as ProjectRow | undefined,
    insertProject: (p: { id: string; slug: string; title: string; draft: string }) => {
      const now = new Date().toISOString();
      q.insertProject.run(p.id, p.slug, p.title, p.draft, now, now);
    },
    updateDraft: (id: string, draft: string, title: string, slug: string) =>
      q.updateDraft.run(draft, title, slug, new Date().toISOString(), id),
    publish: (id: string, json: string) => {
      const now = new Date().toISOString();
      q.publish.run(json, now, now, id);
    },
    unpublish: (id: string) => q.unpublish.run(id),
    deleteProject: (id: string) => q.deleteProject.run(id),
    listAssets: (pid: string) => q.listAssets.all(pid) as unknown as AssetRow[],
    getAsset: (pid: string, name: string) => q.getAsset.get(pid, name) as unknown as AssetRow | undefined,
    findAssetByHash: (pid: string, sha: string) => q.findAssetByHash.get(pid, sha) as unknown as AssetRow | undefined,
    insertAsset: (a: AssetRow) => q.insertAsset.run(a.id, a.project_id, a.name, a.original, a.mime, a.size, a.sha256, a.created_at),
    replaceAsset: (pid: string, name: string, a: { size: number; sha256: string; mime: string; original: string }) =>
      q.replaceAsset.run(a.size, a.sha256, a.mime, a.original, pid, name),
    deleteAsset: (pid: string, name: string) => q.deleteAsset.run(pid, name),
  };
}

export type Db = ReturnType<typeof openDb>;

