import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix3,
  NormalBlending,
  Object3D,
  Points,
  ShaderMaterial,
  Sphere,
  Texture,
  Vector3,
  type Scene,
} from 'three';
import { ParticleConfigSchema, type ParticleConfig } from '../manifest/schema';
import { particleFragment, particleVertex } from './shaders';

const DEAD = -1e6;

/** deterministic-enough PRNG so a system can be seeded for tests */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ParticleSystemOptions {
  /** scene to add world-space points to */
  scene?: Scene;
  texture?: Texture | null;
  seed?: number;
}

/**
 * GPU particles. Motion is analytic in the vertex shader (gravity + linear drag + wander), so the
 * CPU only writes spawn data into a ring buffer. `emitter` is the Object3D to place in your scene;
 * in world space the points live in the scene root so trails stay behind when the anchor moves.
 */
export class ParticleSystem {
  readonly emitter = new Object3D();
  readonly points: Points;
  readonly material: ShaderMaterial;
  config: ParticleConfig;
  /** set false to stop continuous emission (bursts still work) */
  emitting = true;

  private geo = new BufferGeometry();
  private birth!: Float32Array;
  private life!: Float32Array;
  private pos!: Float32Array;
  private vel!: Float32Array;
  private seed!: Float32Array;
  private head = 0;
  private carry = 0;
  private time = 0;
  private rand: () => number;
  private dirty = false;
  private scene?: Scene;
  private tmpV = new Vector3();
  private tmpD = new Vector3();
  private nrm = new Matrix3();

