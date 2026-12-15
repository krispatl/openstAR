import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Tracker, TrackerContext } from './types';
import { CameraFeed } from './camera-feed';

type MindARModule = typeof import('../../vendor/mindar/mindar-image.prod.js');
type Controller = InstanceType<MindARModule['Controller']>;

let mindarPromise: Promise<MindARModule> | null = null;
/** Lazy-load the ~2 MB MindAR bundle (tfjs inside) only when image tracking is used. */
export function loadMindAR(): Promise<MindARModule> {
  return (mindarPromise ??= import('../../vendor/mindar/mindar-image.prod.js'));
}

/**
 * Image tracking with MindAR (MIT). Uses MindAR's low-level Controller so we control the
 * renderer, three.js version and camera feed ourselves.
 */
export class MindARTracker implements Tracker {
  readonly kind = 'mindar';
  private ctx!: TrackerContext;
  private feed!: CameraFeed;
  private controller: Controller | null = null;
  private targetData: ArrayBuffer | null = null;
  private postMatrices: Matrix4[] = [];
  private visible = new Set<number>();
  private tmp = new Matrix4();

  async init(ctx: TrackerContext) {
    this.ctx = ctx;
    const t = ctx.manifest.tracking;
    if (!t.targetsFile) throw new Error('tracking.targetsFile (.mind) is missing — compile your targets in the studio.');
    ctx.status('loading', 'tracker');
    const [, buf] = await Promise.all([
      loadMindAR(),
      fetch(ctx.resolveUrl(t.targetsFile)).then((r) => {
        if (!r.ok) throw new Error(`Could not load targets file (${r.status})`);
        return r.arrayBuffer();
      }),
    ]);
    this.targetData = buf;
    this.feed = new CameraFeed(ctx.background, t.facingMode);
  }

  async start() {
    const ctx = this.ctx;
    const t = ctx.manifest.tracking;
    ctx.status('starting');
    const video = await this.feed.start();
    const { Controller } = await loadMindAR();
    const controller = new Controller({
      inputWidth: video.videoWidth,
      inputHeight: video.videoHeight,
      maxTrack: t.maxTrack,
      warmupTolerance: t.warmupTolerance,
      missTolerance: t.missTolerance,
      filterMinCF: t.filterMinCF,
      filterBeta: t.filterBeta,
      onUpdate: (data) => {
        if (data.type !== 'updateMatrix' || data.targetIndex === undefined) return;
        const i = data.targetIndex;
        const post = this.postMatrices[i];
        if (!data.worldMatrix || !post) {
          if (this.visible.delete(i)) ctx.pose(i, null);
          return;
        }
        this.visible.add(i);
        this.tmp.fromArray(data.worldMatrix).multiply(post);
        ctx.pose(i, this.tmp);
      },
    });
    this.controller = controller;
    const { dimensions } = controller.addImageTargetsFromBuffer(this.targetData!);
    if (dimensions.length < ctx.targets.length) {
      console.warn(
        `[tether] targets file has ${dimensions.length} targets but manifest lists ${ctx.targets.length}. Recompile targets.`,
      );
    }
    // Normalise MindAR's pixel space to anchor space: centred, 1 unit = image width.
    this.postMatrices = dimensions.map(([w, h]) =>
      new Matrix4().compose(new Vector3(w / 2, h / 2, 0), new Quaternion(), new Vector3(w, w, w)),
    );
    this.resize(ctx.container.clientWidth, ctx.container.clientHeight);
    ctx.progress(0.95, 'warming up');
    controller.dummyRun(video);
    controller.processVideo(video);
    ctx.status('scanning');
  }

  /** Port of MindARThree.resize(): fit the video and derive a matching camera fov. */
  resize(width: number, height: number) {
    const c = this.controller;
    if (!c || !this.feed) return;
    const video = this.feed.video;
    if (video.videoWidth) {
      video.width = video.videoWidth; // dims swap when a phone rotates
      video.height = video.videoHeight;
    }
    this.feed.fit(width, height);
    const proj = c.getProjectionMatrix();
    const containerRatio = width / height;
    const inputRatio = c.inputWidth / c.inputHeight;
    const inputAdjust = inputRatio > containerRatio ? video.width / c.inputWidth : video.height / c.inputHeight;
    let videoDisplayHeight: number;
    if (inputRatio > containerRatio) {
      videoDisplayHeight = height * inputAdjust;
    } else {
      videoDisplayHeight = (width / c.inputWidth) * c.inputHeight * inputAdjust;
    }
    const fovAdjust = height / videoDisplayHeight;
    const cam = this.ctx.camera;
    cam.fov = (2 * Math.atan((1 / proj[5]) * fovAdjust) * 180) / Math.PI;
    cam.near = proj[14] / (proj[10] - 1.0);
    cam.far = proj[14] / (proj[10] + 1.0);
    cam.aspect = width / height;
    cam.position.set(0, 0, 0);
    cam.quaternion.identity();
    cam.updateProjectionMatrix();
  }

  stop() {
    this.controller?.stopProcessVideo();
    this.feed?.stop();
    for (const i of this.visible) this.ctx.pose(i, null);
    this.visible.clear();
    this.ctx?.status('stopped');
  }

  dispose() {
    this.stop();
    try {
      this.controller?.dispose();
    } catch {
      /* worker may already be gone */
    }
    this.controller = null;
  }
}
