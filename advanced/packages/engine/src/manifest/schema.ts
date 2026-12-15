import { z } from 'zod';

/**
 * Experience manifest, v1.
 *
 * Coordinate convention for everything attached to an image target ("anchor space"):
 *   - origin at the centre of the target image
 *   - +X to the right, +Y up along the image, +Z out of the image towards the viewer
 *   - 1 unit = the target image's width
 * So a 16:9 poster spans x ∈ [-0.5, 0.5], y ∈ [-0.28, 0.28].
 *
 * Asset paths (`src`, `image`, `targetsFile`) are resolved relative to the manifest URL,
 * so a published project is just `manifest.json` + `assets/…` and can be hosted anywhere.
 */

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const color = z.string().regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i, 'expected #rgb or #rrggbb');

export const TransformSchema = z
  .object({
    position: vec3.default([0, 0, 0]),
    /** Euler XYZ in degrees */
    rotation: vec3.default([0, 0, 0]),
    scale: z.union([z.number(), vec3]).default(1),
  }).prefault({});

// ---------------------------------------------------------------- behaviors

const BehaviorBase = { enabled: z.boolean().default(true) };

export const BehaviorSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('spin'), ...BehaviorBase, axis: vec3.default([0, 1, 0]), speed: z.number().default(30) }),
  z.object({
    type: z.literal('bob'),
    ...BehaviorBase,
    axis: vec3.default([0, 0, 1]),
    amplitude: z.number().default(0.03),
    speed: z.number().default(1),
  }),
  z.object({ type: z.literal('billboard'), ...BehaviorBase, lockY: z.boolean().default(false) }),
  z.object({
    type: z.literal('appear'),
    ...BehaviorBase,
    /** what happens on target:found */
    effect: z.enum(['fade', 'scale', 'rise', 'none']).default('scale'),
    duration: z.number().default(0.6),
    delay: z.number().default(0),
  }),
  z.object({
    type: z.literal('tap'),
    ...BehaviorBase,
    action: z.enum(['link', 'playAnimation', 'toggleVideo', 'toggleVisible', 'burst', 'emit']),
    /** url for link, clip name for playAnimation, content id for toggleVisible/burst, event name for emit */
    value: z.string().default(''),
    count: z.number().int().default(200),
  }),
  z.object({
    type: z.literal('pulse'),
    ...BehaviorBase,
    amount: z.number().default(0.06),
    speed: z.number().default(1.5),
  }),
  /** registered at runtime with engine.registerBehavior(kind, factory) */
  z.object({
    type: z.literal('custom'),
    ...BehaviorBase,
    kind: z.string(),
    params: z.record(z.string(), z.unknown()).prefault({}),
  }),
]);
export type Behavior = z.infer<typeof BehaviorSchema>;

// ---------------------------------------------------------------- particles

export const ParticleConfigSchema = z.object({
  preset: z.string().optional(),
  maxParticles: z.number().int().min(1).max(100000).default(2000),
  rate: z.number().min(0).default(120),
  lifetime: z.tuple([z.number(), z.number()]).default([1.2, 2.4]),
  shape: z.enum(['point', 'sphere', 'box', 'disc', 'ring', 'plane']).default('sphere'),
  shapeSize: vec3.default([0.1, 0.1, 0.1]),
  /** initial velocity: base direction * speed + random spread */
  direction: vec3.default([0, 0, 1]),
  speed: z.tuple([z.number(), z.number()]).default([0.05, 0.2]),
  spread: z.number().min(0).max(1).default(0.5),
  gravity: vec3.default([0, 0, 0]),
  drag: z.number().min(0).default(0.2),
  turbulence: z.number().min(0).default(0.05),
  turbulenceScale: z.number().min(0.01).default(4),
  size: z.tuple([z.number(), z.number()]).default([0.02, 0.0]),
  colorStart: color.default('#00f0ff'),
  colorEnd: color.default('#ff2bd6'),
  opacity: z.tuple([z.number(), z.number()]).default([1, 0]),
  blending: z.enum(['additive', 'normal']).default('additive'),
  space: z.enum(['local', 'world']).default('local'),
  texture: z.string().optional(),
  /** only emit while target is visible */
  emitWhenTracked: z.boolean().default(true),
});
export type ParticleConfig = z.infer<typeof ParticleConfigSchema>;

// ---------------------------------------------------------------- content

