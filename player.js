import * as T from "three";
import { artwork, light } from "./scene.js";
const $ = (s) => document.querySelector(s);
const button = $("button"),
  panel = $("main"),
  hint = $("aside");
function fail(e) {
  console.error(e);
  panel.hidden = false;
  $("p").textContent =
    "Open in Safari or Chrome over HTTPS and allow camera access. " +
    (e?.message || "");
  button.disabled = false;
  button.textContent = "Try again";
  button.onclick = () => location.reload();
}
async function start() {
  window.THREE = T;
  const read = async (path) => {
    const res = await fetch(path);
    if (!res.ok) throw Error("Missing " + path);
    return res;
  };
  const p = await (await read("project.json")).json();
  document.title = $("h1").textContent = p.title;
  const art = await artwork(
    p.custom
      ? new Uint8Array(await (await read("art.glb")).arrayBuffer())
      : null,
  );
  await XR8.loadChunk("slam");
  XR8.XrController.configure({
    disableWorldTracking: true,
    imageTargetData: [p.target],
  });
  const anchor = new T.Group();
  anchor.visible = false;
  anchor.add(art.root);
  function pose({ detail: d }) {
    anchor.position.copy(d.position);
    anchor.quaternion.copy(d.rotation);
    anchor.scale.setScalar(d.scale);
    anchor.visible = true;
    hint.hidden = true;
  }
  const clock = new T.Clock();
  XR8.addCameraPipelineModules([
    XR8.GlTextureRenderer.pipelineModule(),
    XR8.FullWindowCanvas.pipelineModule(),
    XR8.Threejs.pipelineModule(),
    XR8.XrController.pipelineModule(),
    {
      name: "exhibition",
      onStart() {
        const { scene } = XR8.Threejs.xrScene();
        light(scene);
        scene.add(anchor);
        panel.hidden = true;
        hint.hidden = anchor.visible;
      },
      onUpdate() {
        art.update(p, Math.min(0.1, clock.getDelta()));
      },
      onException: fail,
      onCameraStatusChange: ({ status }) => {
        if (status === "failed") fail(Error("Camera unavailable."));
      },
      listeners: [
        { event: "reality.imagefound", process: pose },
        { event: "reality.imageupdated", process: pose },
        {
          event: "reality.imagelost",
          process: () => {
            anchor.visible = false;
            hint.hidden = false;
          },
        },
      ],
    },
  ]);
  button.textContent = "Start AR";
  button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    button.textContent = "Opening camera…";
    try {
      await XR8.run({
        allowedDevices: XR8.XrConfig.device().ANY,
        canvas: $("canvas"),
      });
    } catch (e) {
      fail(e);
    }
  };
}
start().catch(fail);
