import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  AmbientLight,
  AudioListener,
  Timer,
  DirectionalLight,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  BoxGeometry,
  type Texture,
  DoubleSide,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Emitter } from './events';
import {
  parseManifest,
  type Behavior,
  type Content,
  type Manifest,
  type ManifestInput,
  type Target,
} from '../manifest/schema';
import { Anchor } from '../anchors/Anchor';
import { applyFade } from '../anchors/fade';
import { createTracker } from '../tracking';
import type { Tracker, TrackerStatus, TrackerTargetInfo } from '../tracking/types';
import { createLoaders, type Loaders } from '../content/loaders';
import { builtinFactories, customFactories, type CustomFactory } from '../content/factories';
import type { ContentContext, ContentInstance } from '../content/types';
import { behaviorFactories, type BehaviorFactory, type BehaviorHost, type BehaviorInstance } from '../behaviors';
import { Gestures } from '../placement/gestures';

export interface EngineEvents {
  status: { status: TrackerStatus; detail?: string };
  progress: { fraction: number; label?: string };
  ready: { manifest: Manifest };
  started: Record<string, never>;
  'target:found': { target: Target; index: number };
  'target:lost': { target: Target; index: number };
  'target:shown': { target: Target; index: number };
  'target:hidden': { target: Target; index: number };
  'content:tap': { id: string; target: Target };
  'content:error': { id: string; error: Error };
  /** fired by tap behaviors with action "emit" */
  emit: { name: string; contentId: string };
  frame: { dt: number; time: number };
  error: { error: Error };
}

export interface EngineOptions {
  /** manifest object, or url to manifest.json */
  manifest: ManifestInput | Manifest | string;
  /** base url for relative asset paths; defaults to the manifest url (or page) */
  baseUrl?: string;
  /** override tracking provider: a kind ('mock', 'mindar', …) or a Tracker instance */
  tracker?: string | Tracker;
  /** override folder with three's draco/ and basis/ decoders (normally bundled automatically) */
  decoderPath?: string;
  /** draw target outlines + images on anchors */
  showTargets?: boolean;
  /** studio mode: media muted + autoplaying, particles always emit, failed loads shown as placeholders */
  preview?: boolean;
  pixelRatio?: number;
  /** enable touch gestures + tap raycasting (default true) */
  interactive?: boolean;
}

export interface ContentHandle {
  id: string;
  item: Content;
  target: Target;
  anchor: Anchor;
  /** authored transform */
  node: Group;
  /** behaviors write here */
  motion: Group;
  instance: ContentInstance | null;
  behaviors: { def: Behavior; inst: BehaviorInstance }[];
  /** resolves when the instance is built */
  ready: Promise<void>;
}

const D2R = Math.PI / 180;

