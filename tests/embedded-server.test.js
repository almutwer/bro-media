import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../server.js";
import { authenticatedFetch } from "./auth-helper.js";

test("Electron-style explicit startup works outside project CWD and preserves accounts across clean shutdowns", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "promedia-embedded-"));
  const request = authenticatedFetch();
  let instance;
  const previousCwd = process.cwd();
  try {
    process.chdir(directory);
    const options = {
      port: 0,
      host: "127.0.0.1",
      dataDir: path.join(directory, "data"),
      dev: false,
    };
    instance = await startServer(options);
    const response = await fetch(instance.url, {
      headers: { connection: "close" },
    });
    assert.equal(response.status, 200);
    const root = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
    );
    assert.equal(
      await response.text(),
      await readFile(path.join(root, "dist/index.html"), "utf8"),
    );
    await request.login(instance.url);
    const before = await request(instance.url + "/api/auth/session", {
      headers: { connection: "close" },
    }).then((r) => r.json());
    const port = instance.port;
    const closing = instance.close();
    assert.equal(instance.close(), closing);
    await closing;
    instance = await startServer({ ...options, port });
    assert.deepEqual(
      await request(instance.url + "/api/auth/session", {
        headers: { connection: "close" },
      }).then((r) => r.json()),
      before,
    );
    assert.deepEqual(
      await request(instance.url + "/api/dashboard").then((r) => r.json()),
      { stage: "foundation", widgets: [] },
    );
    assert.deepEqual(
      (await readdir(options.dataDir)).filter((f) => f.endsWith(".sqlite")),
      ["bromedia.sqlite"],
    );
    await assert.rejects(
      startServer({
        ...options,
        port,
        dataDir: path.join(directory, "other-data"),
      }),
      { code: "EADDRINUSE" },
    );
  } finally {
    process.chdir(previousCwd);
    if (instance) await instance.close();
    await rm(directory, { recursive: true, force: true });
  }
});