  constructor(config: Partial<ParticleConfig> = {}, opts: ParticleSystemOptions = {}) {
    this.config = ParticleConfigSchema.parse(config);
    this.rand = mulberry32(opts.seed ?? (Math.random() * 1e9) | 0);
    this.scene = opts.scene;
    this.material = new ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uGravity: { value: new Vector3() },
        uDrag: { value: 0 },
        uTurb: { value: 0 },
        uTurbScale: { value: 4 },
        uSize: { value: [0.02, 0] },
        uSizeScale: { value: 1 },
        uViewportHeight: { value: 800 },
        uColorStart: { value: new Color() },
        uColorEnd: { value: new Color() },
        uOpacity: { value: [1, 0] },
        uFade: { value: 1 },
        uMap: { value: opts.texture ?? null },
        uHasMap: { value: opts.texture ? 1 : 0 },
      },
    });
    this.material.userData.applyFade = (f: number) => (this.material.uniforms.uFade.value = f);
    this.points = new Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.name = 'particles';
    // positions are animated on the GPU: CPU raycasts would hit spawn points, so opt out
    this.points.raycast = () => {};
    this.allocate(this.config.maxParticles);
    this.applyConfig(this.config);
    if (this.config.space === 'local') this.emitter.add(this.points);
    else this.scene?.add(this.points);
    this.points.onBeforeRender = (renderer) => {
      this.material.uniforms.uViewportHeight.value = renderer.domElement.height;
    };
  }

  private allocate(n: number) {
    this.birth = new Float32Array(n).fill(DEAD);
    this.life = new Float32Array(n).fill(1);
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.seed = new Float32Array(n);
    const g = this.geo;
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aBirth', new BufferAttribute(this.birth, 1));
    g.setAttribute('aLife', new BufferAttribute(this.life, 1));
    g.setAttribute('aVel', new BufferAttribute(this.vel, 3));
    g.setAttribute('aSeed', new BufferAttribute(this.seed, 1));
    g.boundingSphere = new Sphere(new Vector3(), 1e6);
    this.head = 0;
  }

  /** live-update parameters (studio). Reallocates only if maxParticles changed. */
  applyConfig(input: Partial<ParticleConfig>) {
    const c = (this.config = ParticleConfigSchema.parse({ ...this.config, ...input }));
    if (c.maxParticles !== this.birth.length) this.allocate(c.maxParticles);
    const u = this.material.uniforms;
    u.uGravity.value.set(...c.gravity);
    u.uDrag.value = c.drag;
    u.uTurb.value = c.turbulence;
    u.uTurbScale.value = c.turbulenceScale;
    u.uSize.value = [...c.size];
    u.uColorStart.value.set(c.colorStart);
    u.uColorEnd.value.set(c.colorEnd);
    u.uOpacity.value = [...c.opacity];
    const blend = c.blending === 'additive' ? AdditiveBlending : NormalBlending;
    if (this.material.blending !== blend) {
      this.material.blending = blend;
      this.material.needsUpdate = true;
    }
    const wantParent = c.space === 'local' ? this.emitter : this.scene;
    if (wantParent && this.points.parent !== wantParent) {
      wantParent.add(this.points);
      this.clear();
    }
  }

  setTexture(t: Texture | null) {
    this.material.uniforms.uMap.value = t;
    this.material.uniforms.uHasMap.value = t ? 1 : 0;
  }

  clear() {
    this.birth.fill(DEAD);
    this.dirty = true;
  }

  get aliveCount() {
    let n = 0;
    for (let i = 0; i < this.birth.length; i++) if (this.time - this.birth[i] < this.life[i] && this.birth[i] > DEAD) n++;
    return n;
  }

  burst(count: number) {
    this.emitter.updateWorldMatrix(true, false);
    for (let i = 0; i < count; i++) this.spawn();
  }

  private spawnPoint(out: Vector3) {
    const c = this.config;
    const r = this.rand;
    const [sx, sy, sz] = c.shapeSize;
    switch (c.shape) {
      case 'point':
        return out.set(0, 0, 0);
      case 'box':
      case 'plane':
        return out.set((r() - 0.5) * sx, (r() - 0.5) * sy, c.shape === 'plane' ? 0 : (r() - 0.5) * sz);
      case 'sphere': {
        // uniform in ellipsoid
        const u = r() * 2 - 1;
        const th = r() * Math.PI * 2;
        const rr = Math.cbrt(r());
        const s = Math.sqrt(1 - u * u);
        return out.set(s * Math.cos(th) * rr * sx * 0.5, s * Math.sin(th) * rr * sy * 0.5, u * rr * sz * 0.5);
      }
      case 'disc': {
        const th = r() * Math.PI * 2;
        const rr = Math.sqrt(r());
        return out.set(Math.cos(th) * rr * sx * 0.5, Math.sin(th) * rr * sy * 0.5, 0);
      }
      case 'ring': {
        const th = r() * Math.PI * 2;
        return out.set(Math.cos(th) * sx * 0.5, Math.sin(th) * sy * 0.5, 0);
      }
    }
  }

  private spawn() {
    const c = this.config;
    const r = this.rand;
    const i = this.head;
    this.head = (this.head + 1) % this.birth.length;
    const p = this.spawnPoint(this.tmpV);
    // direction + spread (random unit vector blend)
    const d = this.tmpD.set(...c.direction);
    if (d.lengthSq() < 1e-8) d.set(0, 0, 1);
    d.normalize();
    if (c.spread > 0) {
      const u = r() * 2 - 1;
      const th = r() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      d.lerp(new Vector3(s * Math.cos(th), s * Math.sin(th), u), c.spread).normalize();
    }
    const speed = c.speed[0] + r() * (c.speed[1] - c.speed[0]);
    d.multiplyScalar(speed);
    if (c.space === 'world') {
      const mw = this.emitter.matrixWorld;
      p.applyMatrix4(mw);
      // velocity keeps the emitter's rotation and scale
      this.nrm.setFromMatrix4(mw);
      d.applyMatrix3(this.nrm);
      this.material.uniforms.uSizeScale.value = this.emitterScale();
    }
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = d.x;
    this.vel[i * 3 + 1] = d.y;
    this.vel[i * 3 + 2] = d.z;
    this.birth[i] = this.time;
    this.life[i] = c.lifetime[0] + r() * (c.lifetime[1] - c.lifetime[0]);
    this.seed[i] = r();
    this.dirty = true;
  }

  private emitterScale() {
    const e = this.emitter.matrixWorld.elements;
    return Math.hypot(e[0], e[1], e[2]);
  }

  update(dt: number) {
    this.time += Math.min(dt, 0.1);
    this.material.uniforms.uTime.value = this.time;
    const u = this.material.uniforms;
    if (this.config.space === 'world') {
      // sizes, gravity and wander are authored in anchor units; scale them into world units.
      // Gravity keeps world axes (camera-relative in camera-feed mode ≈ screen-down).
      const k = this.emitterScale();
      u.uSizeScale.value = k;
      u.uGravity.value.set(...this.config.gravity).multiplyScalar(k);
      u.uTurb.value = this.config.turbulence * k;
      u.uTurbScale.value = this.config.turbulenceScale / Math.max(k, 1e-6);
    } else {
      u.uSizeScale.value = 1;
    }
    if (this.emitting && this.config.rate > 0) {
      this.carry += this.config.rate * Math.min(dt, 0.1);
      const n = Math.floor(this.carry);
      this.carry -= n;
      if (n > 0) {
        this.emitter.updateWorldMatrix(true, false);
        for (let k = 0; k < n; k++) this.spawn();
      }
    }
    if (this.dirty) {
      for (const name of ['position', 'aBirth', 'aLife', 'aVel', 'aSeed']) {
        (this.geo.getAttribute(name) as BufferAttribute).needsUpdate = true;
      }
      this.dirty = false;
    }
  }

  dispose() {
    this.points.removeFromParent();
    this.geo.dispose();
    this.material.dispose();
  }
}
