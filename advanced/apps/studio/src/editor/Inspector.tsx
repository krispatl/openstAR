import { useState } from 'react';
import {
  BehaviorSchema,
  ParticleConfigSchema,
  particlePresets,
  type Behavior,
  type Content,
  type Manifest,
  type ParticleConfig,
  type Target,
} from '@tether/engine';
import type { Asset } from '../api';
import { AssetPicker } from './AssetPicker';
import { Color, Num, Pair, Row, Section, Select, Slider, Text, Toggle, Vec3 } from './fields';
import { uid, type Editor } from './store';

interface Props {
  editor: Editor;
  assets: Asset[];
  upload: (f: File) => Promise<Asset>;
  onReplaceTargetImage: (targetId: string, f: File) => void;
  assetUrl: (path: string) => string;
}

export function Inspector(p: Props) {
  const { state } = p.editor;
  const sel = state.selection;
  if (sel.kind === 'content') {
    const found = p.editor.findContent(sel.id);
    if (found) return <ContentInspector {...p} item={found.item} target={found.target} />;
  }
  if (sel.kind === 'target') {
    const t = state.manifest.targets.find((x) => x.id === sel.id);
    if (t) return <TargetInspector {...p} target={t} />;
  }
  return <ProjectInspector {...p} manifest={state.manifest} />;
}

// ====================================================================== project

function ProjectInspector({ editor, manifest: m }: Props & { manifest: Manifest }) {
  const set = (fn: (m: Manifest) => void) => editor.edit(fn);
  const t = m.tracking;
  return (
    <div className="inspector">
      <div className="insp-head">
        <span className="badge">project</span>
        <span className="mono dim">{m.id}</span>
      </div>
      <Section title="Project">
        <Row label="title">
          <Text value={m.title} onChange={(v) => set((x) => (x.title = v))} />
        </Row>
      </Section>
      <Section title="Tracking">
        <Row label="provider" hint="mindar: open-source image tracking · 8thwall: self-hosted XR8 · webxr: surface placement · mock: desktop">
          <Select value={t.provider} options={['mindar', '8thwall', 'webxr', 'mock'] as const} onChange={(v) => set((x) => (x.tracking.provider = v))} />
        </Row>
        {t.provider === 'mindar' && (
          <>
            <Row label="max tracked" hint="targets tracked at once (more = slower)">
              <Num value={t.maxTrack} step={1} min={1} max={8} precision={0} onChange={(v) => set((x) => (x.tracking.maxTrack = v))} />
            </Row>
            <Row label="warmup frames" hint="frames before content appears (higher = fewer false positives)">
              <Num value={t.warmupTolerance} step={1} min={0} precision={0} onChange={(v) => set((x) => (x.tracking.warmupTolerance = v))} />
            </Row>
            <Row label="miss frames" hint="missed frames before 'lost'">
              <Num value={t.missTolerance} step={1} min={0} precision={0} onChange={(v) => set((x) => (x.tracking.missTolerance = v))} />
            </Row>
            <Row label="filter cutoff" hint="One-Euro min cutoff: lower = smoother, laggier">
              <Num value={t.filterMinCF} step={0.0001} precision={5} min={0} onChange={(v) => set((x) => (x.tracking.filterMinCF = v))} />
            </Row>
            <Row label="filter beta" hint="One-Euro beta: higher = more responsive to fast motion">
              <Num value={t.filterBeta} step={10} precision={1} min={0} onChange={(v) => set((x) => (x.tracking.filterBeta = v))} />
            </Row>
            <Row label="targets file">
              <span className="mono dim">{t.targetsFile ?? 'not compiled'}</span>
            </Row>
          </>
        )}
        {t.provider === '8thwall' && (
          <>
            <Row label="engine src" hint="Leave blank to use bundled 8th Wall">
              <Text value={t.engineSrc ?? ''} onChange={(v) => set((x) => (x.tracking.engineSrc = v || undefined))} />
            </Row>
            <Row label="target data" hint="Leave blank to build from 3:4 prints">
              <Text
                value={t.imageTargetData.join(', ')}
                onChange={(v) =>
                  set((x) => (x.tracking.imageTargetData = v.split(',').map((s) => s.trim()).filter(Boolean)))
                }
              />
            </Row>
            <Row label="pose fix °" hint="extra rotation if your engine build reports a different image axis">
              <Vec3 value={t.poseRotationFix} step={1} onChange={(v) => set((x) => (x.tracking.poseRotationFix = v))} />
            </Row>
          </>
        )}
        {t.provider === 'webxr' && (
          <Row label="surface scale" hint="metres per anchor unit when placed on a surface">
            <Num value={t.surfaceScale} step={0.01} min={0.01} onChange={(v) => set((x) => (x.tracking.surfaceScale = v))} />
          </Row>
        )}
        <Row label="camera">
          <Select value={t.facingMode} options={['environment', 'user'] as const} onChange={(v) => set((x) => (x.tracking.facingMode = v))} />
        </Row>
      </Section>
      <Section title="Scene">
        <Row label="ambient">
          <Slider value={m.scene.ambient} max={3} onChange={(v) => set((x) => (x.scene.ambient = v))} />
        </Row>
        <Row label="directional">
          <Slider value={m.scene.directional} max={5} onChange={(v) => set((x) => (x.scene.directional = v))} />
        </Row>
        <Row label="light dir">
          <Vec3 value={m.scene.lightDirection} step={0.05} onChange={(v) => set((x) => (x.scene.lightDirection = v))} />
        </Row>
        <Row label="environment">
          <Select value={m.scene.environment} options={['studio', 'none'] as const} onChange={(v) => set((x) => (x.scene.environment = v))} />
        </Row>
        <Row label="tone mapping">
          <Select value={m.scene.toneMapping} options={['agx', 'aces', 'neutral', 'none'] as const} onChange={(v) => set((x) => (x.scene.toneMapping = v))} />
        </Row>
        <Row label="exposure">
          <Slider value={m.scene.exposure} min={0.1} max={3} onChange={(v) => set((x) => (x.scene.exposure = v))} />
        </Row>
      </Section>
      <Section title="Viewer">
        <Row label="title">
          <Text value={m.ui.title} placeholder={m.title} onChange={(v) => set((x) => (x.ui.title = v))} />
        </Row>
        <Row label="start label">
          <Text value={m.ui.startLabel} onChange={(v) => set((x) => (x.ui.startLabel = v))} />
        </Row>
        <Row label="scan hint">
          <Text value={m.ui.scanHint} onChange={(v) => set((x) => (x.ui.scanHint = v))} />
        </Row>
        <Row label="accent">
          <Color value={m.ui.accent} onChange={(v) => set((x) => (x.ui.accent = v))} />
        </Row>
        <Row label="start screen" hint="needed on iOS for sound; turn off for silent experiences">
          <Toggle value={m.ui.showStart} onChange={(v) => set((x) => (x.ui.showStart = v))} />
        </Row>
        <Row label="credits">
          <Text value={m.ui.credits} onChange={(v) => set((x) => (x.ui.credits = v))} />
        </Row>
      </Section>
    </div>
  );
}

