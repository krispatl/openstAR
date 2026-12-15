import {
  AdditiveBlending,
  Audio,
  AnimationMixer,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  IcosahedronGeometry,
  LinearFilter,
  LoopOnce,
  LoopPingPong,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  PlaneGeometry,
  PositionalAudio,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  VideoTexture,
  type AnimationAction,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Content } from '../manifest/schema';
import { ParticleSystem } from '../particles/ParticleSystem';
import type { ContentContext, ContentFactory, ContentInstance } from './types';
import { createVideoMaterial } from './video-material';

type Of<T extends Content['type']> = Extract<Content, { type: T }>;

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose?.();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if ((v as { isTexture?: boolean })?.isTexture) (v as { dispose(): void }).dispose();
      mat.dispose();
    }
  });
}

// ------------------------------------------------------------------ model

const model: ContentFactory<Of<'model'>> = async (item, ctx) => {
  const gltf = await ctx.loaders.gltf.loadAsync(ctx.resolveUrl(item.src));
  const root = gltf.scene;
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) {
      m.castShadow = item.castShadow;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) if ('envMapIntensity' in mat) (mat as MeshStandardMaterial).envMapIntensity = item.envIntensity;
    }
  });
  let mixer: AnimationMixer | null = null;
  const actions = new Map<string, AnimationAction>();
  if (gltf.animations.length) {
    mixer = new AnimationMixer(root);
    for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
  }
  const a = item.animation;
  const loopMode = a.loop === 'once' ? LoopOnce : a.loop === 'pingpong' ? LoopPingPong : LoopRepeat;
  const play = (name?: string) => {
    if (!mixer) return;
    const which = name || a.clip;
    const list = which === '*' ? [...actions.values()] : [actions.get(which) ?? [...actions.values()][0]].filter(Boolean);
    for (const act of list as AnimationAction[]) {
      act.reset();
      act.setLoop(loopMode, Infinity);
      act.clampWhenFinished = a.loop === 'once';
      act.timeScale = a.speed;
      act.play();
    }
  };
  if (a.autoplay && ctx.preview) play();
  return {
    object: root,
    update: (dt) => mixer?.update(dt),
    show: () => a.autoplay && play(),
    hide: () => mixer?.stopAllAction(),
    play,
    pause: () => mixer?.stopAllAction(),
    dispose: () => {
      mixer?.stopAllAction();
      disposeTree(root);
    },
  };
};

// ------------------------------------------------------------------ image

const image: ContentFactory<Of<'image'>> = async (item, ctx) => {
  const tex = await ctx.loaders.texture.loadAsync(ctx.resolveUrl(item.src));
  tex.colorSpace = SRGBColorSpace;
  const img = tex.image as { width: number; height: number };
  const aspect = img.height / img.width;
  const mat = new MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: item.opacity,
    side: item.doubleSided ? DoubleSide : FrontSide,
    blending: item.blending === 'additive' ? AdditiveBlending : NormalBlending,
    depthWrite: item.blending !== 'additive',
    alphaTest: item.blending === 'additive' ? 0 : 0.01,
  });
  const mesh = new Mesh(new PlaneGeometry(item.width, item.width * aspect), mat);
  return {
    object: mesh,
    patch: (next) => {
      if (next.type !== 'image' || next.src !== item.src || next.width !== item.width || next.blending !== item.blending) return false;
      mat.opacity = next.opacity;
      mat.userData.baseOpacity = undefined;
      mat.userData.lastFade = undefined;
      mat.side = next.doubleSided ? DoubleSide : FrontSide;
      mat.needsUpdate = true;
      return true;
    },
    dispose: () => disposeTree(mesh),
  };
};

// ------------------------------------------------------------------ video

