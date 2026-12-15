import { createServer } from "node:http";
import {
  readFile,
  mkdir,
  writeFile,
  rename,
  readdir,
  unlink,
} from "node:fs/promises";
import { randomUUID, randomBytes, timingSafeEqual } from "node:crypto";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
const data = resolve(process.env.DATA_DIR || "data");
await mkdir(data, { recursive: true });
const token = process.env.ADMIN_TOKEN || randomBytes(24).toString("hex");
if (!process.env.ADMIN_TOKEN)
  await writeFile(join(data, "session-key"), token, { mode: 0o600 });
const types = {
  html: "text/html",
  css: "text/css",
  js: "application/javascript",
  txt: "text/plain",
  json: "application/json",
  jpg: "image/jpeg",
  png: "image/png",
  glb: "model/gltf-binary",
  zip: "application/zip",
};
const assets = [
  "target.jpg",
  "art.glb",
  "luma.png",
  "project.json",
  "manifest.json",
  "print.json",
];
const runtime = [
  "engine/xr.js",
  "engine/xr-tracking.js",
  "player.js",
  "licenses.txt",
];
const valid = /^[a-z0-9][a-z0-9-]{0,59}$/;
const active = async (slug) =>
  JSON.parse(await readFile(join(data, slug, "live.json"), "utf8"));
const server = createServer(async (req, res) => {
  const send = (code, message, type = "text/plain") => {
    res.writeHead(code, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(message);
  };
  const json = (o) => send(200, JSON.stringify(o), types.json);
  try {
    const path = new URL(req.url, "http://localhost").pathname.slice(1);
    if (path === "api/studio") return json({ publisher: true });
    if (path.startsWith("api/projects/")) {
      const key = Buffer.from(req.headers.authorization || ""),
        expected = Buffer.from("Bearer " + token);
      if (key.length !== expected.length || !timingSafeEqual(key, expected))
        return send(401, "Check the publisher key.");
      const slug = path.slice(13);
      if (!valid.test(slug))
        return send(400, "Use a short lowercase URL slug.");
      const base = join(data, slug);
      if (req.method === "DELETE") {
        await unlink(join(base, "live.json"));
        return json({ live: false });
      }
      if (req.method !== "PUT") return send(405, "Use PUT or DELETE");
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 160000000)
          return send(413, "Maximum upload 160 MB");
        chunks.push(chunk);
      }
      let total = 0;
      const files = unzipSync(Buffer.concat(chunks), {
        filter: (f) => {
          if (!assets.includes(f.name)) return false;
          if ((total += f.originalSize) > 160000000)
            throw Error("Large project");
          return true;
        },
      });
      const p = JSON.parse(new TextDecoder().decode(files["project.json"]));
      if (
        p.format !== 1 ||
        p.target?.imagePath !== "luma.png" ||
        !files["target.jpg"] ||
        !files["luma.png"] ||
        (p.custom && !files["art.glb"])
      )
        return send(400, "Invalid scene");
      const id = randomUUID(),
        dir = join(base, id);
      await mkdir(dir, { recursive: true });
      for (const [name, bytes] of Object.entries(files))
        await writeFile(join(dir, name), bytes);
      await writeFile(
        join(base, id + ".tmp"),
        JSON.stringify({ id, title: p.title }),
      );
      await rename(join(base, id + ".tmp"), join(base, "live.json"));
      return json({ url: "/show/" + slug + "/" });
    }
    if (req.method !== "GET" && req.method !== "HEAD")
      return send(405, "Read only");
    const match = path.match(/^show\/([a-z0-9-]+)\/(.*)$/);
    let file = path || "index.html",
      dir = "dist";
    if (match) {
      const { id } = await active(match[1]);
      file = match[2] || "player.html";
      if (assets.includes(file)) dir = join(data, match[1], id);
      else if (!runtime.includes(file) && file !== "player.html")
        return send(404, "Missing file");
    } else if (
      ![
        ...runtime,
        "editor.js",
        "style.css",
        "index.html",
        "player.html",
      ].includes(file)
    )
      return send(404, "Missing file");
    send(200, await readFile(join(dir, file)), types[file.split(".").pop()]);
  } catch (e) {
    send(
      e.code === "ENOENT" ? 404 : 400,
      e.code === "ENOENT" ? "Not published" : "Unable to process project",
    );
  }
});
server.listen(
  Number(process.env.PORT || 4180),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log(
      "openstAR publisher on port " +
        server.address().port +
        (process.env.ADMIN_TOKEN
          ? ""
          : " — key in " + join(data, "session-key")),
    ),
);