// ====================================================================== target

function TargetInspector({ editor, target: t, onReplaceTargetImage, assetUrl }: Props & { target: Target }) {
  const set = (fn: (t: Target) => void) => editor.updateTarget(t.id, fn);
  const m = editor.state.manifest;
  const idx = m.targets.findIndex((x) => x.id === t.id);
  const [idDraft, setIdDraft] = useState<string | null>(null);
  return (
    <div className="inspector">
      <div className="insp-head">
        <span className="badge cyan">target {idx}</span>
        <span className="mono dim">{t.id}</span>
      </div>
      <Section title="Image">
        {t.image ? (
          <img className="target-thumb" src={assetUrl(t.image)} alt="" />
        ) : (
          <div className="mono dim">no image</div>
        )}
        <label className="ghost small file-btn">
          replace image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onReplaceTargetImage(t.id, f);
            }}
          />
        </label>
        <Row label="aspect h/w">
          <Num value={t.aspect} step={0.001} min={0.01} onChange={(v) => set((x) => (x.aspect = v))} />
        </Row>
        <Row label="print width cm" hint="informational: real-world scale of 1 unit">
          <Num value={t.physicalWidthCm ?? 0} step={0.5} min={0} precision={1} onChange={(v) => set((x) => (x.physicalWidthCm = v || undefined))} />
        </Row>
      </Section>
      <Section title="Target">
        <Row label="name">
          <Text value={t.name} onChange={(v) => set((x) => (x.name = v))} />
        </Row>
        <Row label="id" hint="must be unique; used for 8th Wall target names unless provider name is set">
          <input
            type="text"
            value={idDraft ?? t.id}
            onChange={(e) => setIdDraft(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '-'))}
            onBlur={() => {
              const v = (idDraft ?? '').trim();
              setIdDraft(null);
              if (!v || v === t.id || editor.allIds().has(v)) return;
              editor.edit((mm) => {
                const tt = mm.targets.find((x) => x.id === t.id);
                if (tt) tt.id = v;
              });
              editor.select({ kind: 'target', id: v });
            }}
          />
        </Row>
        {m.tracking.provider === '8thwall' && (
          <Row label="provider name">
            <Text value={t.providerName ?? ''} placeholder={t.id} onChange={(v) => set((x) => (x.providerName = v || undefined))} />
          </Row>
        )}
      </Section>
      <Section title="When lost">
        <Row label="behaviour">
          <Select value={t.onLost} options={['hide', 'fade', 'freeze'] as const} onChange={(v) => set((x) => (x.onLost = v))} />
        </Row>
        {t.onLost === 'freeze' && (
          <Row label="freeze for s" hint="0 = until found again">
            <Num value={t.freezeFor} step={0.5} min={0} precision={1} onChange={(v) => set((x) => (x.freezeFor = v))} />
          </Row>
        )}
        <Row label="smoothing" hint="extra pose smoothing on top of the tracker filter">
          <Slider value={t.smoothing} max={0.95} onChange={(v) => set((x) => (x.smoothing = v))} />
        </Row>
      </Section>
      <Section title="Gestures">
        <Row label="rotate">
          <Toggle value={t.gestures.rotate} onChange={(v) => set((x) => (x.gestures.rotate = v))} />
        </Row>
        <Row label="pinch scale">
          <Toggle value={t.gestures.scale} onChange={(v) => set((x) => (x.gestures.scale = v))} />
        </Row>
        <Row label="move" hint="one-finger drag moves across the image (rotate becomes two-finger twist)">
          <Toggle value={t.gestures.move} onChange={(v) => set((x) => (x.gestures.move = v))} />
        </Row>
        {t.gestures.scale && (
          <Row label="scale range">
            <Pair value={[t.gestures.minScale, t.gestures.maxScale]} step={0.05} labels={['min', 'max']} onChange={([a, b]) => set((x) => ((x.gestures.minScale = a), (x.gestures.maxScale = b)))} />
          </Row>
        )}
      </Section>
      <div className="insp-actions">
        <button
          className="ghost small"
          disabled={idx <= 0}
          onClick={() =>
            editor.edit((mm) => {
              const [x] = mm.targets.splice(idx, 1);
              mm.targets.splice(idx - 1, 0, x);
            })
          }
        >
          ↑ move
        </button>
        <button
          className="ghost small"
          disabled={idx >= m.targets.length - 1}
          onClick={() =>
            editor.edit((mm) => {
              const [x] = mm.targets.splice(idx, 1);
              mm.targets.splice(idx + 1, 0, x);
            })
          }
        >
          ↓ move
        </button>
        <button
          className="danger small"
          onClick={() => {
            if (!confirm(`Delete target "${t.name || t.id}" and its ${t.content.length} content items?`)) return;
            editor.edit((mm) => (mm.targets = mm.targets.filter((x) => x.id !== t.id)));
            editor.select({ kind: 'project' });
          }}
        >
          delete target
        </button>
      </div>
    </div>
  );
}

