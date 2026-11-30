import { authenticatedFetch } from "./auth-helper.js";
const authorizedFetch = authenticatedFetch();
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../server.js";

test("Electron-style imports start an explicit server and preserve data across clean shutdowns", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "promedia-embedded-"));
  let instance;
  const previousCwd = process.cwd();
  try {
    // A packaged desktop app is often started with a completely unrelated CWD.
    process.chdir(directory);
    instance = await startServer({
      port: 0,
      host: "127.0.0.1",
      dataDir: path.join(directory, "data"),
      seedDemo: false,
      dev: false,
    });
    const response = await authorizedFetch(instance.url, {
      headers: { connection: "close" },
    });
    assert.equal(response.status, 200);
    const root = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
    );
    const expected = await readFile(
      path.join(root, "dist", "index.html"),
      "utf8",
    );
    assert.equal(await response.text(), expected);
    await authorizedFetch.login(instance.url);
    let data = await authorizedFetch(instance.url + "/api/data", {
      headers: { connection: "close" },
    }).then((r) => r.json());
    assert.equal(data.orders.length, 0);
    assert.equal(data.settings.demo, "false");
    const created = await authorizedFetch(instance.url + "/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json", connection: "close" },
      body: JSON.stringify({ name: "عميل سطح المكتب" }),
    });
    assert.equal(created.status, 201);
    await created.json();
    const port = instance.port;
    const closing = instance.close();
    assert.equal(instance.close(), closing);
    await closing;
    instance = await startServer({
      port,
      host: "127.0.0.1",
      dataDir: path.join(directory, "data"),
      seedDemo: false,
      dev: false,
    });
    data = await authorizedFetch(instance.url + "/api/data", {
      headers: { connection: "close" },
    }).then((r) => r.json());
    assert.equal(data.customers.length, 1);
    assert.equal(data.customers[0].name, "عميل سطح المكتب");
    assert.deepEqual(
      (await readdir(path.join(directory, "data"))).filter((f) =>
        f.endsWith(".sqlite"),
      ),
      ["bromedia.sqlite"],
    );
    await assert.rejects(
      startServer({
        port,
        host: "127.0.0.1",
        dataDir: path.join(directory, "other-data"),
        seedDemo: false,
        dev: false,
      }),
      { code: "EADDRINUSE" },
    );
  } finally {
    process.chdir(previousCwd);
    if (instance) await instance.close();
    await rm(directory, { recursive: true, force: true });
  }
});
