import type { AudioListener, Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Content } from '../manifest/schema';
import type { Loaders } from './loaders';

export interface ContentContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  loaders: Loaders;
  resolveUrl(path: string): string;
  /** lazily created and attached to the camera */
  listener(): AudioListener;
  /** true in the studio: no autoplay side effects, always emit particles */
  preview: boolean;
  /** is the owning anchor currently tracked? */
  tracked(): boolean;
}

/** What a content factory returns. Only `object` and `dispose` are required. */
export interface ContentInstance {
  object: Object3D;
  update?(dt: number, time: number): void;
  /** anchor became visible / hidden */
  show?(): void;
  hide?(): void;
  /** play an animation clip, video or sound */
  play?(name?: string): void;
  pause?(): void;
  /** toggle play state (videos, audio) */
  toggle?(): void;
  /** particle burst */
  burst?(count: number): void;
  /** live update from the studio without rebuilding (optional) */
  patch?(next: Content): boolean;
  /** unlock media playback; called inside the Start tap */
  unlock?(): void;
  dispose(): void;
}

export type ContentFactory<C extends Content = Content> = (item: C, ctx: ContentContext) => Promise<ContentInstance>;
