import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Anchor } from '../anchors/Anchor';

interface Pt {
  x: number;
  y: number;
  x0: number;
  y0: number;
  t0: number;
}

const TAP_MS = 280;
const TAP_PX = 10;

/**
 * Touch placement on a tracked anchor:
 *   1 finger  → move across the image plane (gestures.move) or spin around the image normal (gestures.rotate)
 *   2 fingers → pinch scale (gestures.scale) + twist rotate (gestures.rotate)
 * Quick taps are forwarded to `onTap` for content tap behaviors.
 */
export class Gestures {
  private pts = new Map<number, Pt>();
  private last: { dist: number; angle: number } | null = null;
  private cleanup: () => void;
  enabled = true;

  constructor(
    private el: HTMLElement,
    private camera: PerspectiveCamera,
    private active: () => Anchor | null,
    private onTap: (x: number, y: number) => void,
  ) {
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest?.('.tether-ui-interactive')) return;
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      this.last = null;
    };
    const move = (e: PointerEvent) => {
      const p = this.pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!this.enabled) return;
      const a = this.active();
      if (!a) return;
      const g = a.target.gestures;
      if (this.pts.size === 1 && (e.pointerType === 'touch' || e.shiftKey)) {
        if (g.move) this.moveOnPlane(a, dx, dy);
        else if (g.rotate) this.spin(a, dx * 0.012);
      } else if (this.pts.size === 2) {
        const [p1, p2] = [...this.pts.values()];
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        if (this.last) {
          if (g.scale && this.last.dist > 0) {
            const s = Math.min(g.maxScale, Math.max(g.minScale, a.content.scale.x * (dist / this.last.dist)));
            a.content.scale.setScalar(s);
          }
          if (g.rotate) this.spin(a, -(angle - this.last.angle));
        }
        this.last = { dist, angle };
      }
    };
    const up = (e: PointerEvent) => {
      const p = this.pts.get(e.pointerId);
      this.pts.delete(e.pointerId);
      this.last = null;
      if (!p) return;
      const quick = performance.now() - p.t0 < TAP_MS;
      const still = Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < TAP_PX;
      if (quick && still && this.pts.size === 0) this.onTap(e.clientX, e.clientY);
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.style.touchAction = 'none';
    this.cleanup = () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }

  private spin(a: Anchor, rad: number) {
    a.content.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rad));
  }

  /** map a screen-space drag onto the anchor's XY plane using the projected anchor axes */
  private moveOnPlane(a: Anchor, dx: number, dy: number) {
    const rect = this.el.getBoundingClientRect();
    const toScreen = (v: Vector3) => {
      v.applyMatrix4(a.group.matrixWorld).project(this.camera);
      return { x: ((v.x + 1) / 2) * rect.width, y: ((1 - v.y) / 2) * rect.height };
    };
    const o = toScreen(new Vector3(0, 0, 0));
    const ex = toScreen(new Vector3(1, 0, 0));
    const ey = toScreen(new Vector3(0, 1, 0));
    // screen = M * anchor ; M = [ex-o, ey-o]
    const a11 = ex.x - o.x,
      a12 = ey.x - o.x,
      a21 = ex.y - o.y,
      a22 = ey.y - o.y;
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-6) return;
    const ux = (a22 * dx - a12 * dy) / det;
    const uy = (-a21 * dx + a11 * dy) / det;
    a.content.position.x += ux;
    a.content.position.y += uy;
  }

  dispose() {
    this.cleanup();
  }
}
