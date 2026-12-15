import { build, context } from "esbuild";
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("dist/engine", { recursive: true });
for (const file of ["xr.js", "xr-tracking.js"])
  copyFileSync(
    "node_modules/@8thwall/engine/dist/" + file,
    "dist/engine/" + file,
  );
for (const file of ["index.html", "player.html", "style.css"])
  copyFileSync(file, "dist/" + file);
writeFileSync(
  "dist/licenses.txt",
  [
    "./",
    "node_modules/three/",
    "node_modules/@8thwall/engine/",
    "node_modules/fflate/",
    "node_modules/qrcode/",
  ]
    .map((path) => path + "\n" + readFileSync(path + "LICENSE", "utf8"))
    .join("\n\n"),
);
const opts = {
  entryPoints: ["editor.js", "player.js"],
  bundle: true,
  outdir: "dist",
  minify: true,
  legalComments: "inline",
};
if (process.argv.includes("--serve")) {
  const server = await context(opts);
  await server.watch();
  console.log(
    await server.serve({ servedir: "dist", host: "127.0.0.1", port: 4173 }),
  );
} else await build(opts);
