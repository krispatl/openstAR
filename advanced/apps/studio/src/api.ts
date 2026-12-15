import type { Manifest } from '@tether/engine';

export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  links: { viewer: string; mock: string; manifest: string };
}

export interface Asset {
  name: string;
  path: string;
  original?: string;
  mime: string;
  size: number;
  url: string;
  createdAt?: string;
}

export interface ProjectDetail extends ProjectSummary {
  manifest: Manifest;
  published: Manifest | null;
  assets: Asset[];
  assetBase: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: unknown,
  ) {
    super(message);
  }
}

const KEY = 'tether.studio.auth';

export function loadAuth(): { server: string; token: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v?.token ? v : null;
  } catch {
    return null;
  }
}
export function saveAuth(a: { server: string; token: string } | null) {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

export class Api {
  constructor(
    public server: string,
    private token: string,
  ) {
    this.server = server.replace(/\/$/, '');
  }

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await fetch(`${this.server}/api/admin${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!r.ok) throw new ApiError((json as { error?: string })?.error ?? `HTTP ${r.status}`, r.status, json);
    return json as T;
  }

  config = () => this.req<{ publicUrl: string; maxUploadMB: number }>('GET', '/config');
  list = () => this.req<ProjectSummary[]>('GET', '/projects');
  create = (title: string, manifest?: unknown) => this.req<ProjectSummary>('POST', '/projects', { title, manifest });
  get = (id: string) => this.req<ProjectDetail>('GET', `/projects/${id}`);
  save = (id: string, manifest: Manifest, extra: { title?: string; slug?: string } = {}) =>
    this.req<ProjectSummary & { manifest: Manifest }>('PUT', `/projects/${id}`, { manifest, ...extra });
  remove = (id: string) => this.req<{ ok: true }>('DELETE', `/projects/${id}`);
  duplicate = (id: string) => this.req<ProjectSummary>('POST', `/projects/${id}/duplicate`);
  publish = (id: string) => this.req<ProjectSummary & { warnings: string[] }>('POST', `/projects/${id}/publish`);
  unpublish = (id: string) => this.req<{ ok: true }>('POST', `/projects/${id}/unpublish`);
  previewToken = (id: string) => this.req<{ token: string; url: string; expiresAt: string }>('POST', `/projects/${id}/preview-token`);
  assets = (id: string) => this.req<Asset[]>('GET', `/projects/${id}/assets`);
  deleteAsset = (id: string, name: string, force = false) =>
    this.req<{ ok: true }>('DELETE', `/projects/${id}/assets/${encodeURIComponent(name)}${force ? '?force=1' : ''}`);

  exportUrl(id: string, draft = false) {
    return `${this.server}/api/admin/projects/${id}/export${draft ? '?draft=1' : ''}`;
  }

  async download(id: string, draft = false) {
    const r = await fetch(this.exportUrl(id, draft), { headers: { Authorization: `Bearer ${this.token}` } });
    if (!r.ok) throw new ApiError(`export failed (${r.status})`, r.status, null);
    const blob = await r.blob();
    const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'export.zip';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /** multipart upload with progress */
  upload(id: string, file: Blob, opts: { name?: string; replace?: boolean; onProgress?: (f: number) => void } = {}) {
    return new Promise<Asset>((resolve, reject) => {
      const fd = new FormData();
      fd.append('file', file, opts.name ?? (file as File).name ?? 'file');
      if (opts.name) fd.append('name', opts.name);
      if (opts.replace) fd.append('replace', '1');
      const x = new XMLHttpRequest();
      x.open('POST', `${this.server}/api/admin/projects/${id}/assets`);
      x.setRequestHeader('Authorization', `Bearer ${this.token}`);
      x.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.(e.loaded / e.total);
      x.onload = () => {
        let body: unknown = null;
        try {
          body = JSON.parse(x.responseText);
        } catch {
          /* */
        }
        if (x.status >= 200 && x.status < 300) resolve(body as Asset);
        else reject(new ApiError((body as { error?: string })?.error ?? `upload failed (${x.status})`, x.status, body));
      };
      x.onerror = () => reject(new ApiError('network error', 0, null));
      x.send(fd);
    });
  }
}
