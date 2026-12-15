import { useEffect, useRef, useState } from 'react';
import { Box3, Box3Helper, Color, GridHelper, MathUtils, Matrix4, Raycaster, Vector2, type Object3D } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Engine, type Manifest, type Tracker, type TrackerContext } from '@tether/engine';
import type { Editor } from './store';

/** Studio "tracker": the active target sits at the origin, the camera orbits it. */
class StudioTracker implements Tracker {
  readonly kind = 'studio';
  ctx!: TrackerContext;
  async init(ctx: TrackerContext) {
    this.ctx = ctx;
    const bg = document.createElement('div');
    bg.className = 'tether-mock-bg';
    ctx.background.appendChild(bg);
  }
  async start() {}
  show(index: number) {
    this.ctx.targets.forEach((_, i) => this.ctx.pose(i, i === index ? new Matrix4() : null));
  }
  stop() {}
  dispose() {}
}

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export function Viewport({
  editor,
  projectKey,
  assetBase,
  mode,
  onDropFiles,
  onEngine,
}: {
  editor: Editor;
  projectKey: string;
  assetBase: string;
  mode: GizmoMode;
  onDropFiles: (files: File[]) => void;
  onEngine?: (e: Engine | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const eng = useRef<{
    engine: Engine;
    tracker: StudioTracker;
    orbit: OrbitControls;
    gizmo: TransformControls;
    box: Box3Helper;
    ready: boolean;
    queue: Manifest | null;
    busy: boolean;
  } | null>(null);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { state } = editor;
  const activeIndex = state.manifest.targets.findIndex((t) => t.id === state.activeTarget);
  const selectedId = state.selection.kind === 'content' ? state.selection.id : null;

  // ---------------------------------------------------------------- mount engine
  useEffect(() => {
    const el = host.current!;
    const tracker = new StudioTracker();
    const engine = new Engine(el, {
      manifest: editor.get().manifest,
      baseUrl: assetBase,
      tracker,
      preview: true,
      showTargets: true,
      interactive: false,
    });
    const cam = engine.camera;
    cam.position.set(0.35, -0.55, 1.75);
    cam.near = 0.005;
    cam.far = 200;
    const orbit = new OrbitControls(cam, engine.renderer.domElement);
    orbit.enableDamping = true;
    orbit.target.set(0, 0, 0);
    orbit.update();
    const grid = new GridHelper(4, 40, new Color('#1d2a33'), new Color('#121a20'));
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.002;
    engine.scene.add(grid);
    const gizmo = new TransformControls(cam, engine.renderer.domElement);
    gizmo.setSize(0.8);
    engine.scene.add(gizmo.getHelper());
    const box = new Box3Helper(new Box3(), new Color('#ff2bd6'));
    box.visible = false;
    engine.scene.add(box);
    const ctx = { engine, tracker, orbit, gizmo, box, ready: false, queue: null as Manifest | null, busy: false };
    eng.current = ctx;

    gizmo.addEventListener('dragging-changed', (e) => {
      orbit.enabled = !e.value;
      if (!e.value) commitGizmo();
    });

    const offErr = engine.on('content:error', ({ id, error }) => setErrors((x) => ({ ...x, [id]: error.message })));
    const offFrame = engine.on('frame', () => {
      orbit.update();
      const obj = gizmo.object as Object3D | undefined;
      if (obj) {
        box.box.setFromObject(obj, true);
        box.visible = !box.box.isEmpty();
      } else box.visible = false;
    });

    // click to select
    const ray = new Raycaster();
    let down: { x: number; y: number } | null = null;
    const canvas = engine.renderer.domElement;
    const pd = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const pu = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      if ((gizmo as unknown as { dragging: boolean }).dragging) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
      const roots = engine.anchors.filter((a) => a.visible).map((a) => a.content);
      for (const hit of ray.intersectObjects(roots, true)) {
        let o: Object3D | null = hit.object;
        while (o && !o.userData.tetherId) o = o.parent;
        if (o) {
          editor.select({ kind: 'content', id: o.userData.tetherId });
          return;
        }
      }
      const a = editor.get().activeTarget;
      if (a) editor.select({ kind: 'target', id: a });
    };
    canvas.addEventListener('pointerdown', pd);
    canvas.addEventListener('pointerup', pu);

    engine
      .load()
      .then(() => {
        ctx.ready = true;
        engine.startPreviewLoop();
        showActive();
        attachGizmo();
        flush();
      })
      .catch((e) => setErrors((x) => ({ ...x, _engine: String(e?.message ?? e) })));
    onEngine?.(engine);

    return () => {
      offErr();
      offFrame();
      canvas.removeEventListener('pointerdown', pd);
      canvas.removeEventListener('pointerup', pu);
      gizmo.detach();
      gizmo.dispose();
      orbit.dispose();
      engine.dispose();
      eng.current = null;
      onEngine?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectKey, assetBase]);

  function showActive() {
    const c = eng.current;
    if (!c?.ready) return;
    const idx = editor.get().manifest.targets.findIndex((t) => t.id === editor.get().activeTarget);
    c.tracker.show(Math.max(0, idx));
    c.engine.anchors.forEach((a, i) => i !== Math.max(0, idx) && a.hide());
  }

  function attachGizmo() {
    const c = eng.current;
    if (!c?.ready) return;
    const sel = editor.get().selection;
    const h = sel.kind === 'content' ? c.engine.getContent(sel.id) : undefined;
    if (h && h.anchor.visible) c.gizmo.attach(h.node);
    else c.gizmo.detach();
  }

  function commitGizmo() {
    const c = eng.current;
    const obj = c?.gizmo.object;
    if (!c || !obj) return;
    const id = obj.userData.tetherId as string;
    const r = (n: number) => Math.round(n * 10000) / 10000;
    const s = obj.scale;
    const uniform = Math.abs(s.x - s.y) < 1e-4 && Math.abs(s.y - s.z) < 1e-4;
    editor.updateContent(id, (item) => {
      item.transform = {
        position: [r(obj.position.x), r(obj.position.y), r(obj.position.z)],
        rotation: [
          r(MathUtils.radToDeg(obj.rotation.x)),
          r(MathUtils.radToDeg(obj.rotation.y)),
          r(MathUtils.radToDeg(obj.rotation.z)),
        ],
        scale: uniform ? r(s.x) : [r(s.x), r(s.y), r(s.z)],
      };
    });
  }

  /** serialise engine.update calls; coalesce bursts to the latest manifest */
  function flush() {
    const c = eng.current;
    if (!c?.ready || c.busy || !c.queue) return;
    const m = c.queue;
    c.queue = null;
    c.busy = true;
    const before = new Set(c.engine.contents.keys());
    c.engine
      .update(m)
      .catch((e) => console.warn('[studio] update failed', e))
      .finally(() => {
        c.busy = false;
        // clear errors for rebuilt items
        setErrors((x) => {
          const n = { ...x };
          for (const k of Object.keys(n)) if (!before.has(k) || c.engine.getContent(k)?.instance) delete n[k];
          return n;
        });
        showActive();
        attachGizmo();
        flush();
      });
  }

  useEffect(() => {
    const c = eng.current;
    if (!c) return;
    c.queue = state.manifest;
    flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.manifest]);

  useEffect(() => {
    showActive();
    attachGizmo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, selectedId]);

  useEffect(() => {
    eng.current?.gizmo.setMode(mode);
  }, [mode]);

  const frame = () => {
    const c = eng.current;
    if (!c) return;
    c.engine.camera.position.set(0.35, -0.55, 1.75);
    c.orbit.target.set(0, 0, 0);
    c.orbit.update();
  };

  const errList = Object.entries(errors);
  return (
    <div
      className={`viewport ${drag ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onDropFiles(files);
      }}
    >
      <div ref={host} className="viewport-host" />
      <div className="viewport-hud">
        <button className="ghost small" onClick={frame} title="Frame target (F)">
          frame
        </button>
        <span className="mono dim">drag orbit · wheel zoom · W/E/R gizmo · drop files to add</span>
      </div>
      {!state.manifest.targets.length && (
        <div className="viewport-empty">
          <div className="mono">NO TARGETS</div>
          <p>Drop a poster, flyer or artwork image here to make it an image target.</p>
        </div>
      )}
      {errList.length > 0 && (
        <div className="viewport-errors">
          {errList.map(([id, msg]) => (
            <div key={id}>
              <b>{id}</b> {msg}
            </div>
          ))}
        </div>
      )}
      {drag && <div className="viewport-drop mono">DROP TO ADD</div>}
    </div>
  );
}
