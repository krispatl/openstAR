import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import type { Target } from '../manifest/schema';
import { setFade } from './fade';

export type AnchorState = 'hidden' | 'tracking' | 'frozen' | 'fading';

export interface AnchorCallbacks {
  /** tracking acquired */
  found(a: Anchor): void;
  /** tracking lost (content may stay visible in freeze/fade modes) */
  lost(a: Anchor): void;
  /** content became visible */
  shown(a: Anchor): void;
  /** content fully hidden */
  hidden(a: Anchor): void;
}

const FADE_OUT = 0.45;

/**
 * One per target. `group` carries the tracked pose; `content` sits under it and carries the
 * user's gesture transform (rotate/scale/move), so tracker poses never fight gestures.
 */
export class Anchor {
  readonly group = new Group();
  readonly content = new Group();
  state: AnchorState = 'hidden';
  /** seconds since last state change */
  stateTime = 0;

  private goal = { p: new Vector3(), q: new Quaternion(), s: new Vector3(1, 1, 1) };
  private cur = { p: new Vector3(), q: new Quaternion(), s: new Vector3(1, 1, 1) };
  private hasPose = false;
  private snap = true;
  private fade = 1;

  constructor(
    readonly target: Target,
    readonly index: number,
    private cb: AnchorCallbacks,
  ) {
    this.group.name = `anchor:${target.id}`;
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    this.content.name = `anchor-content:${target.id}`;
    this.group.add(this.content);
  }

  get id() {
    return this.target.id;
  }
  get tracked() {
    return this.state === 'tracking';
  }
  get visible() {
    return this.state !== 'hidden';
  }

  /** tracker callback */
  setPose(m: Matrix4 | null) {
    if (m) {
      m.decompose(this.goal.p, this.goal.q, this.goal.s);
      const wasVisible = this.visible;
      if (this.state !== 'tracking') {
        // a pose jump after being lost should snap, not glide across the screen
        this.snap = true;
        this.setState('tracking');
        this.fade = 1;
        this.cb.found(this);
        if (!wasVisible) {
          this.group.visible = true;
          this.cb.shown(this);
        }
      }
      this.hasPose = true;
      return;
    }
    if (this.state !== 'tracking') return;
    this.cb.lost(this);
    switch (this.target.onLost) {
      case 'freeze':
        this.setState('frozen');
        break;
      case 'fade':
        this.setState('fading');
        break;
      default:
        this.hide();
    }
  }

  private setState(s: AnchorState) {
    this.state = s;
    this.stateTime = 0;
  }

  /** hide immediately regardless of onLost mode (studio, programmatic resets) */
  hide() {
    this.setState('hidden');
    this.group.visible = false;
    this.hasPose = false;
    this.fade = 1;
    setFade(this.group, 1);
    this.cb.hidden(this);
  }

  /** move/rotate/scale gesture state back to the authored transform */
  resetGestures() {
    this.content.position.set(0, 0, 0);
    this.content.quaternion.identity();
    this.content.scale.set(1, 1, 1);
  }

  update(dt: number) {
    this.stateTime += dt;
    if (this.state === 'frozen' && this.target.freezeFor > 0 && this.stateTime > this.target.freezeFor) this.hide();
    if (this.state === 'fading') {
      this.fade = Math.max(0, 1 - this.stateTime / FADE_OUT);
      if (this.fade <= 0) this.hide();
    }
    if (!this.hasPose) return;
    const k = this.snap || this.target.smoothing <= 0 ? 1 : 1 - Math.pow(this.target.smoothing, dt * 60);
    if (this.state === 'tracking') {
      // large jumps (re-detection) snap
      if (!this.snap && this.cur.p.distanceTo(this.goal.p) > this.cur.s.x * 1.5) this.snap = true;
      const kk = this.snap ? 1 : k;
      this.cur.p.lerp(this.goal.p, kk);
      this.cur.q.slerp(this.goal.q, kk);
      this.cur.s.lerp(this.goal.s, kk);
      this.snap = false;
    }
    this.group.matrix.compose(this.cur.p, this.cur.q, this.cur.s);
    this.group.matrixWorldNeedsUpdate = true;
    setFade(this.group, this.fade);
  }
}

/** exported for unit tests */
export function smoothingFactor(smoothing: number, dt: number) {
  return smoothing <= 0 ? 1 : 1 - Math.pow(smoothing, dt * 60);
}
