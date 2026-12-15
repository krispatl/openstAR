import * as T from "three";
import QRCode from "qrcode";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { artwork, light } from "./scene.js";
const $ = (id) => document.getElementById(id);
const space = $("space"),
  renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
space.append(renderer.domElement);
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
light(scene);
const print = document.createElement("canvas");
print.width = 960;
print.height = 1280;
const ctx = print.getContext("2d");
const texture = new T.CanvasTexture(print);
texture.colorSpace = T.SRGBColorSpace;
const plane = new T.Mesh(
  new T.PlaneGeometry(0.75, 1),
  new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide }),
);
scene.add(plane);
function sample() {
  ctx.fillStyle = "#19214b";
  ctx.fillRect(0, 0, 960, 1280);
  let seed = 812;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 270; i++) {
    ctx.fillStyle = ["#fff5dc", "#ff9965", "#bbbaff", "#c0f491"][i % 4];
    ctx.beginPath();
    ctx.arc(random() * 960, random() * 1280, 2 + random() ** 5 * 23, 0, 7);
    ctx.fill();
  }
  ctx.strokeStyle = "#eee6ff";
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.ellipse(477, 612, 200 + i * 15, 490, i * 0.14, 0, 7);
    ctx.stroke();
  }
  ctx.fillStyle = "#faf1d5";
  ctx.font = "bold 92px Arial";
  ctx.fillText("SOLAR", 50, 125);
  ctx.fillText("KNOT", 630, 1210);
  ctx.font = "30px monospace";
  ctx.fillText("C / 01     ✳", 50, 1190);
}
let jpeg,
  bytes,
  art,
  side = false;