const video: ContentFactory<Of<'video'>> = async (item, ctx) => {
  const el = document.createElement('video');
  el.crossOrigin = 'anonymous';
  el.src = ctx.resolveUrl(item.src);
  el.loop = item.loop;
  el.muted = item.muted;
  el.playsInline = true;
  el.setAttribute('playsinline', '');
  el.setAttribute('webkit-playsinline', '');
  el.preload = 'auto';
  await new Promise<void>((res, rej) => {
    el.addEventListener('loadedmetadata', () => res(), { once: true });
    el.addEventListener('error', () => rej(new Error(`Video failed to load: ${item.src}`)), { once: true });
    el.load();
  });
  const tex = new VideoTexture(el);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  const mat = createVideoMaterial(tex, {
    mode: item.alpha,
    key: item.chromaKey,
    threshold: item.chromaThreshold,
    smoothness: item.chromaSmoothness,
    opacity: item.opacity,
  });
  const h = item.alpha === 'stacked' ? el.videoHeight / 2 : el.videoHeight;
  const aspect = h / el.videoWidth || 9 / 16;
  const mesh = new Mesh(new PlaneGeometry(item.width, item.width * aspect), mat);
  let wantPlaying = false;
  const play = () => {
    wantPlaying = true;
    el.play().catch(() => {
      // autoplay with sound blocked: fall back to muted so the visual still runs
      if (!el.muted) {
        el.muted = true;
        el.play().catch(() => {});
      }
    });
  };
  const pause = () => {
    wantPlaying = false;
    el.pause();
  };
  if (ctx.preview) {
    el.muted = true;
    play();
  }
  return {
    object: mesh,
    patch: (next) => {
      if (next.type !== 'video' || next.src !== item.src || next.alpha !== item.alpha || next.width !== item.width) return false;
      const u = mat.uniforms;
      u.keyColor.value.set(next.chromaKey);
      u.threshold.value = next.chromaThreshold;
      u.smoothness.value = next.chromaSmoothness;
      u.opacity.value = next.opacity;
      mat.userData.baseOpacity = next.opacity;
      mat.userData.lastFade = undefined;
      el.loop = next.loop;
      if (!ctx.preview) el.muted = next.muted;
      Object.assign(item, next);
      return true;
    },
    show: () => item.playOnFound && play(),
    hide: () => item.playOnFound && pause(),
    play,
    pause,
    toggle: () => (wantPlaying ? pause() : play()),
    unlock: () => {
      // inside a user gesture: a play/pause primes iOS for unmuted playback later
      const p = el.play();
      p?.then(() => !wantPlaying && el.pause()).catch(() => {});
    },
    dispose: () => {
      el.pause();
      el.removeAttribute('src');
      el.load();
      disposeTree(mesh);
    },
  };
};

// ------------------------------------------------------------------ audio

const audio: ContentFactory<Of<'audio'>> = async (item, ctx) => {
  const listener = ctx.listener();
  const buffer = await ctx.loaders.audio.loadAsync(ctx.resolveUrl(item.src));
  const sound = item.positional ? new PositionalAudio(listener) : new Audio(listener);
  sound.setBuffer(buffer);
  sound.setLoop(item.loop);
  sound.setVolume(item.volume);
  if (item.positional) (sound as PositionalAudio).setRefDistance(item.refDistance);
  const play = () => {
    if (listener.context.state === 'suspended') listener.context.resume();
    if (!sound.isPlaying) sound.play();
  };
  const pause = () => sound.isPlaying && sound.pause();
  return {
    object: sound,
    show: () => item.playOnFound && !ctx.preview && play(),
    hide: () => item.playOnFound && pause(),
    play,
    pause,
    toggle: () => (sound.isPlaying ? pause() : play()),
    unlock: () => {
      listener.context.resume();
    },
    dispose: () => {
      if (sound.isPlaying) sound.stop();
      sound.disconnect();
    },
  };
};

// ------------------------------------------------------------------ text

const PX_PER_UNIT = 1024;

function wrap(ctx2d: CanvasRenderingContext2D, text: string, maxPx: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/);
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx2d.measureText(test).width > maxPx && line) {
        out.push(line);
        line = w;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

export function renderTextCanvas(item: Of<'text'>): { canvas: HTMLCanvasElement; width: number; height: number } {
  const fontPx = Math.max(8, Math.round(item.size * PX_PER_UNIT));
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = `500 ${fontPx}px ${item.font}`;
  g.font = font;
  const lines = wrap(g, item.text, item.maxWidth * PX_PER_UNIT);
  const lineH = fontPx * 1.25;
  const pad = Math.round(fontPx * 0.35 + item.glow * fontPx);
  const w = Math.ceil(Math.max(1, ...lines.map((l) => g.measureText(l).width)) + pad * 2);
  const h = Math.ceil(lines.length * lineH + pad * 2);
  c.width = w;
  c.height = h;
  g.font = font;
  g.textBaseline = 'middle';
  g.textAlign = item.align;
  if (item.background !== 'transparent') {
    g.fillStyle = item.background;
    g.fillRect(0, 0, w, h);
  }
  g.fillStyle = item.color;
  if (item.glow > 0) {
    g.shadowColor = item.color;
    g.shadowBlur = item.glow * fontPx;
  }
  const x = item.align === 'left' ? pad : item.align === 'right' ? w - pad : w / 2;
  lines.forEach((l, i) => g.fillText(l, x, pad + lineH * (i + 0.5)));
  return { canvas: c, width: w / PX_PER_UNIT, height: h / PX_PER_UNIT };
}

const text: ContentFactory<Of<'text'>> = async (item) => {
  try {
    await document.fonts?.load(`500 ${Math.round(item.size * PX_PER_UNIT)}px ${item.font}`);
  } catch {
    /* fall back to whatever is available */
  }
  const { canvas, width, height } = renderTextCanvas(item);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(width, height), mat);
  return { object: mesh, dispose: () => disposeTree(mesh) };
};

