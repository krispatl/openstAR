import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  compileTargets,
  makeContent,
  makeTarget,
  particlePresets,
  scoreTargetImage,
  type Content,
  type Engine,
  type Manifest,
} from '@tether/engine';
import type { Api, Asset, ProjectDetail, ProjectSummary } from '../api';
import { kindOf } from './AssetPicker';
import { Inspector } from './Inspector';
import { Outline, type Addable } from './Outline';
import { PublishDialog } from './PublishDialog';
import { uid, useEditor } from './store';
import { Viewport, type GizmoMode } from './Viewport';

type SaveState = { kind: 'saved'; at: Date } | { kind: 'saving' } | { kind: 'dirty' } | { kind: 'error'; message: string };
interface Toast {
  id: number;
  text: string;
  tone?: 'warn' | 'error';
}

function referenced(m: Manifest) {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') v.startsWith('assets/') && out.add(v.slice(7));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(m);
  return out;
}

const targetsKey = (m: Manifest) => JSON.stringify(m.targets.map((t) => t.image ?? ''));

async function imageSize(f: Blob): Promise<{ w: number; h: number; score: number }> {
  const img = new Image();
  const url = URL.createObjectURL(f);
  img.src = url;
  await img.decode();
  const score = scoreTargetImage(img);
  URL.revokeObjectURL(url);
  return { w: img.naturalWidth, h: img.naturalHeight, score };
}

