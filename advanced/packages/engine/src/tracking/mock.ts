import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Tracker, TrackerContext } from './types';

export interface MockOptions {
  /** start with this target found (index). -1 = none */
  autoFind?: number;
  /** distance from camera in anchor units */
  distance?: number;
}

/**
 * Desktop development tracker. No camera: a virtual target floats in front of the camera.
 *   drag      orbit the target
 *   wheel     distance
 *   L         toggle found / lost
 *   1-9       switch target
 * Also scriptable: tracker.setFound(index | -1).
 */
export class MockTracker implements Tracker {
  readonly kind = 'mock';
  private ctx!: TrackerContext;
  private current = -1;
  private index = 0;
  private yaw = 0;
  private pitch = -0.35;
  private distance = 1.8;
  private m = new Matrix4();
  private running = false;
  private cleanup: (() => void)[] = [];

  constructor(private opts: MockOptions = {}) {}

  async init(ctx: TrackerContext) {
    this.ctx = ctx;
    const bg = document.createElement('div');
    bg.className = 'tether-mock-bg';
    ctx.background.appendChild(bg);
    this.cleanup.push(() => bg.remove());
  }

  async start() {
    const ctx = this.ctx;
    const cam = ctx.camera;
    cam.fov = 50;
    cam.near = 0.01;
    cam.far = 100;
    cam.position.set(0, 0, 0);
    cam.quaternion.identity();
    cam.updateProjectionMatrix();
    this.distance = this.opts.distance ?? this.fitDistance();
    this.running = true;
    this.bindInput();
    ctx.status('scanning');
    const auto = this.opts.autoFind ?? 0;
    if (auto >= 0) setTimeout(() => this.running && this.setFound(auto), 350);
  }

  /** distance at which the whole target fits the view with a margin */
  private fitDistance() {
    const el = this.ctx.container;
    const aspectView = (el.clientWidth || 1) / (el.clientHeight || 1);
    const t = Math.tan(((this.ctx.camera.fov / 2) * Math.PI) / 180);
    const h = Math.max(...this.ctx.targets.map((x) => x.aspect), 1);
    return Math.max(h / 2 / t, 0.5 / (t * aspectView)) * 1.35;
  }

  setFound(index: number) {
    if (this.current >= 0 && this.current !== index) this.ctx.pose(this.current, null);
    this.current = index;
    if (index >= 0) this.index = index;
    this.push();
  }

  private push() {
    if (this.current < 0) return;
    const q = new Quaternion().setFromEuler(new Euler(this.pitch, this.yaw, 0, 'YXZ'));
    this.m.compose(new Vector3(0, 0, -this.distance), q, new Vector3(1, 1, 1));
    this.ctx.pose(this.current, this.m);
  }

  update() {
    if (this.running) this.push();
  }

  private bindInput() {
    const el = this.ctx.container;
    let drag: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.shiftKey || (e.target as HTMLElement)?.closest?.('.tether-ui-interactive')) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      this.yaw += (e.clientX - drag.x) * 0.006;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + (e.clientY - drag.y) * 0.006));
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const up = () => (drag = null);
    const wheel = (e: WheelEvent) => {
      this.distance = Math.max(0.3, Math.min(8, this.distance * (1 + Math.sign(e.deltaY) * 0.08)));
      e.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'l' || e.key === 'L') this.setFound(this.current >= 0 ? -1 : this.index);
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= this.ctx.targets.length) this.setFound(n - 1);
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    this.cleanup.push(() => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    });
  }

  stop() {
    this.running = false;
    if (this.current >= 0) this.ctx.pose(this.current, null);
    this.current = -1;
    this.ctx?.status('stopped');
  }

  dispose() {
    this.stop();
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
  }
}