function refresh() {
  texture.needsUpdate = true;
  $("thumb").src = print.toDataURL("image/jpeg", 0.95);
  jpeg = Uint8Array.from(atob($("thumb").src.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
}
sample();
refresh();
const fields = [
  ["x", "Right", -1, 1, 0],
  ["y", "Up", -1, 1, 0],
  ["z", "Lift", -1, 1, 0.22],
  ["size", "Size", 0.02, 2, 0.65],
  ["tilt", "Tilt", -180, 180, 0],
  ["turn", "Turn", -180, 180, 0],
  ["roll", "Roll", -180, 180, 0],
];
const p = {};
function change(k, v) {
  const input = $(k);
  input.value = v;
  p[k] = input.valueAsNumber;
  $(k + "Value").value = p[k] + (input.step === "1" ? "°" : "");
}
for (const [k, name, min, max, value] of fields) {
  const label = document.createElement("label");
  label.innerHTML =
    name +
    '<input type="range" id="' +
    k +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    (max === 180 ? 1 : 0.01) +
    '"><output id="' +
    k +
    'Value"></output>';
  $("controls").append(label);
  $(k).oninput = (e) => change(k, e.target.value);
  change(k, value);
}
$("reset").onclick = () => fields.forEach(([k, , , , v]) => change(k, v));
function resize() {
  const w = space.clientWidth,
    h = space.clientHeight,
    a = w / h;
  const half = Math.max(0.65, 0.5 / a);
  renderer.setSize(w, h);
  Object.assign(camera, {
    top: half,
    bottom: -half,
    left: -half * a,
    right: half * a,
  });
  camera.position.set(side ? 3 : 0, 0, side ? 1.8 : 4);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(space);
$("view").onclick = () => {
  side = !side;
  $("view").textContent = side ? "Front view" : "Side view";
  resize();
};
const pointers = new Map();
function spacing() {
  const [a, b] = pointers.values();
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
space.onpointerdown = (e) => {
  space.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
};
space.onlostpointercapture =
  space.onpointercancel =
  space.onpointerup =
    (e) => pointers.delete(e.pointerId);
space.onpointermove = (e) => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  const d = pointers.size === 2 ? spacing() : 0;
  pointers.set(e.pointerId, e);
  if (d > 0) change("size", (p.size * spacing()) / d);
  else {
    const factor = (2 * camera.top) / space.clientHeight;
    const dx = (e.clientX - last.clientX) * factor;
    if (side) change("z", p.z - dx / Math.sin(camera.rotation.y));
    else change("x", p.x + dx);
    change("y", p.y - (e.clientY - last.clientY) * factor);
  }
};
space.onwheel = (e) => {
  e.preventDefault();
  change("size", p.size * Math.exp(-e.deltaY * 0.001));
};
const clock = new T.Clock();
renderer.setAnimationLoop(() => {
  p.spin = $("spin").checked;
  p.play = $("play").checked;
  art?.update(p, Math.min(0.1, clock.getDelta()));
  renderer.render(scene, camera);
});
function swap(next, data, name) {
  if (art) {
    scene.remove(art.root);
    art.dispose();
  }
  art = next;
  bytes = data;
  scene.add(art.root);
  $("label").textContent = name;
}
function download(data, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data]));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
$("print").onclick = () => download(jpeg, "target.jpg");
async function task(fn) {
  const controls = [
    "export",
    "pick",
    "model",
    "open",
    "publish",
    "unpublish",
    "qr",
  ].map($);
  controls.forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    $("status").textContent = e.message;
  } finally {
    controls.forEach((b) => (b.disabled = false));
  }
}
function choose(id, accept, fn) {
  $(id).onclick = () => {
    const input = $("file");
    input.value = "";
    input.accept = accept;
    input.onchange = () => {
      if (input.files.length) task(() => fn(input.files[0]));
    };
    input.click();
  };
}
function draw(img) {
  const scale = Math.max(960 / img.width, 1280 / img.height);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 960, 1280);
  ctx.drawImage(
    img,
    (960 - img.width * scale) / 2,
    (1280 - img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  );
  img.close();
  refresh();
}
choose("pick", "image/jpeg,image/png", async (file) => {
  const img = await createImageBitmap(file);
  if (img.width < 480 || img.height < 640)
    throw Error("Use an image at least 480 × 640 pixels.");
  draw(img);
  $("status").textContent =
    "Use Save print for the exact crop. Detailed images with varied shapes track best.";
});
choose("model", ".glb", async (file) => {
  if (file.size >= 150000000) throw Error("Use a GLB smaller than 150 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  swap(await artwork(data), data, file.name);
  $("status").textContent =
    "Model fitted. Adjust the placement over the print.";
});
choose("open", ".zip", async (file) => {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) =>
      ["project.json", "target.jpg", "art.glb"].includes(f.name) &&
      f.originalSize < 150000000,
  });
  const q = JSON.parse(strFromU8(files["project.json"]));
  if (
    q.format !== 1 ||
    !fields.every(([k]) => Number.isFinite(q[k])) ||
    !files["target.jpg"] ||
    (q.custom && !files["art.glb"])
  )
    throw Error("Choose an openstAR project ZIP.");
  const img = await createImageBitmap(new Blob([files["target.jpg"]]));
  const data = q.custom ? files["art.glb"] : null;
  swap(await artwork(data), data, data ? "Imported GLB" : "Solar knot");
  draw(img);
  jpeg = files["target.jpg"];
  $("title").value = q.title;
  fields.forEach(([k]) => change(k, q[k]));
  for (const k of ["spin", "play"]) $(k).checked = q[k];
  $("status").textContent = "Project reopened.";
});
if (location.pathname === "/studio/quick/index.html")
  $("advanced").hidden = false;
if (location.pathname === "/" || location.pathname === "/index.html")
  fetch("./api/studio")
    .then((r) => r.json())
    .then((r) => {
      $("publisher").hidden = !r.publisher;
    })
    .catch(() => {});
