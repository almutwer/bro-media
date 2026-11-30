import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, zipSync, strToU8 } from "fflate";
import {
  createSourceArchive,
  verifySourceArchive,
} from "../scripts/archive-lib.mjs";

test("source ZIP contains the complete desktop project and verifies every file without leaking data", async () => {
  const outputDir = await mkdtemp(path.join(tmpdir(), "promedia-zip-"));
  try {
    const result = await createSourceArchive(process.cwd(), outputDir);
    const bytes = await readFile(result.output);
    const manifest = verifySourceArchive(bytes);
    const entries = unzipSync(bytes);
    for (const file of [
      "desktop/main.cjs",
      "desktop/config.cjs",
      "desktop/assets/icon.ico",
      "electron-builder.base.yml",
      "electron-builder.compat.yml",
      "electron-builder.app.yml",
      "scripts/build-app.mjs",
      "desktop/network.cjs",
      "desktop/network-preload.cjs",
      "desktop/network.html",
      "desktop/network-ui.js",
      "desktop/network.css",
      "desktop/assets/network-arabic.woff2",
      "scripts/app-build-lib.mjs",
      "dist/index.html",
      "server.js",
      "auth.js",
      "prototype.html",
      "scripts/preview-prototype.mjs",
      "src/App.jsx",
      "src/Dashboard.jsx",
      "src/app.css",
      "package-lock.json",
      "tests/fixtures/pharmacy-packaging.json",
      "tests/pharmacy-packaging.test.js",
      "ELECTRON-SETUP.md",
      "BUILD-WINDOWS.cmd",
    ]) {
      assert.ok(manifest.files[file], file);
    }
    for (const removed of [
      "commerce.js",
      "workflow.js",
      "employees.js",
      "modules.js",
      "src/Operations.jsx",
      "src/Commerce.jsx",
      "src/Employees.jsx",
    ])
      assert.equal(manifest.files[removed], undefined, removed);
    assert.equal(manifest.files["electron-builder.yml"], undefined);
    assert.equal(manifest.files["scripts/build-desktop.mjs"], undefined);
    assert.ok(
      Object.keys(manifest.files).some((file) =>
        file.startsWith("dist/assets/"),
      ),
    );
    assert.equal(result.files, Object.keys(manifest.files).length + 1);
    assert.ok(bytes.length > 100000);
    assert.ok(
      Object.keys(entries).every((name) =>
        name.startsWith(manifest.name + "/"),
      ),
    );
    assert.ok(
      Object.keys(entries).every(
        (name) =>
          !/(^|\/)(node_modules|data|data-company|\.git|\.arena|release|artifacts)(\/|$)|\.sqlite|(^|\/)\.env(?:\.|$)/.test(
            name,
          ),
      ),
    );
    entries[`${manifest.name}/server.js`] = strToU8("tampered");
    assert.throws(
      () => verifySourceArchive(zipSync(entries)),
      /verification failed/,
    );
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});
