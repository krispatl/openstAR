import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
test("publisher protects writes, serves trusted player files, replaces and unpublishes", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "openstar-"));
  const child = spawn(process.execPath, ["publish.mjs"], {
    env: {
      ...process.env,
      PORT: "0",
      HOST: "127.0.0.1",
      DATA_DIR: dir,
      ADMIN_TOKEN: "test-only",
    },
  });
  t.after(async () => {
    child.kill();
    await once(child, "exit");
    await rm(dir, { recursive: true, force: true });
  });
  const base =
    "http://127.0.0.1:" +
    String((await once(child.stdout, "data"))[0]).match(/port (\d+)/)[1];
  const url = base + "/api/projects/demo",
    site = base + "/show/demo/";
  const headers = { Authorization: "Bearer test-only" };
  assert.equal((await fetch(url, { method: "PUT" })).status, 401);
  for (const title of ["First", "Second"]) {
    const body = zipSync({
      "project.json": strToU8(
        JSON.stringify({ format: 1, title, target: { imagePath: "luma.png" } }),
      ),
      "target.jpg": new Uint8Array(1),
      "luma.png": new Uint8Array(1),
      "player.js": strToU8("untrusted"),
    });
    assert.equal(
      (await fetch(url, { method: "PUT", headers, body })).status,
      200,
    );
    assert.equal(
      (await (await fetch(site + "project.json")).json()).title,
      title,
    );
    assert.match(await (await fetch(site)).text(), /player.js/);
    assert.notEqual(
      await (await fetch(site + "player.js")).text(),
      "untrusted",
    );
  }
  assert.equal((await fetch(url, { method: "DELETE", headers })).status, 200);
  assert.equal((await fetch(site)).status, 404);
});