async function qr() {
  const url = new URL($("url").value);
  if (!["https:", "http:"].includes(url.protocol))
    throw Error("Enter a website address.");
  const image = await QRCode.toDataURL(url.href, { width: 1024, margin: 4 });
  $("card").href = $("card").querySelector("img").src = image;
  $("card").hidden = false;
  $("status").textContent =
    url.hostname === "127.0.0.1" || url.hostname === "localhost"
      ? "Local preview only. Use public HTTPS for phone access."
      : "Scan to open the website. Use the separate print for tracking.";
}
$("url").oninput = () => {
  $("card").hidden = true;
};
$("qr").onclick = () => task(qr);
async function publish(body) {
  const slug = $("slug").value.trim();
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(slug))
    throw Error("Choose a lowercase URL slug.");
  if (
    !confirm(
      (body ? "Publish or replace " : "Unpublish ") + "/show/" + slug + "/?",
    )
  )
    return;
  const response = await fetch("./api/projects/" + slug, {
    method: body ? "PUT" : "DELETE",
    headers: { Authorization: "Bearer " + $("key").value },
    body,
  });
  if (!response.ok) throw Error(await response.text());
  $("card").hidden = true;
  $("url").value = "";
  if (!body) {
    $("status").textContent = "Site unpublished.";
    return;
  }
  $("url").value = new URL((await response.json()).url, location.origin).href;
  await qr();
}
$("unpublish").onclick = () => task(() => publish());
$("publish").onclick = () => pack(true);
$("export").onclick = () => pack(false);
const pack = (online) =>
  task(async () => {
    $("status").textContent = "Packing the website…";
    const files = {};
    await Promise.all(
      [
        "engine/xr.js",
        "engine/xr-tracking.js",
        "player.js",
        "player.html",
        "licenses.txt",
      ].map(async (path) => {
        const res = await fetch(path);
        if (!res.ok) throw Error("Could not load " + path);
        files[path === "player.html" ? "index.html" : path] = new Uint8Array(
          await res.arrayBuffer(),
        );
      }),
    );
    const gray = document.createElement("canvas");
    gray.width = 480;
    gray.height = 640;
    const g = gray.getContext("2d");
    g.filter = "grayscale(100%)";
    g.drawImage(print, 0, 0, 480, 640);
    files["luma.png"] = new Uint8Array(
      await (
        await new Promise((resolve) => gray.toBlob(resolve))
      ).arrayBuffer(),
    );
    files["target.jpg"] = jpeg;
    if (bytes) files["art.glb"] = bytes;
    const target = {
      name: "print",
      type: "PLANAR",
      imagePath: "luma.png",
      metadata: null,
      properties: {
        width: 960,
        height: 1280,
        originalWidth: 960,
        originalHeight: 1280,
        left: 0,
        top: 0,
        isRotated: false,
      },
      resources: {
        originalImage: "target.jpg",
        croppedImage: "target.jpg",
        thumbnailImage: "target.jpg",
        luminanceImage: "luma.png",
      },
      created: Date.now(),
      updated: Date.now(),
    };
    const title = $("title").value.trim() || "Untitled";
    // The studio uses print width as its unit. Preserve the normalized model pivot.
    const fit = art.root.children[0].children[0];
    if (!bytes) {
      files["art.glb"] = new Uint8Array(
        await new GLTFExporter().parseAsync(fit.children[0], { binary: true }),
      );
    }
    files["manifest.json"] = strToU8(
      JSON.stringify(
        {
          version: 1,
          title,
          tracking: {
            provider: "8thwall",
            engineSrc: "engine/xr.js",
            imageTargetData: ["print.json"],
          },
          targets: [
            {
              id: "print",
              image: "target.jpg",
              aspect: 4 / 3,
              content: [
                {
                  id: "placement",
                  type: "group",
                  name: "Placement",
                  transform: {
                    position: [p.x, p.y, p.z].map((n) => n / 0.75),
                    rotation: [p.tilt, p.turn, p.roll],
                    scale: p.size / 0.75,
                  },
                  behaviors: $("spin").checked
                    ? [{ type: "spin", speed: 31.51 }]
                    : [],
                },
                {
                  id: "art",
                  parent: "placement",
                  type: "model",
                  name: title,
                  src: "art.glb",
                  animation: { autoplay: $("play").checked },
                  transform: {
                    position: fit.position.toArray(),
                    scale: fit.scale.x,
                  },
                },
              ],
            },
          ],
        },
        null,
        2,
      ),
    );
    files["print.json"] = strToU8(JSON.stringify(target));
    files["project.json"] = strToU8(
      JSON.stringify(
        {
          ...p,
          spin: $("spin").checked,
          play: $("play").checked,
          title,
          custom: !!bytes,
          target,
          format: 1,
        },
        null,
        2,
      ),
    );
    const zip = zipSync(files, { level: 1 });
    if (online) return publish(zip);
    download(zip, (title.replace(/[^a-z0-9]+/gi, "-") || "art") + ".zip");
    $("status").textContent =
      "ZIP ready. Upload the extracted files to an HTTPS host. Keep this ZIP to edit again.";
  });
task(async () => {
  art = await artwork();
  scene.add(art.root);
});