const ContentBase = {
  id: z.string().min(1),
  name: z.string().default(''),
  /** id of another content item on the same target to parent under (transforms compose) */
  parent: z.string().optional(),
  visible: z.boolean().default(true),
  transform: TransformSchema,
  behaviors: z.array(BehaviorSchema).default([]),
  /** render order hint; higher draws later */
  order: z.number().int().default(0),
};

export const ContentSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('model'),
    ...ContentBase,
    src: z.string(),
    animation: z
      .object({
        clip: z.string().default('*'),
        loop: z.enum(['repeat', 'once', 'pingpong']).default('repeat'),
        autoplay: z.boolean().default(true),
        speed: z.number().default(1),
      }).prefault({}),
    castShadow: z.boolean().default(false),
    envIntensity: z.number().default(1),
  }),
  z.object({
    type: z.literal('image'),
    ...ContentBase,
    src: z.string(),
    width: z.number().default(1),
    opacity: z.number().default(1),
    blending: z.enum(['normal', 'additive']).default('normal'),
    doubleSided: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('video'),
    ...ContentBase,
    src: z.string(),
    width: z.number().default(1),
    loop: z.boolean().default(true),
    muted: z.boolean().default(true),
    /** play when its target is found, pause when lost */
    playOnFound: z.boolean().default(true),
    /** 'stacked': top half colour, bottom half alpha mask (works on iOS) */
    alpha: z.enum(['none', 'chroma', 'stacked']).default('none'),
    chromaKey: color.default('#00ff00'),
    chromaThreshold: z.number().default(0.35),
    chromaSmoothness: z.number().default(0.08),
    opacity: z.number().default(1),
  }),
  z.object({
    type: z.literal('audio'),
    ...ContentBase,
    src: z.string(),
    loop: z.boolean().default(true),
    volume: z.number().default(1),
    positional: z.boolean().default(true),
    refDistance: z.number().default(1),
    playOnFound: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('text'),
    ...ContentBase,
    text: z.string(),
    font: z.string().default('Space Grotesk, Space Mono, monospace'),
    size: z.number().default(0.08),
    color: color.default('#e8f7ff'),
    background: z.string().default('transparent'),
    align: z.enum(['left', 'center', 'right']).default('center'),
    maxWidth: z.number().default(1),
    glow: z.number().default(0),
  }),
  z.object({
    type: z.literal('primitive'),
    ...ContentBase,
    shape: z.enum(['box', 'sphere', 'plane', 'torus', 'cylinder', 'cone', 'ring', 'icosahedron']).default('box'),
    color: color.default('#00f0ff'),
    emissive: color.default('#000000'),
    metalness: z.number().default(0),
    roughness: z.number().default(0.5),
    wireframe: z.boolean().default(false),
    opacity: z.number().default(1),
  }),
  z.object({ type: z.literal('particles'), ...ContentBase, particles: ParticleConfigSchema }),
  z.object({ type: z.literal('group'), ...ContentBase }),
  /** Escape hatch: content built by a type registered at runtime with engine.registerContent(). */
  z.object({ type: z.literal('custom'), ...ContentBase, kind: z.string(), props: z.record(z.string(), z.unknown()).prefault({}) }),
]);
export type Content = z.infer<typeof ContentSchema>;
export type ContentType = Content['type'];

// ---------------------------------------------------------------- targets

export const GestureSchema = z
  .object({
    rotate: z.boolean().default(false),
    scale: z.boolean().default(false),
    move: z.boolean().default(false),
    minScale: z.number().default(0.25),
    maxScale: z.number().default(4),
  }).prefault({});

export const TargetSchema = z.object({
  id: z.string().min(1),
  name: z.string().default(''),
  /** source image, used by the studio and the mock tracker; not needed by MindAR at runtime */
  image: z.string().optional(),
  /** height / width of the target image */
  aspect: z.number().positive().default(1),
  /** printed width in cm, informational (lets the studio show real-world scale) */
  physicalWidthCm: z.number().positive().optional(),
  /** provider-specific target name (8th Wall image target name). Defaults to id. */
  providerName: z.string().optional(),
  /** what to do when tracking is lost */
  onLost: z.enum(['hide', 'freeze', 'fade']).default('hide'),
  /** seconds to keep showing frozen content before hiding (freeze mode). 0 = forever */
  freezeFor: z.number().default(0),
  /** extra smoothing on top of the tracker's own filter. 0 = off */
  smoothing: z.number().min(0).max(1).default(0),
  gestures: GestureSchema,
  content: z.array(ContentSchema).default([]),
});
export type Target = z.infer<typeof TargetSchema>;

