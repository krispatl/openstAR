import { loadMindAR } from './mindar';

export interface CompiledTargets {
  /** .mind file bytes */
  data: Uint8Array;
  targets: { width: number; height: number; aspect: number }[];
}

async function toBitmapSource(src: Blob | HTMLImageElement | string): Promise<HTMLImageElement> {
  if (src instanceof HTMLImageElement) {
    if (!src.complete) await src.decode();
    return src;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  img.src = url;
  try {
    await img.decode();
  } finally {
    if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return img;
}

/** downscale so the long edge is ≤ maxSize (MindAR stores greyscale pixels: bigger = bigger file, slower) */
function fit(img: HTMLImageElement, maxSize: number): HTMLCanvasElement | HTMLImageElement {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const k = Math.min(1, maxSize / Math.max(w, h));
  if (k === 1) return img;
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/**
 * Compile target images into one MindAR .mind file, in the browser.
 * Order is preserved: image i becomes target index i.
 */
export async function compileTargets(
  sources: (Blob | HTMLImageElement | string)[],
  opts: { maxSize?: number; onProgress?: (percent: number) => void } = {},
): Promise<CompiledTargets> {
  const { Compiler } = await loadMindAR();
  const imgs = await Promise.all(sources.map(toBitmapSource));
  const fitted = imgs.map((i) => fit(i, opts.maxSize ?? 1024));
  const compiler = new Compiler();
  await compiler.compileImageTargets(fitted as HTMLImageElement[], (p) => opts.onProgress?.(p));
  const out = compiler.exportData();
  const data = out instanceof Uint8Array ? out : new Uint8Array(out);
  return {
    data,
    targets: fitted.map((f) => {
      const width = f instanceof HTMLImageElement ? f.naturalWidth : f.width;
      const height = f instanceof HTMLImageElement ? f.naturalHeight : f.height;
      return { width, height, aspect: height / width };
    }),
  };
}

/** feature-richness heuristic for target images, 0..1 (contrast + edge density) */
export function scoreTargetImage(img: HTMLImageElement | HTMLCanvasElement): number {
  const size = 256;
  const c = document.createElement('canvas');
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const k = size / Math.max(w, h);
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const lum = new Float32Array(c.width * c.height);
  for (let i = 0; i < lum.length; i++) lum[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  let mean = 0;
  for (const v of lum) mean += v;
  mean /= lum.length;
  let varSum = 0;
  let edges = 0;
  for (let y = 1; y < c.height - 1; y++) {
    for (let x = 1; x < c.width - 1; x++) {
      const i = y * c.width + x;
      varSum += (lum[i] - mean) ** 2;
      const gx = lum[i + 1] - lum[i - 1];
      const gy = lum[i + c.width] - lum[i - c.width];
      if (Math.hypot(gx, gy) > 0.12) edges++;
    }
  }
  const n = (c.width - 2) * (c.height - 2);
  const contrast = Math.min(1, Math.sqrt(varSum / n) / 0.25);
  const edgeDensity = Math.min(1, edges / n / 0.18);
  return Math.round((contrast * 0.4 + edgeDensity * 0.6) * 100) / 100;
}