// ====================================================================== content

const TYPE_COLOR: Record<string, string> = {
  model: 'cyan',
  image: 'amber',
  video: 'magenta',
  audio: 'violet',
  text: '',
  primitive: 'cyan',
  particles: 'magenta',
  group: '',
  custom: 'amber',
};

function ContentInspector(p: Props & { item: Content; target: Target }) {
  const { editor, item, target, assets, upload } = p;
  const set = (fn: (c: Content) => void) => editor.updateContent(item.id, fn);
  // typed setter for the current item's variant
  const setT = <T extends Content['type']>(fn: (c: Extract<Content, { type: T }>) => void) => set((c) => fn(c as Extract<Content, { type: T }>));
  const tr = item.transform;
  const uniform = typeof tr.scale === 'number';
  const descendants = (id: string): Set<string> => {
    const out = new Set<string>([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of target.content) if (c.parent && out.has(c.parent) && !out.has(c.id)) (out.add(c.id), (grew = true));
    }
    return out;
  };
  const blocked = descendants(item.id);
  return (
    <div className="inspector">
      <div className="insp-head">
        <span className={`badge ${TYPE_COLOR[item.type]}`}>{item.type}</span>
        <span className="mono dim">{item.id}</span>
      </div>
      <Section title="Item">
        <Row label="name">
          <Text value={item.name} placeholder={item.id} onChange={(v) => set((c) => (c.name = v))} />
        </Row>
        <Row label="visible">
          <Toggle value={item.visible} onChange={(v) => set((c) => (c.visible = v))} />
        </Row>
        <Row label="parent">
          <select value={item.parent ?? ''} onChange={(e) => set((c) => (c.parent = e.target.value || undefined))}>
            <option value="">— target —</option>
            {target.content
              .filter((c) => !blocked.has(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.id}
                </option>
              ))}
          </select>
        </Row>
        <Row label="render order">
          <Num value={item.order} step={1} precision={0} onChange={(v) => set((c) => (c.order = v))} />
        </Row>
      </Section>
      <Section title="Transform" right={<span className="mono dim">1 unit = image width</span>}>
        <Row label="position">
          <Vec3 value={tr.position} step={0.005} onChange={(v) => set((c) => (c.transform.position = v))} />
        </Row>
        <Row label="rotation °">
          <Vec3 value={tr.rotation} step={1} onChange={(v) => set((c) => (c.transform.rotation = v))} />
        </Row>
        <Row label="scale">
          {uniform ? (
            <Num value={tr.scale as number} step={0.01} onChange={(v) => set((c) => (c.transform.scale = v))} />
          ) : (
            <Vec3 value={tr.scale as [number, number, number]} step={0.01} onChange={(v) => set((c) => (c.transform.scale = v))} />
          )}
          <button
            type="button"
            className="ghost small"
            title={uniform ? 'per-axis scale' : 'uniform scale'}
            onClick={() =>
              set((c) => {
                const s = c.transform.scale;
                c.transform.scale = typeof s === 'number' ? [s, s, s] : s[0];
              })
            }
          >
            {uniform ? 'xyz' : '1'}
          </button>
        </Row>
      </Section>

      {item.type === 'model' && (
        <Section title="Model">
          <Row label="file">
            <AssetPicker assets={assets} kind="model" value={item.src} upload={upload} onChange={(v) => setT<'model'>((c) => (c.src = v))} />
          </Row>
          <Row label="clip" hint="animation clip name, * = all">
            <Text value={item.animation.clip} onChange={(v) => setT<'model'>((c) => (c.animation.clip = v || '*'))} />
          </Row>
          <Row label="loop">
            <Select value={item.animation.loop} options={['repeat', 'once', 'pingpong'] as const} onChange={(v) => setT<'model'>((c) => (c.animation.loop = v))} />
          </Row>
          <Row label="autoplay">
            <Toggle value={item.animation.autoplay} onChange={(v) => setT<'model'>((c) => (c.animation.autoplay = v))} />
          </Row>
          <Row label="speed">
            <Num value={item.animation.speed} step={0.05} onChange={(v) => setT<'model'>((c) => (c.animation.speed = v))} />
          </Row>
          <Row label="env intensity">
            <Slider value={item.envIntensity} max={3} onChange={(v) => setT<'model'>((c) => (c.envIntensity = v))} />
          </Row>
        </Section>
      )}

      {item.type === 'image' && (
        <Section title="Image">
          <Row label="file">
            <AssetPicker assets={assets} kind="image" value={item.src} upload={upload} onChange={(v) => setT<'image'>((c) => (c.src = v))} />
          </Row>
          <Row label="width">
            <Num value={item.width} step={0.01} min={0.001} onChange={(v) => setT<'image'>((c) => (c.width = v))} />
          </Row>
          <Row label="opacity">
            <Slider value={item.opacity} onChange={(v) => setT<'image'>((c) => (c.opacity = v))} />
          </Row>
          <Row label="blending">
            <Select value={item.blending} options={['normal', 'additive'] as const} onChange={(v) => setT<'image'>((c) => (c.blending = v))} />
          </Row>
          <Row label="double sided">
            <Toggle value={item.doubleSided} onChange={(v) => setT<'image'>((c) => (c.doubleSided = v))} />
          </Row>
        </Section>
      )}

      {item.type === 'video' && (
        <Section title="Video">
          <Row label="file">
            <AssetPicker assets={assets} kind="video" value={item.src} upload={upload} onChange={(v) => setT<'video'>((c) => (c.src = v))} />
          </Row>
          <Row label="width">
            <Num value={item.width} step={0.01} min={0.001} onChange={(v) => setT<'video'>((c) => (c.width = v))} />
          </Row>
          <Row label="transparency" hint="stacked: top half colour, bottom half white-on-black mask (works on iOS)">
            <Select value={item.alpha} options={['none', 'chroma', 'stacked'] as const} onChange={(v) => setT<'video'>((c) => (c.alpha = v))} />
          </Row>
          {item.alpha === 'chroma' && (
            <>
              <Row label="key colour">
                <Color value={item.chromaKey} onChange={(v) => setT<'video'>((c) => (c.chromaKey = v))} />
              </Row>
              <Row label="threshold">
                <Slider value={item.chromaThreshold} max={1} onChange={(v) => setT<'video'>((c) => (c.chromaThreshold = v))} />
              </Row>
              <Row label="smoothness">
                <Slider value={item.chromaSmoothness} max={0.5} onChange={(v) => setT<'video'>((c) => (c.chromaSmoothness = v))} />
              </Row>
            </>
          )}
          <Row label="opacity">
            <Slider value={item.opacity} onChange={(v) => setT<'video'>((c) => (c.opacity = v))} />
          </Row>
          <Row label="loop">
            <Toggle value={item.loop} onChange={(v) => setT<'video'>((c) => (c.loop = v))} />
          </Row>
          <Row label="muted" hint="unmuted video needs the start screen tap on iOS">
            <Toggle value={item.muted} onChange={(v) => setT<'video'>((c) => (c.muted = v))} />
          </Row>
          <Row label="play on found">
            <Toggle value={item.playOnFound} onChange={(v) => setT<'video'>((c) => (c.playOnFound = v))} />
          </Row>
        </Section>
      )}

      {item.type === 'audio' && (
        <Section title="Audio">
          <Row label="file">
            <AssetPicker assets={assets} kind="audio" value={item.src} upload={upload} onChange={(v) => setT<'audio'>((c) => (c.src = v))} />
          </Row>
          <Row label="volume">
            <Slider value={item.volume} max={2} onChange={(v) => setT<'audio'>((c) => (c.volume = v))} />
          </Row>
          <Row label="loop">
            <Toggle value={item.loop} onChange={(v) => setT<'audio'>((c) => (c.loop = v))} />
          </Row>
          <Row label="positional">
            <Toggle value={item.positional} onChange={(v) => setT<'audio'>((c) => (c.positional = v))} />
          </Row>
          {item.positional && (
            <Row label="ref distance">
              <Num value={item.refDistance} step={0.05} min={0.01} onChange={(v) => setT<'audio'>((c) => (c.refDistance = v))} />
            </Row>
          )}
          <Row label="play on found">
            <Toggle value={item.playOnFound} onChange={(v) => setT<'audio'>((c) => (c.playOnFound = v))} />
          </Row>
        </Section>
      )}

      {item.type === 'text' && (
        <Section title="Text">
          <Row label="text">
            <Text multiline value={item.text} onChange={(v) => setT<'text'>((c) => (c.text = v))} />
          </Row>
          <Row label="font">
            <Text value={item.font} onChange={(v) => setT<'text'>((c) => (c.font = v))} />
          </Row>
          <Row label="size">
            <Num value={item.size} step={0.005} min={0.005} onChange={(v) => setT<'text'>((c) => (c.size = v))} />
          </Row>
          <Row label="max width">
            <Num value={item.maxWidth} step={0.05} min={0.05} onChange={(v) => setT<'text'>((c) => (c.maxWidth = v))} />
          </Row>
          <Row label="align">
            <Select value={item.align} options={['left', 'center', 'right'] as const} onChange={(v) => setT<'text'>((c) => (c.align = v))} />
          </Row>
          <Row label="colour">
            <Color value={item.color} onChange={(v) => setT<'text'>((c) => (c.color = v))} />
          </Row>
          <Row label="background" hint="css colour or 'transparent'">
            <Text value={item.background} onChange={(v) => setT<'text'>((c) => (c.background = v || 'transparent'))} />
          </Row>
          <Row label="glow">
            <Slider value={item.glow} max={1.5} onChange={(v) => setT<'text'>((c) => (c.glow = v))} />
          </Row>
        </Section>
      )}

      {item.type === 'primitive' && (
        <Section title="Primitive">
          <Row label="shape">
            <Select
              value={item.shape}
              options={['box', 'sphere', 'plane', 'torus', 'cylinder', 'cone', 'ring', 'icosahedron'] as const}
              onChange={(v) => setT<'primitive'>((c) => (c.shape = v))}
            />
          </Row>
          <Row label="colour">
            <Color value={item.color} onChange={(v) => setT<'primitive'>((c) => (c.color = v))} />
          </Row>
          <Row label="emissive">
            <Color value={item.emissive} onChange={(v) => setT<'primitive'>((c) => (c.emissive = v))} />
          </Row>
          <Row label="metalness">
            <Slider value={item.metalness} onChange={(v) => setT<'primitive'>((c) => (c.metalness = v))} />
          </Row>
          <Row label="roughness">
            <Slider value={item.roughness} onChange={(v) => setT<'primitive'>((c) => (c.roughness = v))} />
          </Row>
          <Row label="opacity">
            <Slider value={item.opacity} onChange={(v) => setT<'primitive'>((c) => (c.opacity = v))} />
          </Row>
          <Row label="wireframe">
            <Toggle value={item.wireframe} onChange={(v) => setT<'primitive'>((c) => (c.wireframe = v))} />
          </Row>
        </Section>
      )}

      {item.type === 'particles' && (
        <ParticleEditor
          value={item.particles}
          assets={assets}
          upload={upload}
          onChange={(fn) => setT<'particles'>((c) => fn(c.particles))}
          onReplace={(cfg) => setT<'particles'>((c) => (c.particles = cfg))}
          onBurst={() => p.editor && window.dispatchEvent(new CustomEvent('tether-studio-burst', { detail: item.id }))}
        />
      )}

      {item.type === 'custom' && (
        <Section title="Custom">
          <Row label="kind" hint="registered with Engine.registerContent(kind, factory)">
            <Text value={item.kind} onChange={(v) => setT<'custom'>((c) => (c.kind = v))} />
          </Row>
          <Row label="props json">
            <Text
              multiline
              value={JSON.stringify(item.props, null, 1)}
              onChange={(v) => {
                try {
                  const j = JSON.parse(v);
                  setT<'custom'>((c) => (c.props = j));
                } catch {
                  alert('props must be valid JSON');
                }
              }}
            />
          </Row>
        </Section>
      )}

      <BehaviorsEditor editor={editor} item={item} target={target} />

      <div className="insp-actions">
        <button
          className="ghost small"
          onClick={() => {
            const id = uid(item.type);
            editor.edit((m) => {
              const t = m.targets.find((x) => x.id === target.id)!;
              const i = t.content.findIndex((c) => c.id === item.id);
              const copy = structuredClone(t.content[i]);
              copy.id = id;
              copy.name = (copy.name || item.id) + ' copy';
              copy.transform.position = [copy.transform.position[0] + 0.05, copy.transform.position[1] - 0.05, copy.transform.position[2]];
              t.content.splice(i + 1, 0, copy);
            });
            editor.select({ kind: 'content', id });
          }}
        >
          duplicate
        </button>
        <button className="danger small" onClick={() => editor.removeContent(item.id)}>
          delete
        </button>
      </div>
    </div>
  );
}

