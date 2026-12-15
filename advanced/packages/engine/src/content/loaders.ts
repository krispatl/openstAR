import { LoadingManager, TextureLoader, AudioLoader, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface Loaders {
  manager: LoadingManager;
  gltf: GLTFLoader;
  texture: TextureLoader;
  audio: AudioLoader;
}

/**
 * three ≥ r17x locates its Draco/Basis decoders via import.meta.url, so bundlers ship them
 * automatically. Pass `decoderPath` only to override (a folder containing `draco/` and `basis/`;
 * `scripts/copy-decoders.mjs` copies them).
 */
export function createLoaders(renderer: WebGLRenderer, decoderPath?: string): Loaders {
  const manager = new LoadingManager();
  const draco = new DRACOLoader(manager);
  const ktx2 = new KTX2Loader(manager);
  if (decoderPath) {
    const base = decoderPath.endsWith('/') ? decoderPath : decoderPath + '/';
    draco.setDecoderPath(base + 'draco/');
    ktx2.setTranscoderPath(base + 'basis/');
  }
  ktx2.detectSupport(renderer);
  const gltf = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  gltf.setCrossOrigin('anonymous');
  const texture = new TextureLoader(manager);
  texture.setCrossOrigin('anonymous');
  const audio = new AudioLoader(manager);
  return { manager, gltf, texture, audio };
}
