// Type surface for the vendored MindAR image-tracking bundle (mind-ar@1.2.5, MIT).
// Vendored as prebuilt ES modules so installs never touch node-canvas.
declare module '*/vendor/mindar/mindar-image.prod.js' {
  export interface MindARUpdate {
    type: 'updateMatrix' | 'processDone';
    targetIndex?: number;
    worldMatrix?: number[] | null;
  }
  export interface ControllerOptions {
    inputWidth: number;
    inputHeight: number;
    onUpdate?: (data: MindARUpdate) => void;
    debugMode?: boolean;
    maxTrack?: number;
    warmupTolerance?: number | null;
    missTolerance?: number | null;
    filterMinCF?: number | null;
    filterBeta?: number | null;
  }
  export class Controller {
    constructor(opts: ControllerOptions);
    inputWidth: number;
    inputHeight: number;
    addImageTargets(url: string): Promise<{ dimensions: [number, number][] }>;
    addImageTargetsFromBuffer(buf: ArrayBuffer): { dimensions: [number, number][] };
    dummyRun(input: HTMLVideoElement): void;
    processVideo(input: HTMLVideoElement): void;
    stopProcessVideo(): void;
    getProjectionMatrix(): number[];
    dispose(): void;
  }
  export class Compiler {
    compileImageTargets(
      images: (HTMLImageElement | HTMLCanvasElement | ImageBitmap)[],
      progress: (percent: number) => void,
    ): Promise<unknown[]>;
    exportData(): ArrayBuffer | Uint8Array;
    importData(buf: ArrayBuffer): unknown[];
  }
}
