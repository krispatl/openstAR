import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Tracker, TrackerContext } from './types';
import {compilePrint} from './print';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    XR8?: any;
  }
}

interface ImageDetail {
  name: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
  scale: number;
  scaledWidth?: number;
  scaledHeight?: number;
}

function loadScript(src: string): Promise<void> {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error(`Could not load 8th Wall engine from ${src}`));
    document.head.appendChild(s);
  });
}

function waitForXR8(timeout = 20000): Promise<any> {
  if (window.XR8) return Promise.resolve(window.XR8);
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('8th Wall engine did not load (XR8 missing).')), timeout);
    window.addEventListener(
      'xrloaded',
      () => {
        clearTimeout(t);
        res(window.XR8);
      },
      { once: true },
    );
  });
}

/**
 * Image targets through the self-hosted 8th Wall engine (XR8).
 *
 * XR8 draws the camera feed on its own canvas in the background layer and reports camera pose,
 * intrinsics and image target poses; Tether renders content on its own transparent canvas above.
 * This keeps the content pipeline identical to the MindAR path.
 *
 * Status: written against the documented XR8 pipeline-module API (reality.image* events,
 * processCpuResult.reality). Not device-tested inside this repo — check pose orientation with the
 * debug target overlay (?debug=1) and use tracking.poseRotationFix if your build differs.
 */
export class EighthWallTracker implements Tracker {
  readonly kind = '8thwall';
  private ctx!: TrackerContext;
  private canvas!: HTMLCanvasElement;
  private XR8: any;
  private byName = new Map<string, number>();
  private fix = new Quaternion();
  private visible = new Set<number>();
  private imageTargetData: unknown[] = [];

  async init(ctx: TrackerContext) {
    this.ctx = ctx;
    const t = ctx.manifest.tracking;
    ctx.status('loading', '8th Wall engine');
    if (!window.XR8) await loadScript(t.engineSrc ? ctx.resolveUrl(t.engineSrc) : new URL('./_tether/engine/xr.js',document.baseURI).href);
    this.XR8 = await waitForXR8();
    await this.XR8.loadChunk('slam');
    this.imageTargetData = t.imageTargetData.length ? await Promise.all(
      t.imageTargetData.map(async u => {
        const data=await (await fetch(ctx.resolveUrl(u))).json();
        data.imagePath=ctx.resolveUrl(data.imagePath);
        return data;
      }),
    ) : await Promise.all(ctx.targets.map(compilePrint));
    ctx.targets.forEach((tg) => this.byName.set(tg.providerName, tg.index));
    const [x, y, z] = t.poseRotationFix;
    this.fix.setFromEuler(new Euler((x * Math.PI) / 180, (y * Math.PI) / 180, (z * Math.PI) / 180));
    const c = document.createElement('canvas');
    c.className = 'tether-xr8-canvas';
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    ctx.background.appendChild(c);
    this.canvas = c;
  }

  async start() {
    const XR8 = this.XR8;
    const ctx = this.ctx;
    ctx.status('starting');
    const cam = ctx.camera;
    const m = new Matrix4();
    const onImage = (detail: ImageDetail, found: boolean) => {
      const i = this.byName.get(detail.name);
      if (i === undefined) return;
      if (!found) {
        this.visible.delete(i);
        ctx.pose(i, null);
        return;
      }
      this.visible.add(i);
      const s = detail.scale * (detail.scaledWidth ?? 1/ctx.targets[i].aspect);
      const q = new Quaternion(detail.rotation.x, detail.rotation.y, detail.rotation.z, detail.rotation.w).multiply(this.fix);
      m.compose(new Vector3(detail.position.x, detail.position.y, detail.position.z), q, new Vector3(s, s, s));
      ctx.pose(i, m);
    };
    const projection = ({canvasWidth,canvasHeight}:any) => XR8.XrController.updateCameraProjectionMatrix({
      cam:{pixelRectWidth:canvasWidth || this.canvas.width,pixelRectHeight:canvasHeight || this.canvas.height,nearClipPlane:cam.near,farClipPlane:cam.far},
      origin:{x:0,y:0,z:0},facing:{x:0,y:0,z:0,w:1}
    });
    const tether = {
      onAttach:projection,
      onCanvasSizeChange:projection,
      name: 'tether',
      onStart: () => ctx.status('scanning'),
      onUpdate: ({ processCpuResult }: any) => {
        const r = processCpuResult?.reality;
        if (!r) return;
        if (r.intrinsics && Number.isFinite(r.intrinsics[0])) {
          cam.projectionMatrix.fromArray(r.intrinsics);
          cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        }
        if (r.position) cam.position.set(r.position.x, r.position.y, r.position.z);
        if (r.rotation) cam.quaternion.set(r.rotation.x, r.rotation.y, r.rotation.z, r.rotation.w);
        cam.updateMatrixWorld(true);
      },
      onCameraStatusChange: ({ status }: any) => {
        if (status === 'failed') ctx.status('error', 'camera');
      },
      listeners: [
        { event: 'reality.imagefound', process: ({ detail }: any) => onImage(detail, true) },
        { event: 'reality.imageupdated', process: ({ detail }: any) => onImage(detail, true) },
        { event: 'reality.imagelost', process: ({ detail }: any) => onImage(detail, false) },
      ],
    };
    XR8.XrController.configure({ imageTargetData: this.imageTargetData, disableWorldTracking: true });
    XR8.addCameraPipelineModules([XR8.GlTextureRenderer.pipelineModule(), XR8.XrController.pipelineModule(), tether]);
    this.resize(ctx.container.clientWidth, ctx.container.clientHeight);
    XR8.run({ canvas: this.canvas, allowedDevices: XR8.XrConfig?.device?.().ANY });
  }

  // XR8 owns the projection; keep the camera matrices it gives us.
  update() {
    this.ctx.camera.matrixWorldNeedsUpdate = true;
  }

  resize(width: number, height: number) {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
  }

  stop() {
    try {
      this.XR8?.stop();
      this.XR8?.clearCameraPipelineModules();
    } catch {
      /* not running */
    }
    for (const i of this.visible) this.ctx.pose(i, null);
    this.visible.clear();
    this.ctx?.status('stopped');
  }

  dispose() {
    this.stop();
    this.canvas?.remove();
  }
}
