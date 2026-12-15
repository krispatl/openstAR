import type { ReactNode } from 'react';
import type { Content, Target } from '@tether/engine';
import type { Asset } from '../api';
import { fmtSize } from './AssetPicker';
import type { Editor } from './store';

const ICON: Record<string, string> = {
  model: '◆',
  image: '▣',
  video: '▶',
  audio: '♪',
  text: 'T',
  primitive: '●',
  particles: '✦',
  group: '▢',
  custom: '⚙',
};

export const ADDABLE = ['model', 'image', 'video', 'audio', 'text', 'primitive', 'particles', 'group'] as const;
export type Addable = (typeof ADDABLE)[number];

export function Outline({
  editor,
  assets,
  assetUrl,
  onAddTarget,
  onAddContent,
  compile,
  usedAssets,
  onDeleteAsset,
}: {
  editor: Editor;
  assets: Asset[];
  assetUrl: (p: string) => string;
  onAddTarget: (f: File) => void;
  onAddContent: (targetId: string, type: Addable) => void;
  compile: { stale: boolean; busy: boolean; progress: number; run: () => void; needed: boolean };
  usedAssets: Set<string>;
  onDeleteAsset: (name: string) => void;
}) {
  const { state } = editor;
  const sel = state.selection;
  return (
    <div className="outline">
      <div className={`outline-row project ${sel.kind === 'project' ? 'sel' : ''}`} onClick={() => editor.select({ kind: 'project' })}>
        <span className="mono">⌂</span> {state.manifest.title || 'Project'}
      </div>

      <div className="outline-head">
        <span>Targets</span>
        <label className="ghost small file-btn" title="Add an image target">
          + target
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onAddTarget(f);
            }}
          />
        </label>
      </div>

      {compile.needed && (
        <div className={`compile ${compile.stale ? 'stale' : 'ok'}`}>
          {compile.busy ? (
            <>
              <div className="mono">compiling {compile.progress.toFixed(0)}%</div>
              <div className="bar">
                <div style={{ width: `${compile.progress}%` }} />
              </div>
            </>
          ) : compile.stale ? (
            <>
              <span className="mono">targets changed</span>
              <button className="primary small" onClick={compile.run}>
                compile
              </button>
            </>
          ) : (
            <>
              <span className="mono dim">targets compiled</span>
              <button className="ghost small" onClick={compile.run}>
                recompile
              </button>
            </>
          )}
        </div>
      )}

      {state.manifest.targets.map((t, i) => (
        <TargetRow key={t.id} t={t} i={i} editor={editor} assetUrl={assetUrl} onAddContent={onAddContent} />
      ))}

      <details className="assets">
        <summary className="outline-head">
          <span>Assets</span>
          <span className="mono dim">{fmtSize(assets.reduce((n, a) => n + a.size, 0))}</span>
        </summary>
        {assets.map((a) => (
          <div key={a.name} className={`asset-row ${usedAssets.has(a.name) ? '' : 'unused'}`} title={a.original}>
            <span className="grow ellipsis">{a.name}</span>
            <span className="mono dim">{fmtSize(a.size)}</span>
            {!usedAssets.has(a.name) && (
              <button className="ghost small" title="Delete unused asset" onClick={() => onDeleteAsset(a.name)}>
                ✕
              </button>
            )}
          </div>
        ))}
        {!assets.length && <div className="mono dim pad">no uploads yet</div>}
      </details>
    </div>
  );
}

function TargetRow({
  t,
  i,
  editor,
  assetUrl,
  onAddContent,
}: {
  t: Target;
  i: number;
  editor: Editor;
  assetUrl: (p: string) => string;
  onAddContent: (targetId: string, type: Addable) => void;
}) {
  const { state } = editor;
  const sel = state.selection;
  const active = state.activeTarget === t.id;
  // nest children under parents
  const children = (pid?: string) => t.content.filter((c) => (c.parent ?? undefined) === pid || (pid === undefined && c.parent && !t.content.some((x) => x.id === c.parent)));
  const renderItems = (items: Content[], depth: number): ReactNode =>
    items.map((c) => (
      <div key={c.id}>
        <div
          className={`outline-row item ${sel.kind === 'content' && sel.id === c.id ? 'sel' : ''} ${c.visible ? '' : 'hidden-item'}`}
          style={{ paddingLeft: 22 + depth * 14 }}
          onClick={() => editor.select({ kind: 'content', id: c.id })}
        >
          <span className="icon">{ICON[c.type] ?? '?'}</span>
          <span className="grow ellipsis">{c.name || c.id}</span>
          <button
            className="eye"
            title={c.visible ? 'hide' : 'show'}
            onClick={(e) => {
              e.stopPropagation();
              editor.updateContent(c.id, (x) => (x.visible = !x.visible));
            }}
          >
            {c.visible ? '◉' : '○'}
          </button>
        </div>
        {renderItems(t.content.filter((x) => x.parent === c.id), depth + 1)}
      </div>
    ));
  return (
    <div className={`target ${active ? 'active' : ''}`}>
      <div
        className={`outline-row target-row ${sel.kind === 'target' && sel.id === t.id ? 'sel' : ''}`}
        onClick={() => editor.select({ kind: 'target', id: t.id })}
      >
        {t.image ? <img src={assetUrl(t.image)} alt="" /> : <span className="thumb-empty" />}
        <span className="grow">
          <span className="ellipsis block">{t.name || t.id}</span>
          <span className="mono dim">
            #{i} · {t.content.length} items
          </span>
        </span>
      </div>
      {active && (
        <>
          {renderItems(children(undefined), 0)}
          <div className="add-row">
            <select
              value=""
              onChange={(e) => {
                const v = e.target.value as Addable;
                if (v) onAddContent(t.id, v);
              }}
            >
              <option value="">+ add content</option>
              {ADDABLE.map((a) => (
                <option key={a} value={a}>
                  {ICON[a]} {a}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  );
}