// ---------------------------------------------------------------- top level

export const TrackingSchema = z
  .object({
    /**
     * mindar  — open-source image tracking (default, iOS + Android)
     * 8thwall — self-hosted 8th Wall engine (XR8) image targets
     * webxr   — WebXR hit-test surface placement (Android Chrome); tap to place target 0's content
     * mock    — desktop dev: drag to orbit a virtual target, L to toggle lost
     */
    provider: z.enum(['mindar', '8thwall', 'webxr', 'mock']).default('mindar'),
    /** 8th Wall: urls of image target JSON files (as produced by the 8th Wall image target tooling) */
    imageTargetData: z.array(z.string()).default([]),
    /** 8th Wall: extra rotation (degrees) applied to image poses if your engine build differs */
    poseRotationFix: vec3.default([0, 0, 0]),
    /** webxr: scale of target content when placed on a surface (metres per anchor unit) */
    surfaceScale: z.number().default(0.5),
    /** compiled MindAR targets (.mind). Target order in this file = order of `targets`. */
    targetsFile: z.string().optional(),
    maxTrack: z.number().int().min(1).max(8).default(1),
    warmupTolerance: z.number().int().default(5),
    missTolerance: z.number().int().default(5),
    filterMinCF: z.number().default(0.001),
    filterBeta: z.number().default(1000),
    facingMode: z.enum(['environment', 'user']).default('environment'),
    /** 8th Wall: url of the engine script (xr.js) when not already loaded on the page */
    engineSrc: z.string().optional(),
  }).prefault({});

export const SceneSchema = z
  .object({
    ambient: z.number().default(0.6),
    directional: z.number().default(1.6),
    lightDirection: vec3.default([0.5, 1, 0.8]),
    environment: z.enum(['studio', 'none']).default('studio'),
    exposure: z.number().default(1),
    toneMapping: z.enum(['aces', 'agx', 'neutral', 'none']).default('agx'),
  }).prefault({});

export const UISchema = z
  .object({
    title: z.string().default(''),
    startLabel: z.string().default('Start'),
    scanHint: z.string().default('Point your camera at the image'),
    accent: color.default('#00f0ff'),
    showStart: z.boolean().default(true),
    credits: z.string().default(''),
  }).prefault({});

export const ManifestSchema = z.object({
  version: z.literal(1).default(1),
  id: z.string().default('untitled'),
  title: z.string().default('Untitled'),
  tracking: TrackingSchema,
  targets: z.array(TargetSchema).default([]),
  scene: SceneSchema,
  ui: UISchema,
  meta: z.record(z.string(), z.unknown()).prefault({}),
});
export type Manifest = z.infer<typeof ManifestSchema>;
export type ManifestInput = z.input<typeof ManifestSchema>;

export class ManifestError extends Error {
  constructor(
    message: string,
    public issues: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ManifestError';
  }
}

/** Validate + fill defaults. Throws ManifestError with readable paths. */
export function parseManifest(input: unknown): Manifest {
  const r = ManifestSchema.safeParse(input);
  if (!r.success) {
    const issues = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new ManifestError(
      'Invalid manifest: ' + issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; '),
      issues,
    );
  }
  const m = r.data;
  const ids = new Set<string>();
  const dupes: { path: string; message: string }[] = [];
  m.targets.forEach((t, ti) => {
    const walk = (items: Content[], p: string) =>
      items.forEach((c, ci) => {
        if (ids.has(c.id)) dupes.push({ path: `${p}.${ci}.id`, message: `duplicate content id "${c.id}"` });
        ids.add(c.id);
      });
    walk(t.content, `targets.${ti}.content`);
  });
  if (dupes.length) throw new ManifestError('Invalid manifest: ' + dupes.map((d) => d.message).join('; '), dupes);
  return m;
}

export function safeParseManifest(input: unknown): { ok: true; manifest: Manifest } | { ok: false; error: ManifestError } {
  try {
    return { ok: true, manifest: parseManifest(input) };
  } catch (e) {
    return { ok: false, error: e as ManifestError };
  }
}

/** Fill defaults for a single content item (used by the studio when adding things). */
export function makeContent(input: Record<string, unknown> & { type: ContentType; id: string }): Content {
  return ContentSchema.parse(input);
}

export function makeTarget(input: Record<string, unknown> & { id: string }): Target {
  return TargetSchema.parse(input);
}

export function emptyManifest(id = 'untitled', title = 'Untitled'): Manifest {
  return ManifestSchema.parse({ id, title });
}
