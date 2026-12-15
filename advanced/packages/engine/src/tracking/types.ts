import type { Matrix4, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Manifest } from '../manifest/schema';

export type TrackerStatus =
  | 'idle'
  | 'loading' // fetching tracker data / engine
  | 'starting' // waiting for camera permission
  | 'scanning' // running, nothing tracked
  | 'tracking' // at least one target tracked
  | 'stopped'
  | 'error';

export interface TrackerTargetInfo {
  index: number;
  id: string;
  name: string;
  /** name the provider knows the target by (8th Wall image target name) */
  providerName: string;
  /** height / width */
  aspect: number;
  /** resolved image url, if any */
  image?: string;
}

export interface TrackerContext {
  container: HTMLElement;
  /** layer that sits under the WebGL canvas: put the camera feed here */
  background: HTMLElement;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  manifest: Manifest;
  targets: TrackerTargetInfo[];
  resolveUrl(path: string): string;
  /**
   * Report a target pose. `matrix` maps anchor space (centre origin, +Y up the image, +Z toward
   * viewer, 1 unit = image width) into the scene. `null` = lost.
   */
  pose(targetIndex: number, matrix: Matrix4 | null): void;
  status(status: TrackerStatus, detail?: string): void;
  progress(fraction: number, label?: string): void;
  debug: boolean;
}

export interface Tracker {
  readonly kind: string;
  /** Mount background elements, fetch tracking data. No camera permission yet. */
  init(ctx: TrackerContext): Promise<void>;
  /** Start camera + tracking. Call from a user gesture (iOS). */
  start(): Promise<void>;
  stop(): void;
  /** Per render frame, before render. May update camera projection / pose. */
  update?(dt: number, time: number): void;
  resize?(width: number, height: number): void;
  dispose(): void;
  /**
   * Trackers that need to own the frame loop (WebXR) return true and call `frame` themselves.
   */
  takeoverLoop?(frame: (time: number) => void): boolean;
  /** Optional: screen-space tap forwarded by the engine (used by surface placement). */
  onTap?(x: number, y: number): boolean;
}

export type TrackerFactory = (manifest: Manifest) => Tracker;
