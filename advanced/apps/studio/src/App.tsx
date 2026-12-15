import { useCallback, useEffect, useState } from 'react';
import { julianDate } from '@tether/engine';
import { Api, ApiError, loadAuth, saveAuth, type ProjectDetail, type ProjectSummary } from './api';
import { EditorScreen } from './editor/Editor';
import {importQuick} from './importQuick';

export function App() {
  const [auth, setAuth] = useState(loadAuth);
  const api = auth ? new Api(auth.server, auth.token) : null;
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(location.hash.slice(1)).get('p'));

  useEffect(() => {
    const h = openId ? `#p=${openId}` : '';
    if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
  }, [openId]);

  if (!api) return <Login onAuth={(a) => (saveAuth(a), setAuth(a))} />;
  if (openId) return <Open api={api} id={openId} onBack={() => setOpenId(null)} />;
  return (
    <Projects
      api={api}
      onOpen={setOpenId}
      onLogout={() => {
        saveAuth(null);
        setAuth(null);
      }}
    />
  );
}

function Telemetry() {
  const [jd, setJd] = useState(julianDate());
  useEffect(() => {
    const t = setInterval(() => setJd(julianDate()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="mono dim">JD {jd.toFixed(5)}</span>;
}

function Login({ onAuth }: { onAuth: (a: { server: string; token: string }) => void }) {
  const [server, setServer] = useState('');
  const [token, setToken] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="login">
      <form
        className="login-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await new Api(server, token).config();
            onAuth({ server, token });
          } catch (e) {
            setErr(e instanceof ApiError && e.status === 401 ? 'Wrong token.' : `Can't reach server: ${(e as Error).message}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="brand-lg">openstAR</div>
        <div className="mono dim">Constellation Labs at Espronceda</div>
        <a href="/studio/quick/index.html">Open Quick Studio without signing in ↗</a>
        <label>
          <span className="mono dim">admin token</span>
          <input autoFocus type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="printed by the server on start" />
        </label>
        <label>
          <span className="mono dim">server (blank = this origin)</span>
          <input type="url" value={server} onChange={(e) => setServer(e.target.value)} placeholder="https://studio.example.org" />
        </label>
        {err && <div className="error">{err}</div>}
        <button className="primary" disabled={!token || busy}>
          {busy ? 'connecting…' : 'enter'}
        </button>
        <Telemetry />
      </form>
    </div>
  );
}

function Projects({ api, onOpen, onLogout }: { api: Api; onOpen: (id: string) => void; onLogout: () => void }) {
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const load = useCallback(() => api.list().then(setList).catch((e) => setErr(e.message)), [api]);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <div className="projects">
      <header className="topbar">
        <span className="brand mono">openstAR</span>
        <span className="title">Projects</span>
        <a href="/studio/quick/index.html" target="_blank" rel="noreferrer">Quick Studio ↗</a>
        <span className="grow" />
        <Telemetry />
        <button className="ghost small" onClick={onLogout}>
          sign out
        </button>
      </header>
      <div className="projects-body">
        <form
          className="new-project"
          onSubmit={async (e) => {
            e.preventDefault();
            const p = await api.create(title || 'Untitled',{title:title||'Untitled',tracking:{provider:'8thwall'}});
            setTitle('');
            onOpen(p.id);
          }}
        >
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New project title" />
          <button className="primary">create</button>
          <label className="ghost file-btn" title="Create a project from a manifest.json">
            import ZIP or manifest
            <input
              type="file"
              accept="application/json,.json,.zip"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  if(f.name.toLowerCase().endsWith('.zip')){onOpen(await importQuick(f,api));return}
                  const m = JSON.parse(await f.text());
                  const p = await api.create(m.title || f.name.replace(/\.json$/, ''), m);
                  onOpen(p.id);
                } catch (er) {
                  setErr(`Import failed: ${(er as Error).message}`);
                }
              }}
            />
          </label>
        </form>
        {err && <div className="error">{err}</div>}
        {!list && !err && <div className="mono dim">loading…</div>}
        {list && !list.length && <div className="empty mono dim">NO PROJECTS — create one above</div>}
        <div className="project-grid">
          {list?.map((p) => (
            <div key={p.id} className="project-card" onClick={() => onOpen(p.id)}>
              <div className="pc-title">{p.title}</div>
              <div className="mono dim">/{p.slug}</div>
              <div className="pc-meta mono">
                <span className={p.publishedAt ? 'live' : 'dim'}>{p.publishedAt ? `● live v${p.version}` : '○ draft'}</span>
                <span className="dim">{new Date(p.updatedAt).toLocaleDateString()}</span>
              </div>
              <div className="pc-actions" onClick={(e) => e.stopPropagation()}>
                {p.publishedAt && (
                  <a className="ghost small" href={p.links.viewer} target="_blank" rel="noreferrer">
                    open
                  </a>
                )}
                <button className="ghost small" onClick={() => api.duplicate(p.id).then(load)}>
                  duplicate
                </button>
                <button
                  className="danger small"
                  onClick={async () => {
                    if (!confirm(`Delete "${p.title}" and all its assets?`)) return;
                    await api.remove(p.id);
                    load();
                  }}
                >
                  delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Open({ api, id, onBack }: { api: Api; id: string; onBack: () => void }) {
  const [p, setP] = useState<ProjectDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.get(id).then(setP).catch((e) => setErr(e.message));
  }, [api, id]);
  if (err)
    return (
      <div className="login">
        <div className="login-card">
          <div className="error">{err}</div>
          <button className="ghost" onClick={onBack}>
            back
          </button>
        </div>
      </div>
    );
  if (!p) return <div className="loading mono dim">loading project…</div>;
  return <EditorScreen key={p.id} api={api} project={p} onBack={onBack} />;
}

