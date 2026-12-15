import type { Manifest } from '../manifest/schema';
import type { Tracker } from './types';
import { MindARTracker } from './mindar';
import { MockTracker } from './mock';
import { EighthWallTracker } from './eighthwall';
import { WebXRSurfaceTracker } from './webxr';

export * from './types';
export { MindARTracker, loadMindAR } from './mindar';
export { MockTracker } from './mock';
export { EighthWallTracker } from './eighthwall';
export { WebXRSurfaceTracker } from './webxr';
export { CameraFeed } from './camera-feed';

const registry = new Map<string, (m: Manifest) => Tracker>([
  ['mindar', () => new MindARTracker()],
  ['mock', () => new MockTracker()],
  ['8thwall', () => new EighthWallTracker()],
  ['webxr', () => new WebXRSurfaceTracker()],
]);

/** Add your own tracking provider (e.g. a native bridge) under a new name. */
export function registerTracker(kind: string, factory: (m: Manifest) => Tracker) {
  registry.set(kind, factory);
}

export function createTracker(manifest: Manifest, kind: string = manifest.tracking.provider): Tracker {
  const f = registry.get(kind);
  if (!f) throw new Error(`Unknown tracking provider "${kind}". Known: ${[...registry.keys()].join(', ')}`);
  return f(manifest);
}
