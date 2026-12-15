export { Engine, createExperience } from './core/Engine';
export type { EngineEvents, EngineOptions, ContentHandle } from './core/Engine';
export { Emitter } from './core/events';

export * from './manifest/schema';
export * from './tracking';
export { compileTargets, scoreTargetImage } from './tracking/compile';
export type { CompiledTargets } from './tracking/compile';

export { Anchor, smoothingFactor } from './anchors/Anchor';
export type { AnchorState } from './anchors/Anchor';
export { applyFade, setFade } from './anchors/fade';

export { builtinFactories, customFactories, renderTextCanvas } from './content/factories';
export type { CustomFactory } from './content/factories';
export type { ContentContext, ContentInstance, ContentFactory } from './content/types';
export { createLoaders } from './content/loaders';
export { createVideoMaterial } from './content/video-material';

export { ParticleSystem } from './particles/ParticleSystem';
export { particlePresets } from './particles/presets';

export { behaviorFactories } from './behaviors';
export type { BehaviorFactory, BehaviorHost, BehaviorInstance } from './behaviors';

export { Gestures } from './placement/gestures';
export { mountOverlay, julianDate } from './ui/overlay';

export const VERSION = '0.1.0';