// ====================================================================== behaviors

const BEHAVIOR_TYPES = ['appear', 'spin', 'bob', 'pulse', 'billboard', 'tap'] as const;

function BehaviorsEditor({ editor, item, target }: { editor: Editor; item: Content; target: Target }) {
  const setB = (i: number, fn: (b: Behavior) => void) => editor.updateContent(item.id, (c) => fn(c.behaviors[i]));
  return (
    <Section
      title="Behaviors"
      right={
        <select
          className="add-select"
          value=""
          onChange={(e) => {
            const type = e.target.value as (typeof BEHAVIOR_TYPES)[number];
            if (!type) return;
            const b = BehaviorSchema.parse(type === 'tap' ? { type, action: 'burst' } : { type });
            editor.updateContent(item.id, (c) => c.behaviors.push(b));
          }}
        >
          <option value="">+ add</option>
          {BEHAVIOR_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      }
    >
      {!item.behaviors.length && <div className="mono dim">none</div>}
      {item.behaviors.map((b, i) => (
        <div className="card" key={i}>
          <div className="card-head">
            <span className="mono">{b.type === 'custom' ? `custom:${b.kind}` : b.type}</span>
            <span className="grow" />
            <Toggle value={b.enabled} onChange={(v) => setB(i, (x) => (x.enabled = v))} />
            <button className="ghost small" onClick={() => editor.updateContent(item.id, (c) => c.behaviors.splice(i, 1))}>
              ✕
            </button>
          </div>
          {b.type === 'spin' && (
            <>
              <Row label="axis">
                <Vec3 value={b.axis} step={0.1} onChange={(v) => setB(i, (x) => ((x as typeof b).axis = v))} />
              </Row>
              <Row label="speed °/s">
                <Num value={b.speed} step={1} onChange={(v) => setB(i, (x) => ((x as typeof b).speed = v))} />
              </Row>
            </>
          )}
          {b.type === 'bob' && (
            <>
              <Row label="axis">
                <Vec3 value={b.axis} step={0.1} onChange={(v) => setB(i, (x) => ((x as typeof b).axis = v))} />
              </Row>
              <Row label="amplitude">
                <Num value={b.amplitude} step={0.005} onChange={(v) => setB(i, (x) => ((x as typeof b).amplitude = v))} />
              </Row>
              <Row label="speed hz">
                <Num value={b.speed} step={0.05} onChange={(v) => setB(i, (x) => ((x as typeof b).speed = v))} />
              </Row>
            </>
          )}
          {b.type === 'pulse' && (
            <>
              <Row label="amount">
                <Num value={b.amount} step={0.01} onChange={(v) => setB(i, (x) => ((x as typeof b).amount = v))} />
              </Row>
              <Row label="speed hz">
                <Num value={b.speed} step={0.05} onChange={(v) => setB(i, (x) => ((x as typeof b).speed = v))} />
              </Row>
            </>
          )}
          {b.type === 'billboard' && (
            <Row label="lock to Y">
              <Toggle value={b.lockY} onChange={(v) => setB(i, (x) => ((x as typeof b).lockY = v))} />
            </Row>
          )}
          {b.type === 'appear' && (
            <>
              <Row label="effect">
                <Select value={b.effect} options={['scale', 'fade', 'rise', 'none'] as const} onChange={(v) => setB(i, (x) => ((x as typeof b).effect = v))} />
              </Row>
              <Row label="duration s">
                <Num value={b.duration} step={0.05} min={0.01} onChange={(v) => setB(i, (x) => ((x as typeof b).duration = v))} />
              </Row>
              <Row label="delay s">
                <Num value={b.delay} step={0.05} min={0} onChange={(v) => setB(i, (x) => ((x as typeof b).delay = v))} />
              </Row>
            </>
          )}
          {b.type === 'tap' && (
            <>
              <Row label="action">
                <Select
                  value={b.action}
                  options={['burst', 'playAnimation', 'toggleVideo', 'toggleVisible', 'link', 'emit'] as const}
                  onChange={(v) => setB(i, (x) => ((x as typeof b).action = v))}
                />
              </Row>
              {['burst', 'toggleVideo', 'toggleVisible'].includes(b.action) ? (
                <Row label="target item" hint="empty = this item">
                  <select value={b.value} onChange={(e) => setB(i, (x) => ((x as typeof b).value = e.target.value))}>
                    <option value="">— this —</option>
                    {target.content.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name || c.id}
                      </option>
                    ))}
                  </select>
                </Row>
              ) : (
                <Row label={b.action === 'link' ? 'url' : b.action === 'emit' ? 'event' : 'clip'}>
                  <Text value={b.value} onChange={(v) => setB(i, (x) => ((x as typeof b).value = v))} />
                </Row>
              )}
              {b.action === 'burst' && (
                <Row label="count">
                  <Num value={b.count} step={10} precision={0} min={1} onChange={(v) => setB(i, (x) => ((x as typeof b).count = Math.round(v)))} />
                </Row>
              )}
            </>
          )}
        </div>
      ))}
    </Section>
  );
}

