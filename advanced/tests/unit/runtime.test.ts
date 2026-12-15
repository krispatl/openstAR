import { describe, expect, it } from 'vitest';
import { Matrix4, Object3D, Quaternion, Vector3, Mesh, MeshBasicMaterial, BoxGeometry, Scene } from 'three';
import { Anchor, smoothingFactor } from '../../packages/engine/src/anchors/Anchor';
import { applyFade, setFade } from '../../packages/engine/src/anchors/fade';
import { ParticleSystem } from '../../packages/engine/src/particles/ParticleSystem';
import { particlePresets } from '../../packages/engine/src/particles/presets';
import { makeTarget } from '../../packages/engine/src/manifest/schema';
import { Emitter } from '../../packages/engine/src/core/events';

const noop = { found() {}, lost() {}, shown() {}, hidden() {} };

function events() {
  const log: string[] = [];
  return {
    log,
    cb: {
      found: () => log.push('found'),
      lost: () => log.push('lost'),
      shown: () => log.push('shown'),
      hidden: () => log.push('hidden'),
    },
  };
}

describe('Anchor', () => {
  it('found → shown, lost → hidden in hide mode', () => {
    const { log, cb } = events();
    const a = new Anchor(makeTarget({ id: 't' }), 0, cb);
    a.setPose(new Matrix4().makeTranslation(0, 0, -2));
    expect(a.state).toBe('tracking');
    expect(a.group.visible).toBe(true);
    a.update(1 / 60);
    expect(new Vector3().setFromMatrixPosition(a.group.matrix).z).toBeCloseTo(-2);
    a.setPose(null);
    expect(a.state).toBe('hidden');
    expect(log).toEqual(['found', 'shown', 'lost', 'hidden']);
  });

  it('fade mode fades then hides; re-finding mid-fade does not re-show', () => {
    const { log, cb } = events();
    const a = new Anchor(makeTarget({ id: 't', onLost: 'fade' }), 0, cb);
    a.setPose(new Matrix4());
    a.setPose(null);
    expect(a.state).toBe('fading');
    a.update(0.2);
    expect(a.group.userData.fade).toBeLessThan(1);
    a.setPose(new Matrix4());
    expect(log).toEqual(['found', 'shown', 'lost', 'found']);
    a.setPose(null);
    for (let i = 0; i < 10; i++) a.update(0.1);
    expect(a.state).toBe('hidden');
  });

  it('freeze mode keeps the last pose, optionally for a limited time', () => {
    const a = new Anchor(makeTarget({ id: 't', onLost: 'freeze', freezeFor: 1 }), 0, noop);
    a.setPose(new Matrix4().makeTranslation(1, 2, -3));
    a.update(0.016);
    a.setPose(null);
    a.update(0.5);
    expect(a.state).toBe('frozen');
    expect(new Vector3().setFromMatrixPosition(a.group.matrix).x).toBeCloseTo(1);
    a.update(0.6);
    expect(a.state).toBe('hidden');
  });

  it('smoothing glides toward the goal but snaps on (re)acquisition', () => {
    const a = new Anchor(makeTarget({ id: 't', smoothing: 0.8 }), 0, noop);
    a.setPose(new Matrix4().makeTranslation(0, 0, -1));
    a.update(1 / 60);
    expect(new Vector3().setFromMatrixPosition(a.group.matrix).z).toBeCloseTo(-1); // snapped
    a.setPose(new Matrix4().makeTranslation(0.5, 0, -1));
    a.update(1 / 60);
    const x = new Vector3().setFromMatrixPosition(a.group.matrix).x;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(0.5);
  });

  it('smoothingFactor is frame-rate independent', () => {
    expect(smoothingFactor(0, 1 / 60)).toBe(1);
    const k60 = smoothingFactor(0.9, 1 / 60);
    const k30 = smoothingFactor(0.9, 1 / 30);
    // two 60 fps steps ≈ one 30 fps step
    expect(1 - (1 - k60) ** 2).toBeCloseTo(k30, 6);
  });
});

