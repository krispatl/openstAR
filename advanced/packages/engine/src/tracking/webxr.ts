import { Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from 'three';
import type { Tracker, TrackerContext } from './types';

/**
 * Markerless surface placement via WebXR hit-test (Android Chrome, Quest browser).
 * A reticle follows detected surfaces; tap places target 0's content there, facing the viewer.
 * Content authored for a flat image maps onto the surface: anchor +Z becomes the surface normal.
 */
export class WebXRSurfaceTracker implements Tracker {
  readonly kind = 'webxr';
  private ctx!: TrackerContext;
  private session: XRSession | null = null;
  private hitSource: XRHitTestSource | null = null;
  private reticle!: Mesh;
  private placed = false;
  private frameCb: ((t: number) => void) | null = null;

  static async supported(): Promise<boolean> {
    try {
      return !!(await navigator.xr?.isSessionSupported('immersive-ar'));
    } catch {
      return false;
    }
  }

  async init(ctx: TrackerContext) {
    this.ctx = ctx;
    if (!(await WebXRSurfaceTracker.supported())) {
      throw new Error('This browser does not support WebXR AR. Try Chrome on Android, or use image tracking.');
    }
    const ring = new RingGeometry(0.07, 0.09, 48).rotateX(-Math.PI / 2);
    this.reticle = new Mesh(ring, new MeshBasicMaterial({ color: ctx.manifest.ui.accent, transparent: true, opacity: 0.9 }));
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    ctx.scene.add(this.reticle);
  }

  takeoverLoop(frame: (t: number) => void) {
    this.frameCb = frame;
    return true;
  }

  async start() {
    const ctx = this.ctx;
    const r = ctx.renderer;
    ctx.status('starting');
    const session = await navigator.xr!.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'local-floor'],
      domOverlay: { root: ctx.container },
    } as XRSessionInit);
    this.session = session;
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local');
    await r.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    this.hitSource = (await session.requestHitTestSource?.({ space: viewer })) ?? null;
    // first tap places; a double tap re-places (single taps stay free for content tap behaviors)
    let lastSelect = 0;
    session.addEventListener('select', () => {
      const now = performance.now();
      if (!this.placed || now - lastSelect < 350) this.place();
      lastSelect = now;
    });
    session.addEventListener('end', () => {
      this.session = null;
      r.setAnimationLoop(null);
      ctx.status('stopped');
    });
    r.setAnimationLoop((t, xrFrame) => {
      if (xrFrame && this.hitSource) {
        const space = r.xr.getReferenceSpace();
        const hit = space ? xrFrame.getHitTestResults(this.hitSource)[0] : undefined;
        const pose = hit && space ? hit.getPose(space) : undefined;
        this.reticle.visible = !!pose && !this.placed;
        if (pose) this.reticle.matrix.fromArray(pose.transform.matrix);
        this.lastHit = pose ? new Matrix4().fromArray(pose.transform.matrix) : null;
      }
      this.frameCb?.(t);
    });
    ctx.status('scanning');
  }

  private lastHit: Matrix4 | null = null;

  /** place target 0 at the current hit, yawed to face the camera */
  place() {
    if (!this.lastHit) return;
    const ctx = this.ctx;
    const pos = new Vector3().setFromMatrixPosition(this.lastHit);
    const xrCam = ctx.renderer.xr.getCamera();
    const camPos = new Vector3().setFromMatrixPosition(xrCam.matrixWorld);
    const yaw = Math.atan2(camPos.x - pos.x, camPos.z - pos.z);
    // anchor +Z → world up (surface normal), anchor +Y → away from viewer
    const q = new Quaternion()
      .setFromAxisAngle(new Vector3(0, 1, 0), yaw)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
    const s = ctx.manifest.tracking.surfaceScale;
    ctx.pose(0, new Matrix4().compose(pos, q, new Vector3(s, s, s)));
    this.placed = true;
    this.reticle.visible = false;
    ctx.status('tracking');
  }

  stop() {
    this.hitSource?.cancel();
    this.hitSource = null;
    this.session?.end().catch(() => {});
    this.session = null;
    this.ctx?.pose(0, null);
  }

  dispose() {
    this.stop();
    this.reticle?.removeFromParent();
  }
}