// ====================================================================== particles

function ParticleEditor({
  value: c,
  onChange,
  onReplace,
  onBurst,
  assets,
  upload,
}: {
  value: ParticleConfig;
  onChange: (fn: (c: ParticleConfig) => void) => void;
  onReplace: (c: ParticleConfig) => void;
  onBurst: () => void;
  assets: Asset[];
  upload: (f: File) => Promise<Asset>;
}) {
  return (
    <>
      <Section
        title="Particles"
        right={
          <button className="ghost small" onClick={onBurst} title="Preview a burst of 200">
            burst
          </button>
        }
      >
        <Row label="preset" hint="copies the preset's values; edit freely afterwards">
          <select
            value={c.preset ?? ''}
            onChange={(e) => {
              const name = e.target.value;
              if (!name) return;
              onReplace(ParticleConfigSchema.parse({ ...particlePresets[name], preset: name, texture: c.texture }));
            }}
          >
            <option value="">— custom —</option>
            {Object.keys(particlePresets).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </Row>
        <Row label="rate /s">
          <Num value={c.rate} step={1} min={0} precision={1} onChange={(v) => onChange((x) => (x.rate = v))} />
        </Row>
        <Row label="max">
          <Num value={c.maxParticles} step={50} min={1} max={100000} precision={0} onChange={(v) => onChange((x) => (x.maxParticles = Math.round(v)))} />
        </Row>
        <Row label="lifetime s">
          <Pair value={c.lifetime} step={0.05} min={0.01} onChange={(v) => onChange((x) => (x.lifetime = v))} />
        </Row>
        <Row label="space" hint="world: particles stay behind when the target moves">
          <Select value={c.space} options={['local', 'world'] as const} onChange={(v) => onChange((x) => (x.space = v))} />
        </Row>
        <Row label="only when tracked">
          <Toggle value={c.emitWhenTracked} onChange={(v) => onChange((x) => (x.emitWhenTracked = v))} />
        </Row>
      </Section>
      <Section title="Emitter">
        <Row label="shape">
          <Select value={c.shape} options={['point', 'sphere', 'box', 'disc', 'ring', 'plane'] as const} onChange={(v) => onChange((x) => (x.shape = v))} />
        </Row>
        <Row label="size">
          <Vec3 value={c.shapeSize} step={0.01} onChange={(v) => onChange((x) => (x.shapeSize = v))} />
        </Row>
        <Row label="direction">
          <Vec3 value={c.direction} step={0.05} onChange={(v) => onChange((x) => (x.direction = v))} />
        </Row>
        <Row label="speed">
          <Pair value={c.speed} step={0.01} onChange={(v) => onChange((x) => (x.speed = v))} />
        </Row>
        <Row label="spread">
          <Slider value={c.spread} onChange={(v) => onChange((x) => (x.spread = v))} />
        </Row>
      </Section>
      <Section title="Forces">
        <Row label="gravity">
          <Vec3 value={c.gravity} step={0.01} onChange={(v) => onChange((x) => (x.gravity = v))} />
        </Row>
        <Row label="drag">
          <Num value={c.drag} step={0.05} min={0} onChange={(v) => onChange((x) => (x.drag = v))} />
        </Row>
        <Row label="turbulence">
          <Num value={c.turbulence} step={0.005} min={0} onChange={(v) => onChange((x) => (x.turbulence = v))} />
        </Row>
        <Row label="turb. scale">
          <Num value={c.turbulenceScale} step={0.1} min={0.01} onChange={(v) => onChange((x) => (x.turbulenceScale = v))} />
        </Row>
      </Section>
      <Section title="Look">
        <Row label="size">
          <Pair value={c.size} step={0.001} labels={['start', 'end']} min={0} onChange={(v) => onChange((x) => (x.size = v))} />
        </Row>
        <Row label="colour start">
          <Color value={c.colorStart} onChange={(v) => onChange((x) => (x.colorStart = v))} />
        </Row>
        <Row label="colour end">
          <Color value={c.colorEnd} onChange={(v) => onChange((x) => (x.colorEnd = v))} />
        </Row>
        <Row label="opacity">
          <Pair value={c.opacity} step={0.01} labels={['start', 'end']} min={0} max={1} onChange={(v) => onChange((x) => (x.opacity = v))} />
        </Row>
        <Row label="blending">
          <Select value={c.blending} options={['additive', 'normal'] as const} onChange={(v) => onChange((x) => (x.blending = v))} />
        </Row>
        <Row label="sprite" hint="optional texture (png with alpha)">
          <AssetPicker assets={assets} kind="image" value={c.texture ?? ''} upload={upload} onChange={(v) => onChange((x) => (x.texture = v || undefined))} />
        </Row>
      </Section>
    </>
  );
}