describe('fade', () => {
  it('multiplies fades down the tree and restores base opacity', () => {
    const root = new Object3D();
    const mid = new Object3D();
    const mat = new MeshBasicMaterial({ opacity: 0.8, transparent: false });
    const mesh = new Mesh(new BoxGeometry(), mat);
    root.add(mid);
    mid.add(mesh);
    setFade(root, 0.5);
    setFade(mid, 0.5);
    applyFade(root);
    expect(mat.opacity).toBeCloseTo(0.2);
    expect(mat.transparent).toBe(true);
    setFade(root, 1);
    setFade(mid, 1);
    applyFade(root);
    expect(mat.opacity).toBeCloseTo(0.8);
    expect(mat.transparent).toBe(false);
  });
});

describe('ParticleSystem', () => {
  it('emits at the configured rate and respects lifetime', () => {
    const ps = new ParticleSystem({ rate: 100, lifetime: [1, 1], maxParticles: 500 }, { seed: 1 });
    for (let i = 0; i < 30; i++) ps.update(1 / 60); // 0.5 s
    expect(ps.aliveCount).toBeGreaterThanOrEqual(48);
    expect(ps.aliveCount).toBeLessThanOrEqual(51);
    ps.emitting = false;
    for (let i = 0; i < 70; i++) ps.update(1 / 60); // past lifetime
    expect(ps.aliveCount).toBe(0);
  });

  it('ring buffer caps live particles at maxParticles', () => {
    const ps = new ParticleSystem({ rate: 0, lifetime: [5, 5], maxParticles: 64 }, { seed: 2 });
    ps.burst(500);
    ps.update(0.01);
    expect(ps.aliveCount).toBe(64);
  });

  it('world space spawns in the emitter world frame and lives in the scene', () => {
    const scene = new Scene();
    const parent = new Object3D();
    parent.position.set(10, 0, 0);
    parent.scale.setScalar(100);
    scene.add(parent);
    const ps = new ParticleSystem({ rate: 0, space: 'world', shape: 'point', maxParticles: 8 }, { scene, seed: 3 });
    parent.add(ps.emitter);
    scene.updateMatrixWorld(true);
    ps.burst(1);
    ps.update(0.01);
    const pos = ps.points.geometry.getAttribute('position').array;
    expect(pos[0]).toBeCloseTo(10);
    expect(ps.points.parent).toBe(scene);
    expect(ps.material.uniforms.uSizeScale.value).toBeCloseTo(100);
  });

  it('applyConfig reallocates and switches space', () => {
    const scene = new Scene();
    const ps = new ParticleSystem({ maxParticles: 10 }, { scene });
    ps.applyConfig({ maxParticles: 20, space: 'world' });
    expect(ps.points.geometry.getAttribute('aBirth').count).toBe(20);
    expect(ps.points.parent).toBe(scene);
  });

  it('every preset is a valid config', () => {
    for (const [name, p] of Object.entries(particlePresets)) {
      expect(() => new ParticleSystem(p), name).not.toThrow();
    }
  });

  it('particles are excluded from CPU raycasts', () => {
    const ps = new ParticleSystem({});
    const hits: unknown[] = [];
    ps.points.raycast({} as never, hits as never);
    expect(hits.length).toBe(0);
  });
});

describe('Emitter', () => {
  it('on/once/off/next', async () => {
    const e = new Emitter<{ a: number }>();
    const got: number[] = [];
    const off = e.on('a', (n) => got.push(n));
    e.once('a', (n) => got.push(n * 10));
    e.emit('a', 1);
    e.emit('a', 2);
    off();
    e.emit('a', 3);
    expect(got).toEqual([1, 10, 2]);
    const p = e.next('a');
    e.emit('a', 7);
    expect(await p).toBe(7);
  });
});

// keep the import used for matrices composed with quaternions (sanity of anchor convention)
it('anchor convention: +Z is out of the image', () => {
  const m = new Matrix4().compose(new Vector3(), new Quaternion(), new Vector3(1, 1, 1));
  expect(new Vector3(0, 0, 1).applyMatrix4(m).z).toBe(1);
});
