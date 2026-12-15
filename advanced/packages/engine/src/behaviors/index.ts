import { Quaternion, Vector3, type Camera, type Object3D } from 'three';
import type { Behavior } from '../manifest/schema';
import { easeOutBack, easeOutCubic, setFade } from '../anchors/fade';
import type { ContentInstance } from '../content/types';

/**
 * Behaviors act on a content item's `motion` group (between its authored transform and the
 * object), so they never overwrite what was placed in the studio.
 */
export interface BehaviorHost {
  id: string;
  /** authored transform */
  node: Object3D;
  /** behavior-owned transform layer */
  motion: Object3D;
  instance: ContentInstance;
  camera: Camera;
  /** engine services for tap actions */
  services: {
    getContent(id: string): ContentInstance | undefined;
    setVisible(id: string, v: boolean | 'toggle'): void;
    emit(name: string, contentId: string): void;
    openLink(url: string): void;
  };
}

export interface BehaviorInstance {
  update?(dt: number, t: number): void;
  show?(): void;
  hide?(): void;
  tap?(): void;
  /** contributes to motion transform; engine resets motion each frame then applies all */
  apply?(motion: Object3D): void;
}

export type BehaviorFactory<B extends Behavior = Behavior> = (b: B, host: BehaviorHost) => BehaviorInstance;
type Of<T extends Behavior['type']> = Extract<Behavior, { type: T }>;

const spin: BehaviorFactory<Of<'spin'>> = (b) => {
  const axis = new Vector3(...b.axis).normalize();
  const q = new Quaternion();
  let angle = 0;
  return {
    update: (dt) => (angle += ((b.speed * Math.PI) / 180) * dt),
    apply: (m) => m.quaternion.multiply(q.setFromAxisAngle(axis, angle)),
  };
};

const bob: BehaviorFactory<Of<'bob'>> = (b) => {
  const axis = new Vector3(...b.axis).normalize();
  let t = 0;
  return {
    update: (dt) => (t += dt),
    apply: (m) => m.position.addScaledVector(axis, Math.sin(t * b.speed * Math.PI * 2) * b.amplitude),
  };
};

const pulse: BehaviorFactory<Of<'pulse'>> = (b) => {
  let t = 0;
  return {
    update: (dt) => (t += dt),
    apply: (m) => m.scale.multiplyScalar(1 + Math.sin(t * b.speed * Math.PI * 2) * b.amount),
  };
};

const billboard: BehaviorFactory<Of<'billboard'>> = (b, host) => {
  const parentQ = new Quaternion();
  const camQ = new Quaternion();
  const camPos = new Vector3();
  const pos = new Vector3();
  return {
    apply: (m) => {
      // face the camera: motion world rotation = camera rotation
      host.node.updateWorldMatrix(true, false);
      host.node.getWorldQuaternion(parentQ);
      if (b.lockY) {
        host.camera.getWorldPosition(camPos);
        host.node.getWorldPosition(pos);
        const local = camPos.clone().sub(pos).applyQuaternion(parentQ.clone().invert());
        const yaw = Math.atan2(local.x, local.z);
        m.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw));
        return;
      }
      host.camera.getWorldQuaternion(camQ);
      m.quaternion.copy(parentQ.invert().multiply(camQ));
    },
  };
};

const appear: BehaviorFactory<Of<'appear'>> = (b, host) => {
  let t = -1; // -1 idle
  const d = Math.max(0.01, b.duration);
  const k = () => (t < 0 ? 1 : Math.max(0, t - b.delay) / d);
  return {
    show: () => {
      t = 0;
    },
    hide: () => {
      t = -1;
      setFade(host.motion, 1);
    },
    update: (dt) => {
      if (t < 0) return;
      t += dt;
      if (b.effect === 'fade' || b.effect === 'rise') setFade(host.motion, easeOutCubic(k()));
      if (k() >= 1) {
        t = -1;
        setFade(host.motion, 1);
      }
    },
    apply: (m) => {
      if (t < 0) return;
      const x = k();
      if (b.effect === 'scale') m.scale.multiplyScalar(Math.max(0.0001, easeOutBack(x)));
      if (b.effect === 'rise') m.position.z -= (1 - easeOutCubic(x)) * 0.15;
    },
  };
};

const tap: BehaviorFactory<Of<'tap'>> = (b, host) => ({
  tap: () => {
    const s = host.services;
    switch (b.action) {
      case 'link':
        if (b.value) s.openLink(b.value);
        break;
      case 'playAnimation':
        host.instance.play?.(b.value || undefined);
        break;
      case 'toggleVideo':
        (b.value ? s.getContent(b.value) : host.instance)?.toggle?.();
        break;
      case 'toggleVisible':
        s.setVisible(b.value || host.id, 'toggle');
        break;
      case 'burst':
        (b.value ? s.getContent(b.value) : host.instance)?.burst?.(b.count);
        break;
      case 'emit':
        s.emit(b.value || 'tap', host.id);
        break;
    }
  },
});

export const behaviorFactories = new Map<string, BehaviorFactory<any>>([
  ['spin', spin],
  ['bob', bob],
  ['pulse', pulse],
  ['billboard', billboard],
  ['appear', appear],
  ['tap', tap],
]);