// ------------------------------------------------------------------ primitive

function primitiveGeometry(shape: Of<'primitive'>['shape']): BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new SphereGeometry(0.1, 48, 32);
    case 'plane':
      return new PlaneGeometry(0.2, 0.2);
    case 'torus':
      return new TorusGeometry(0.1, 0.012, 24, 128);
    case 'cylinder':
      return new CylinderGeometry(0.08, 0.08, 0.2, 48).rotateX(Math.PI / 2);
    case 'cone':
      return new ConeGeometry(0.08, 0.2, 48).rotateX(Math.PI / 2);
    case 'ring':
      return new RingGeometry(0.06, 0.1, 64);
    case 'icosahedron':
      return new IcosahedronGeometry(0.1, 0);
    default:
      return new BoxGeometry(0.2, 0.2, 0.2);
  }
}

const primitive: ContentFactory<Of<'primitive'>> = async (item) => {
  const mat = new MeshStandardMaterial({
    color: item.color,
    emissive: item.emissive,
    metalness: item.metalness,
    roughness: item.roughness,
    wireframe: item.wireframe,
    transparent: item.opacity < 1,
    opacity: item.opacity,
    side: item.shape === 'plane' || item.shape === 'ring' ? DoubleSide : FrontSide,
  });
  const mesh = new Mesh(primitiveGeometry(item.shape), mat);
  // primitives sit on the image (base at z = 0) rather than half inside it
  if (['box', 'sphere', 'torus', 'cylinder', 'cone', 'icosahedron'].includes(item.shape)) {
    mesh.position.z = item.shape === 'torus' ? 0.012 : 0.1;
  }
  const g = new Group();
  g.add(mesh);
  return {
    object: g,
    patch: (next) => {
      if (next.type !== 'primitive' || next.shape !== item.shape) return false;
      mat.color.set(next.color);
      mat.emissive.set(next.emissive);
      mat.metalness = next.metalness;
      mat.roughness = next.roughness;
      mat.wireframe = next.wireframe;
      mat.opacity = next.opacity;
      mat.transparent = next.opacity < 1;
      mat.userData.baseOpacity = undefined;
      mat.userData.lastFade = undefined;
      return true;
    },
    dispose: () => disposeTree(g),
  };
};

// ------------------------------------------------------------------ particles

const particles: ContentFactory<Of<'particles'>> = async (item, ctx) => {
  let texture = null;
  if (item.particles.texture) {
    texture = await ctx.loaders.texture.loadAsync(ctx.resolveUrl(item.particles.texture));
    texture.colorSpace = SRGBColorSpace;
  }
  const sys = new ParticleSystem(item.particles, { scene: ctx.scene, texture });
  return {
    object: sys.emitter,
    update: (dt) => {
      sys.emitting = ctx.preview || !sys.config.emitWhenTracked || ctx.tracked();
      sys.update(dt);
    },
    burst: (n) => sys.burst(n),
    patch: (next) => {
      if (next.type !== 'particles' || next.particles.texture !== item.particles.texture) return false;
      sys.applyConfig(next.particles);
      return true;
    },
    dispose: () => {
      sys.dispose();
      texture?.dispose();
    },
  };
};

// ------------------------------------------------------------------ group / custom

const group: ContentFactory<Of<'group'>> = async () => {
  const g = new Group();
  return { object: g, dispose: () => {} };
};

export type CustomFactory = (props: Record<string, unknown>, ctx: ContentContext, item: Of<'custom'>) => Promise<ContentInstance>;
export const customFactories = new Map<string, CustomFactory>();

const custom: ContentFactory<Of<'custom'>> = async (item, ctx) => {
  const f = customFactories.get(item.kind);
  if (!f) throw new Error(`No custom content registered for kind "${item.kind}" (engine.registerContent).`);
  return f(item.props, ctx, item);
};

export const builtinFactories: { [K in Content['type']]: ContentFactory<Of<K>> } = {
  model,
  image,
  video,
  audio,
  text,
  primitive,
  particles,
  group,
  custom,
};