export class Engine extends Emitter<EngineEvents> {
  readonly container: HTMLElement;
  readonly background: HTMLDivElement;
  readonly overlay: HTMLDivElement;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.01, 1000);
  manifest!: Manifest;
  tracker!: Tracker;
  anchors: Anchor[] = [];
  status: TrackerStatus = 'idle';
  readonly contents = new Map<string, ContentHandle>();

  private opts: EngineOptions;
  private base = '';
  private loaders!: Loaders;
  private timer = new Timer();
  private raf = 0;
  private running = false;
  private listener: AudioListener | null = null;
  private lights = { ambient: new AmbientLight(0xffffff, 0.6), sun: new DirectionalLight(0xffffff, 1.6) };
  private ro: ResizeObserver | null = null;
  private gestures: Gestures | null = null;
  private ghosts = new Map<string, Object3D>();
  private time = 0;
  private disposed = false;

  constructor(container: HTMLElement, opts: EngineOptions) {
    super();
    this.container = container;
    this.opts = opts;
    container.classList.add('tether-root');
    this.background = document.createElement('div');
    this.background.className = 'tether-background';
    this.overlay = document.createElement('div');
    this.overlay.className = 'tether-overlay';
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setPixelRatio(opts.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.domElement.className = 'tether-canvas';
    container.append(this.background, this.renderer.domElement, this.overlay);
    this.scene.add(this.camera, this.lights.ambient, this.lights.sun, this.lights.sun.target);
    this.loaders = createLoaders(this.renderer, opts.decoderPath);
  }

  // ------------------------------------------------------------------ static registries

  /** register a `custom` content kind: { type: 'custom', kind, props } */
  static registerContent(kind: string, factory: CustomFactory) {
    customFactories.set(kind, factory);
  }
  /** register a `custom` behavior kind: { type: 'custom', kind, params } */
  static registerBehavior(kind: string, factory: BehaviorFactory<Extract<Behavior, { type: 'custom' }>>) {
    behaviorFactories.set('custom:' + kind, factory);
  }

  // ------------------------------------------------------------------ lifecycle

  resolveUrl = (p: string): string => {
    if (!p) return p;
    try {
      return new URL(p, this.base || location.href).href;
    } catch {
      return p;
    }
  };

  /** fetch + validate manifest, init tracker, load all content */
  async load(): Promise<this> {
    try {
      let raw: unknown = this.opts.manifest;
      if (typeof raw === 'string') {
        const url = new URL(raw, location.href).href;
        this.base = this.opts.baseUrl ?? url;
        this.setProgress(0.02, 'manifest');
        const r = await fetch(url, { cache: 'no-cache' });
        if (!r.ok) throw new Error(`Manifest not found (${r.status}) at ${url}`);
        raw = await r.json();
      } else {
        this.base = this.opts.baseUrl ?? location.href;
      }
      this.manifest = parseManifest(raw);
      this.applySceneSettings();
      const t = this.opts.tracker;
      this.tracker = typeof t === 'object' ? t : createTracker(this.manifest, t ?? this.manifest.tracking.provider);
      this.buildAnchors();
      this.observeResize();
      if (this.opts.interactive !== false) {
        this.gestures = new Gestures(this.container, this.camera, () => this.activeAnchor(), (x, y) => this.tap(x, y));
      }
      this.setProgress(0.08, 'tracker');
      await this.tracker.init(this.trackerContext());
      await this.loadAllContent();
      this.setProgress(1, 'ready');
      this.emit('ready', { manifest: this.manifest });
      // render a first frame so the scene is visible behind the start screen
      this.renderOnce();
      return this;
    } catch (e) {
      this.fail(e);
      throw e;
    }
  }

  /** start camera + tracking. Call from a click/tap handler. */
  async start(): Promise<void> {
    // must run synchronously inside the user gesture (iOS media unlock)
    for (const h of this.contents.values()) h.instance?.unlock?.();
    this.listener?.context.resume().catch(() => {});
    try {
      await this.tracker.start();
      this.running = true;
      this.timer.reset();
      const tookOver = this.tracker.takeoverLoop?.((t) => this.frame(t)) ?? false;
      if (!tookOver) this.loop();
      this.emit('started', {});
    } catch (e) {
      this.fail(e);
      throw e;
    }
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.tracker?.stop();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.tracker?.dispose();
    this.gestures?.dispose();
    this.ro?.disconnect();
    for (const h of this.contents.values()) this.disposeHandle(h);
    this.contents.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.background.remove();
    this.overlay.remove();
    this.clear();
  }

  // ------------------------------------------------------------------ frame loop

  private loop = (t?: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    this.frame(t);
  };

  /** advance + render one frame (exposed for custom loops / tests) */
  frame(t?: number) {
    this.timer.update(t);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    this.time += dt;
    this.tracker.update?.(dt, this.time);
    for (const a of this.anchors) a.update(dt);
    for (const h of this.contents.values()) {
      if (!h.anchor.visible && !this.opts.preview) continue;
      const m = h.motion;
      m.position.set(0, 0, 0);
      m.quaternion.identity();
      m.scale.set(1, 1, 1);
      for (const b of h.behaviors) {
        if (!b.def.enabled) continue;
        b.inst.update?.(dt, this.time);
        b.inst.apply?.(m);
      }
    }
    // particles and mixers run even while hidden so world-space trails can finish
    for (const h of this.contents.values()) h.instance?.update?.(dt, this.time);
    for (const a of this.anchors) applyFade(a.group);
    this.renderer.render(this.scene, this.camera);
    this.emit('frame', { dt, time: this.time });
  }

  renderOnce() {
    this.scene.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  }

  /** run the frame loop without starting a tracker (studio preview) */
  startPreviewLoop() {
    if (this.running) return;
    this.running = true;
    this.timer.reset();
    this.loop();
  }

  // ------------------------------------------------------------------ scene

  private applySceneSettings() {
    const s = this.manifest.scene;
    const r = this.renderer;
    r.toneMapping =
      s.toneMapping === 'aces'
        ? ACESFilmicToneMapping
        : s.toneMapping === 'agx'
          ? AgXToneMapping
          : s.toneMapping === 'neutral'
            ? NeutralToneMapping
            : NoToneMapping;
    r.toneMappingExposure = s.exposure;
    this.lights.ambient.intensity = s.ambient;
    this.lights.sun.intensity = s.directional;
    this.lights.sun.position.set(...s.lightDirection).normalize().multiplyScalar(1000);
    if (s.environment === 'studio' && !this.scene.environment) {
      const pm = new PMREMGenerator(r);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    } else if (s.environment === 'none') {
      this.scene.environment = null;
    }
  }

  private targetInfos(): TrackerTargetInfo[] {
    return this.manifest.targets.map((t, index) => ({
      index,
      id: t.id,
      name: t.name || t.id,
      providerName: t.providerName || t.id,
      aspect: t.aspect,
      image: t.image ? this.resolveUrl(t.image) : undefined,
    }));
  }

  private trackerCtx: ReturnType<Engine['makeTrackerContext']> | null = null;

  private trackerContext() {
    return (this.trackerCtx ??= this.makeTrackerContext());
  }

  private makeTrackerContext() {
    return {
      container: this.container,
      background: this.background,
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      manifest: this.manifest,
      targets: this.targetInfos(),
      resolveUrl: this.resolveUrl,
      pose: (i: number, m: import('three').Matrix4 | null) => this.anchors[i]?.setPose(m),
      status: (s: TrackerStatus, detail?: string) => this.setStatus(s, detail),
      progress: (f: number, label?: string) => this.setProgress(f, label),
      debug: !!this.opts.showTargets,
    };
  }

  private buildAnchors() {
    this.anchors = this.manifest.targets.map(
      (t, i) =>
        new Anchor(t, i, {
          found: (a) => {
            this.emit('target:found', { target: a.target, index: a.index });
            this.refreshTrackingStatus();
          },
          lost: (a) => {
            this.emit('target:lost', { target: a.target, index: a.index });
            this.refreshTrackingStatus();
          },
          shown: (a) => {
            this.forAnchorContent(a, (h) => {
              h.instance?.show?.();
              h.behaviors.forEach((b) => b.inst.show?.());
            });
            this.emit('target:shown', { target: a.target, index: a.index });
          },
          hidden: (a) => {
            this.forAnchorContent(a, (h) => {
              h.instance?.hide?.();
              h.behaviors.forEach((b) => b.inst.hide?.());
            });
            a.resetGestures();
            this.emit('target:hidden', { target: a.target, index: a.index });
          },
        }),
    );
    for (const a of this.anchors) {
      this.scene.add(a.group);
      if (this.opts.showTargets) this.addGhost(a);
    }
  }

  private refreshTrackingStatus() {
    if (this.status !== 'scanning' && this.status !== 'tracking') return;
    this.setStatus(this.anchors.some((a) => a.tracked) ? 'tracking' : 'scanning');
  }

  /** the anchor gestures act on */
  activeAnchor(): Anchor | null {
    return this.anchors.find((a) => a.tracked) ?? this.anchors.find((a) => a.visible) ?? null;
  }

  private addGhost(a: Anchor) {
    const t = a.target;
    const g = new Group();
    g.name = 'target-ghost';
    g.userData.ghost = true;
    const h = t.aspect;
    const outline = new LineSegments(
      new EdgesGeometry(new PlaneGeometry(1, h)),
      new LineBasicMaterial({ color: this.manifest.ui.accent, transparent: true, opacity: 0.9 }),
    );
    g.add(outline);
    if (t.image) {
      this.loaders.texture
        .loadAsync(this.resolveUrl(t.image))
        .then((tex: Texture) => {
          tex.colorSpace = SRGBColorSpace;
          const mesh = new Mesh(
            new PlaneGeometry(1, h),
            new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, side: DoubleSide, depthWrite: true }),
          );
          mesh.position.z = -0.001;
          mesh.renderOrder = -1;
          g.add(mesh);
        })
        .catch(() => {});
    }
    this.ghosts.get(t.id)?.removeFromParent();
    this.ghosts.set(t.id, g);
    a.group.add(g);
  }

  // ------------------------------------------------------------------ content

  private contentContext(anchor: Anchor): ContentContext {
    return {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      loaders: this.loaders,
      resolveUrl: this.resolveUrl,
      listener: () => {
        if (!this.listener) {
          this.listener = new AudioListener();
          this.camera.add(this.listener);
        }
        return this.listener;
      },
      preview: !!this.opts.preview,
      tracked: () => anchor.tracked,
    };
  }

  private async loadAllContent() {
    const all: ContentHandle[] = [];
    this.anchors.forEach((a) => {
      for (const item of a.target.content) all.push(this.createHandle(a, item));
    });
    for (const h of all) this.attachHandle(h);
    let done = 0;
    const total = Math.max(1, all.length);
    await Promise.all(
      all.map((h) =>
        h.ready.finally(() => {
          done++;
          this.setProgress(0.1 + 0.85 * (done / total), h.item.name || h.item.type);
        }),
      ),
    );
  }

  private createHandle(anchor: Anchor, item: Content): ContentHandle {
    const node = new Group();
    const motion = new Group();
    node.name = `content:${item.id}`;
    node.userData.tetherId = item.id;
    node.add(motion);
    const h: ContentHandle = {
      id: item.id,
      item,
      target: anchor.target,
      anchor,
      node,
      motion,
      instance: null,
      behaviors: [],
      ready: Promise.resolve(),
    };
    this.applyTransform(h);
    this.contents.set(item.id, h);
    h.ready = this.buildInstance(h);
    return h;
  }

  private attachHandle(h: ContentHandle) {
    const parent = h.item.parent ? this.contents.get(h.item.parent) : undefined;
    (parent && parent.target.id === h.target.id ? parent.motion : h.anchor.content).add(h.node);
  }

  private async buildInstance(h: ContentHandle) {
    const item = h.item;
    try {
      const factory = builtinFactories[item.type] as (i: Content, c: ContentContext) => Promise<ContentInstance>;
      const inst = await factory(item, this.contentContext(h.anchor));
      if (this.contents.get(h.id) !== h) {
        inst.dispose(); // replaced while loading
        return;
      }
      h.instance = inst;
      inst.object.renderOrder = item.order;
      h.motion.add(inst.object);
      h.behaviors = this.buildBehaviors(h);
      if (h.anchor.visible) {
        inst.show?.();
        h.behaviors.forEach((b) => b.inst.show?.());
      }
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      console.warn(`[tether] content "${item.id}" failed:`, error.message);
      this.emit('content:error', { id: item.id, error });
      if (this.opts.preview) {
        const ph = new Mesh(
          new BoxGeometry(0.15, 0.15, 0.15),
          new MeshBasicMaterial({ color: 0xff2bd6, wireframe: true }),
        );
        ph.position.z = 0.075;
        ph.userData.placeholder = true;
        h.motion.add(ph);
        h.instance = { object: ph, dispose: () => ph.geometry.dispose() };
      }
    }
  }

  private buildBehaviors(h: ContentHandle) {
    const host: BehaviorHost = {
      id: h.id,
      node: h.node,
      motion: h.motion,
      instance: h.instance!,
      camera: this.camera,
      services: {
        getContent: (id) => this.contents.get(id)?.instance ?? undefined,
        setVisible: (id, v) => this.setVisible(id, v),
        emit: (name, contentId) => this.emit('emit', { name, contentId }),
        openLink: (url) => window.open(url, '_blank', 'noopener'),
      },
    };
    return h.item.behaviors.flatMap((def) => {
      const key = def.type === 'custom' ? 'custom:' + def.kind : def.type;
      const f = behaviorFactories.get(key);
      if (!f) {
        console.warn(`[tether] unknown behavior "${key}" on ${h.id}`);
        return [];
      }
      return [{ def, inst: f(def, host) }];
    });
  }

  private applyTransform(h: ContentHandle) {
    const t = h.item.transform;
    h.node.position.set(...t.position);
    h.node.rotation.set(t.rotation[0] * D2R, t.rotation[1] * D2R, t.rotation[2] * D2R, 'XYZ');
    if (typeof t.scale === 'number') h.node.scale.setScalar(t.scale);
    else h.node.scale.set(...t.scale);
    h.node.visible = h.item.visible;
  }

  private disposeHandle(h: ContentHandle) {
    h.instance?.dispose();
    h.instance = null;
    h.node.removeFromParent();
  }

  private forAnchorContent(a: Anchor, fn: (h: ContentHandle) => void) {
    for (const h of this.contents.values()) if (h.anchor === a) fn(h);
  }

  getContent(id: string) {
    return this.contents.get(id);
  }

  getAnchor(targetId: string) {
    return this.anchors.find((a) => a.target.id === targetId);
  }

  setVisible(id: string, v: boolean | 'toggle') {
    const h = this.contents.get(id);
    if (!h) return;
    h.node.visible = v === 'toggle' ? !h.node.visible : v;
  }

  /**
   * Apply an edited manifest without a reload (studio live preview). Transform/visibility/behavior
   * edits apply in place; content edits patch when the factory supports it, otherwise rebuild.
   * Target list changes (add/remove/reorder) rebuild anchors.
   */
  async update(next: ManifestInput | Manifest) {
    const m = parseManifest(next);
    const prev = this.manifest;
    this.manifest = m;
    this.applySceneSettings();
    const targetsChanged =
      prev.targets.length !== m.targets.length ||
      prev.targets.some(
        (t, i) => t.id !== m.targets[i].id || t.aspect !== m.targets[i].aspect || t.image !== m.targets[i].image,
      );
    if (targetsChanged) {
      for (const h of this.contents.values()) this.disposeHandle(h);
      this.contents.clear();
      for (const a of this.anchors) a.group.removeFromParent();
      this.ghosts.clear();
      this.buildAnchors();
      // trackers read targets from their context; keep it current (studio adds/removes targets live)
      if (this.trackerCtx) {
        this.trackerCtx.targets = this.targetInfos();
        this.trackerCtx.manifest = this.manifest;
      }
      await this.loadAllContent();
      return;
    }
    if (this.trackerCtx) this.trackerCtx.manifest = m;
    const pending: Promise<void>[] = [];
    const seen = new Set<string>();
    m.targets.forEach((t, ti) => {
      const a = this.anchors[ti];
      // anchors keep their identity; refresh their target settings
      Object.assign(a.target, t);
      for (const item of t.content) {
        seen.add(item.id);
        const h = this.contents.get(item.id);
        if (!h || h.anchor !== a) {
          if (h) this.disposeHandle(h);
          const nh = this.createHandle(a, item);
          this.attachHandle(nh);
          pending.push(nh.ready);
          continue;
        }
        const before = h.item;
        const { transform: _t1, visible: _v1, behaviors: _b1, name: _n1, order: _o1, ...restA } = before;
        const { transform: _t2, visible: _v2, behaviors: _b2, name: _n2, order: _o2, ...restB } = item;
        const contentSame = JSON.stringify(restA) === JSON.stringify(restB);
        h.item = item;
        if (!contentSame && !(h.instance?.patch?.(item) ?? false)) {
          // rebuild instance in place
          h.instance?.dispose();
          h.instance = null;
          h.motion.clear();
          h.ready = this.buildInstance(h);
          pending.push(h.ready);
        } else if (JSON.stringify(before.behaviors) !== JSON.stringify(item.behaviors) && h.instance) {
          h.behaviors = this.buildBehaviors(h);
          if (this.opts.preview) h.behaviors.forEach((b) => b.inst.show?.());
        }
        if (h.instance) h.instance.object.renderOrder = item.order;
        if (before.parent !== item.parent) {
          h.node.removeFromParent();
          this.attachHandle(h);
        }
        this.applyTransform(h);
      }
    });
    for (const [id, h] of [...this.contents]) {
      if (!seen.has(id)) {
        this.disposeHandle(h);
        this.contents.delete(id);
      }
    }
    await Promise.all(pending);
  }

  // ------------------------------------------------------------------ input

  private raycaster = new Raycaster();

  /** screen-space tap → content tap behaviors */
  tap(clientX: number, clientY: number) {
    if (this.tracker?.onTap?.(clientX, clientY)) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const roots = this.anchors.filter((a) => a.visible).map((a) => a.content);
    const hits = this.raycaster.intersectObjects(roots, true);
    // nearest hit wins, but content with tap behaviors beats inert content in front of it
    let first: ContentHandle | undefined;
    for (const hit of hits) {
      let o: Object3D | null = hit.object;
      if (o.userData.ghost || o.parent?.userData.ghost) continue;
      while (o && !o.userData.tetherId) o = o.parent;
      if (!o || !isVisibleInTree(o)) continue;
      const h = this.contents.get(o.userData.tetherId);
      if (!h) continue;
      first ??= h;
      if (h.behaviors.some((b) => b.def.type === 'tap' && b.def.enabled)) {
        first = h;
        break;
      }
    }
    if (!first) return undefined;
    first.behaviors.forEach((b) => b.def.enabled && b.inst.tap?.());
    this.emit('content:tap', { id: first.id, target: first.target });
    return first.id;
  }

  // ------------------------------------------------------------------ misc

  private observeResize() {
    const fit = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.renderer.setSize(w, h, false);
      if (this.tracker?.resize) this.tracker.resize(w, h);
      else {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
      if (!this.running) this.renderOnce();
    };
    this.ro = new ResizeObserver(fit);
    this.ro.observe(this.container);
    fit();
  }

  private setStatus(s: TrackerStatus, detail?: string) {
    this.status = s;
    this.emit('status', { status: s, detail });
  }

  private setProgress(fraction: number, label?: string) {
    this.emit('progress', { fraction, label });
  }

  private fail(e: unknown) {
    const error = e instanceof Error ? e : new Error(String(e));
    this.setStatus('error', error.message);
    this.emit('error', { error });
  }

  /** world-space position of a content item (for UI overlays) */
  screenPosition(id: string): { x: number; y: number; visible: boolean } | null {
    const h = this.contents.get(id);
    if (!h) return null;
    const v = new Vector3().setFromMatrixPosition(h.node.matrixWorld).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, visible: h.anchor.visible && v.z < 1 };
  }
}

function isVisibleInTree(o: Object3D | null): boolean {
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}

/** one-liner: create, load and (optionally) wire a start button */
export async function createExperience(container: HTMLElement, opts: EngineOptions): Promise<Engine> {
  const e = new Engine(container, opts);
  await e.load();
  return e;
}
