import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function light(scene) {
  scene.add(new T.HemisphereLight(0xfffaff, 0x8990dd, 2));
  const sun = new T.DirectionalLight(0xfff4df, 2.4);
  sun.position.set(3, 5, 4);
  scene.add(sun);
}
export async function artwork(bytes) {
  const root = new T.Group(),
    pivot = new T.Group();
  root.add(pivot);
  let model, mixer;
  if (bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== 0x46546c67)
      throw Error("Choose a binary GLB file.");
    const meta = JSON.parse(
      new TextDecoder().decode(
        bytes.subarray(20, 20 + view.getUint32(12, true)),
      ),
    );
    if (
      [...(meta.buffers || []), ...(meta.images || [])].some(
        (item) => item.uri && !item.uri.startsWith("data:"),
      )
    )
      throw Error("Embed textures and buffers in your GLB.");
    const manager = new T.LoadingManager();
    manager.setURLModifier((url) => {
      if (!/^(blob:|data:)/.test(url)) throw Error("External asset blocked");
      return url;
    });
    const gltf = await new GLTFLoader(manager).parseAsync(
      bytes.slice().buffer,
      "",
    );
    model = gltf.scene;
    if (gltf.animations.length) {
      mixer = new T.AnimationMixer(model);
      mixer.clipAction(gltf.animations[0]).play();
    }
  } else {
    model = new T.Mesh(
      new T.TorusKnotGeometry(1, 0.31, 240, 32, 2, 3),
      new T.MeshStandardMaterial({
        color: 0xff552c,
        roughness: 0.27,
        metalness: 0.18,
      }),
    );
  }
  const box = new T.Box3().setFromObject(model);
  const extent = Math.max(...box.getSize(new T.Vector3()).toArray());
  if (!Number.isFinite(extent) || extent <= 0)
    throw Error("No visible model in this file.");
  const fit = new T.Group();
  fit.add(model);
  fit.position
    .copy(box.getCenter(new T.Vector3()))
    .negate()
    .divideScalar(extent);
  fit.scale.setScalar(1 / extent);
  pivot.add(fit);
  return {
    root,
    update(p, dt) {
      root.position.set(p.x, p.y, p.z);
      root.scale.setScalar(p.size);
      root.rotation.set(...[p.tilt, p.turn, p.roll].map(T.MathUtils.degToRad));
      if (p.play) mixer?.update(dt);
      pivot.rotation.y = p.spin ? pivot.rotation.y + dt * 0.55 : 0;
    },
    dispose() {
      model.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [o.material].flat())
          if (m) {
            for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
            m.dispose();
          }
      });
    },
  };
}