export function EditorScreen({ api, project, onBack }: { api: Api; project: ProjectDetail; onBack: () => void }) {
  const editor = useEditor(project.manifest);
  const { state } = editor;
  const [summary, setSummary] = useState<ProjectSummary>(project);
  const [assets, setAssets] = useState<Asset[]>(project.assets);
  const [save, setSave] = useState<SaveState>({ kind: 'saved', at: new Date(project.updatedAt) });
  const [mode, setMode] = useState<GizmoMode>('translate');
  const [publishing, setPublishing] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [compiling, setCompiling] = useState<number | null>(null);
  const [uploads, setUploads] = useState<Record<string, number>>({});
  const engineRef = useRef<Engine | null>(null);
  const savedRev = useRef(0);
  const saving = useRef<Promise<void> | null>(null);

  const toast = useCallback((text: string, tone?: Toast['tone']) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3500);
  }, []);

  const assetBase = project.assetBase;
  const assetUrl = useCallback((p: string) => new URL(p, assetBase).href, [assetBase]);

  // ---------------------------------------------------------------- autosave
  const doSave = useCallback(async () => {
    const { manifest, rev } = editor.get();
    if (rev === savedRev.current) return;
    setSave({ kind: 'saving' });
    try {
      const r = await api.save(project.id, manifest);
      savedRev.current = rev;
      setSummary((s) => ({ ...s, title: r.title, slug: r.slug, links: r.links, updatedAt: r.updatedAt }));
      setSave(editor.get().rev === rev ? { kind: 'saved', at: new Date() } : { kind: 'dirty' });
    } catch (e) {
      setSave({ kind: 'error', message: (e as Error).message });
    }
  }, [api, editor, project.id]);

  const flushSave = useCallback(async () => {
    while (saving.current) await saving.current;
    saving.current = doSave().finally(() => (saving.current = null));
    await saving.current;
  }, [doSave]);

  useEffect(() => {
    if (state.rev === savedRev.current) return;
    setSave({ kind: 'dirty' });
    const t = setTimeout(() => void flushSave(), 700);
    return () => clearTimeout(t);
  }, [state.rev, flushSave]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (editor.get().rev !== savedRev.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editor]);

  // ---------------------------------------------------------------- uploads
  const upload = useCallback(
    async (f: File, opts: { name?: string; replace?: boolean } = {}) => {
      const key = f.name + Math.random();
      setUploads((u) => ({ ...u, [key]: 0 }));
      try {
        const a = await api.upload(project.id, f, { ...opts, onProgress: (p) => setUploads((u) => ({ ...u, [key]: p })) });
        const list = await api.assets(project.id);
        setAssets(list);
        return a;
      } catch (e) {
        toast(`Upload failed: ${(e as Error).message}`, 'error');
        throw e;
      } finally {
        setUploads((u) => {
          const n = { ...u };
          delete n[key];
          return n;
        });
      }
    },
    [api, project.id, toast],
  );

  const addTarget = useCallback(
    async (f: File) => {
      const [{ w, h, score }, a] = await Promise.all([imageSize(f), upload(f)]);
      const id = uid('target');
      editor.edit((m) => {
        m.targets.push(makeTarget({ id, name: f.name.replace(/\.[^.]+$/, ''), image: a.path, aspect: h / w }));
      });
      editor.select({ kind: 'target', id });
      if (score < 0.35) toast(`Low detail image (score ${score}). Tracking works best with high-contrast, busy, non-repeating images.`, 'warn');
      else toast(`Target added · detail score ${score}`);
    },
    [editor, upload, toast],
  );

  const replaceTargetImage = useCallback(
    async (targetId: string, f: File) => {
      const [{ w, h, score }, a] = await Promise.all([imageSize(f), upload(f)]);
      editor.updateTarget(targetId, (t) => {
        t.image = a.path;
        t.aspect = h / w;
      });
      toast(`Image replaced · detail score ${score}. Recompile targets.`, score < 0.35 ? 'warn' : undefined);
    },
    [editor, upload, toast],
  );

  const addContent = useCallback(
    (targetId: string, type: Addable, extra: Record<string, unknown> = {}) => {
      const id = uid(type);
      const base: Record<string, unknown> = { id, type, name: '' };
      const defaults: Record<Addable, Record<string, unknown>> = {
        model: { src: '' },
        image: { src: '', transform: { position: [0, 0, 0.01] } },
        video: { src: '', transform: { position: [0, 0, 0.01] } },
        audio: { src: '' },
        text: { text: 'TEXT', transform: { position: [0, 0, 0.02] } },
        primitive: { shape: 'box' },
        particles: { particles: { ...particlePresets.signal, preset: 'signal' } },
        group: {},
      };
      let item: Content;
      try {
        item = makeContent({ ...base, ...defaults[type], ...extra } as never);
      } catch (e) {
        toast(String(e), 'error');
        return;
      }
      editor.edit((m) => {
        m.targets.find((t) => t.id === targetId)?.content.push(item);
      });
      editor.select({ kind: 'content', id });
    },
    [editor, toast],
  );

  const onDropFiles = useCallback(
    async (files: File[]) => {
      for (const f of files) {
        const kind = kindOf({ mime: f.type, name: f.name });
        const m = editor.get().manifest;
        const active = editor.get().activeTarget;
        if (kind === 'image' && (!m.targets.length || !active)) {
          await addTarget(f);
          continue;
        }
        if (!active) {
          toast('Add an image target first (drop a poster image).', 'warn');
          return;
        }
        if (kind === 'any') {
          toast(`Unsupported file: ${f.name}`, 'warn');
          continue;
        }
        const a = await upload(f);
        const name = f.name.replace(/\.[^.]+$/, '');
        if (kind === 'image') {
          const { w, h } = await imageSize(f);
          addContent(active, 'image', { src: a.path, name, width: w >= h ? 0.6 : 0.45 });
        } else addContent(active, kind, { src: a.path, name });
      }
    },
    [editor, addTarget, addContent, upload, toast],
  );

  // ---------------------------------------------------------------- compile targets
  const m = state.manifest;
  const compileNeeded = m.tracking.provider === 'mindar' && m.targets.length > 0;
  const stale = compileNeeded && (!m.tracking.targetsFile || m.meta.targetsKey !== targetsKey(m));
  const runCompile = useCallback(async () => {
    const mm = editor.get().manifest;
    const missing = mm.targets.filter((t) => !t.image);
    if (missing.length) {
      toast(`Targets without an image: ${missing.map((t) => t.name || t.id).join(', ')}`, 'error');
      return;
    }
    setCompiling(0);
    try {
      const blobs = await Promise.all(
        mm.targets.map((t) =>
          fetch(assetUrl(t.image!)).then((r) => {
            if (!r.ok) throw new Error(`could not fetch ${t.image}`);
            return r.blob();
          }),
        ),
      );
      const { data, targets } = await compileTargets(blobs, { onProgress: (p) => setCompiling(p) });
      const file = new File([data as BlobPart], 'targets.mind', { type: 'application/octet-stream' });
      const a = await upload(file, { name: 'targets.mind', replace: true });
      editor.edit((x) => {
        x.tracking.targetsFile = a.path;
        x.meta.targetsKey = targetsKey(x);
        x.meta.targetsCompiledAt = new Date().toISOString();
        targets.forEach((d, i) => x.targets[i] && (x.targets[i].aspect = Math.round(d.aspect * 10000) / 10000));
      });
      toast(`Compiled ${targets.length} target${targets.length > 1 ? 's' : ''} · ${(data.length / 1024).toFixed(0)} KB`);
    } catch (e) {
      toast(`Compile failed: ${(e as Error).message}`, 'error');
    } finally {
      setCompiling(null);
    }
  }, [editor, assetUrl, upload, toast]);

  // ---------------------------------------------------------------- keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        editor.redo();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave();
      } else if (!mod && e.key === 'w') setMode('translate');
      else if (!mod && e.key === 'e') setMode('rotate');
      else if (!mod && e.key === 'r') setMode('scale');
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        const sel = editor.get().selection;
        if (sel.kind === 'content') editor.removeContent(sel.id);
      } else if (e.key === 'Escape') editor.select({ kind: 'project' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, flushSave]);

  // particle burst preview from the inspector
  useEffect(() => {
    const f = (e: Event) => engineRef.current?.getContent((e as CustomEvent).detail)?.instance?.burst?.(200);
    window.addEventListener('tether-studio-burst', f);
    return () => window.removeEventListener('tether-studio-burst', f);
  }, []);

  const used = useMemo(() => referenced(state.manifest), [state.manifest]);
  const uploading = Object.values(uploads);

  const saveLabel =
    save.kind === 'saved'
      ? `saved ${save.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : save.kind === 'saving'
        ? 'saving…'
        : save.kind === 'dirty'
          ? 'unsaved'
          : `save failed: ${save.message}`;

  return (
    <div className="editor">
      <header className="topbar">
        <button className="ghost small" onClick={async () => (await flushSave(), onBack())}>
          ← projects
        </button>
        <span className="brand mono">openstAR</span>
        <span className="title">{state.manifest.title}</span>
        <span className={`save mono ${save.kind}`}>{saveLabel}</span>
        {state.error && <span className="error-pill" title={state.error}>invalid</span>}
        <span className="grow" />
        <div className="seg">
          {(['translate', 'rotate', 'scale'] as const).map((k, i) => (
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)} title={`${k} (${'WER'[i]})`}>
              {['move', 'rotate', 'scale'][i]}
            </button>
          ))}
        </div>
        <button className="ghost small" disabled={!state.past.length} onClick={editor.undo} title="Undo (Ctrl+Z)">
          undo
        </button>
        <button className="ghost small" disabled={!state.future.length} onClick={editor.redo} title="Redo (Ctrl+Shift+Z)">
          redo
        </button>
        <button
          className="ghost small"
          onClick={async () => {
            await flushSave();
            const r = await api.previewToken(project.id);
            window.open(`${r.url}&mock=1`, '_blank');
          }}
          title="Open the draft in the viewer with the desktop mock tracker"
        >
          test
        </button>
        <button className="primary small" onClick={() => setPublishing(true)}>
          {summary.publishedAt ? `publish · v${summary.version}` : 'publish'}
        </button>
      </header>

      <aside className="left">
        <Outline
          editor={editor}
          assets={assets}
          assetUrl={assetUrl}
          onAddTarget={addTarget}
          onAddContent={(t, type) => addContent(t, type)}
          compile={{ needed: compileNeeded, stale, busy: compiling !== null, progress: compiling ?? 0, run: runCompile }}
          usedAssets={used}
          onDeleteAsset={async (name) => {
            try {
              await api.deleteAsset(project.id, name);
              setAssets(await api.assets(project.id));
            } catch (e) {
              toast((e as Error).message, 'error');
            }
          }}
        />
      </aside>

      <main className="center">
        <Viewport
          editor={editor}
          projectKey={project.id}
          assetBase={assetBase}
          mode={mode}
          onDropFiles={onDropFiles}
          onEngine={(e) => (engineRef.current = e)}
        />
        {uploading.length > 0 && (
          <div className="upload-bar">
            <span className="mono">uploading {uploading.length}</span>
            <div className="bar">
              <div style={{ width: `${(uploading.reduce((a, b) => a + b, 0) / uploading.length) * 100}%` }} />
            </div>
          </div>
        )}
      </main>

      <aside className="right">
        <Inspector
          editor={editor}
          assets={assets}
          upload={(f) => upload(f)}
          onReplaceTargetImage={replaceTargetImage}
          assetUrl={assetUrl}
        />
      </aside>

      {publishing && (
        <PublishDialog
          api={api}
          project={summary}
          onClose={() => setPublishing(false)}
          beforePublish={async () => {
            await flushSave();
            if (savedRev.current !== editor.get().rev) throw Error('Save failed. Retry before sharing.');
            if (stale) throw Error('Compile the updated targets before sharing.');
            if (m.tracking.provider==='8thwall' && !m.tracking.imageTargetData.length) {
              if (!m.targets.length || m.targets.some(t=>!t.image || Math.abs(1/t.aspect-.75)>.002))
                throw Error('Add a portrait 3:4 print for each target. Quick Studio can crop your image.');
              if(new Set(m.targets.map(t=>t.providerName||t.id)).size!==m.targets.length) throw Error('Give every tracking target a unique name.');
            }
          }}
          onPublished={(p) => setSummary((s) => ({ ...s, ...p }))}
        />
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone ?? ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

