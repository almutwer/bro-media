import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import {
  getConfig,
  validateConfiguration,
} from "app-builder-lib/out/util/config/config.js";
import { DebugLogger } from "builder-util";
const require = createRequire(import.meta.url);
const {
  desktopOptions,
  isLocalURL,
  isLocalDownload,
} = require("../desktop/config.cjs");

test("desktop uses persistent user data, no demo seed, and never inherits the web database", () => {
  const base = path.resolve("user-data-test");
  const options = desktopOptions(base, {
    DATA_DIR: "web-private",
    PORT: "9999",
    SEED_DEMO: "true",
  });
  assert.equal(options.dataDir, path.join(base, "data"));
  assert.equal(options.port, 3000);
  assert.equal(options.host, "0.0.0.0");
  assert.equal(options.dev, false);
  assert.equal(options.seedDemo, false);
  const custom = desktopOptions(base, {
    PRO_MEDIA_PORT: "3105",
    PRO_MEDIA_DATA_DIR: "custom-data",
    PRO_MEDIA_DEMO: "true",
  });
  assert.equal(custom.port, 3105);
  assert.equal(custom.dataDir, path.resolve("custom-data"));
  assert.equal(custom.seedDemo, true);
});

test("desktop rejects invalid ports instead of silently connecting to another service", () => {
  for (const value of ["0", "-1", "65536", "1.5", "0x1234", "abc", " 3000 "]) {
    assert.throws(() => desktopOptions("/tmp", { PRO_MEDIA_PORT: value }));
  }
});

test("navigation and downloads only allow the exact local application origin", () => {
  const origin = "http://127.0.0.1:3000";
  assert.ok(isLocalURL(origin + "/", origin));
  assert.ok(isLocalDownload(origin + "/api/backup", origin));
  assert.ok(isLocalDownload("blob:" + origin + "/csv-id", origin));
  for (const url of [
    "https://evil.example/",
    "http://127.0.0.1:3001/",
    "http://localhost:3000/",
    "http://127.0.0.1.evil.example:3000",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "data:text/html,bad",
    "not a URL",
  ]) {
    assert.equal(isLocalURL(url, origin), false, url);
    assert.equal(isLocalDownload(url, origin), false, url);
  }
  assert.equal(isLocalDownload("blob:https://evil.example/id", origin), false);
});

test("electron-builder validates the installer schema and includes all runtime entry points", async () => {
  const config = await getConfig(process.cwd());
  await validateConfiguration(config, new DebugLogger(false));
  assert.notEqual(config.asar, false); // Reference uses electron-builder's ASAR default.
  assert.equal(config.nsis.deleteAppDataOnUninstall, false);
  const filters = config.files.flatMap((item) =>
    typeof item === "string" ? [item] : item.filter,
  );
  assert.ok(filters.includes("server.js"));
  assert.ok(filters.includes("commerce.js"));
  assert.ok(filters.includes("auth.js"));
  assert.ok(filters.includes("workflow.js"));
  assert.ok(filters.includes("dist/**/*"));
  assert.equal(config.directories.output, "release");
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(pkg.main, "desktop/main.cjs");
  assert.ok(pkg.devDependencies.electron);
  for (const file of [
    pkg.main,
    "desktop/assets/icon.ico",
    "desktop/assets/icon.icns",
    "desktop/assets/icon.png",
  ]) {
    assert.ok((await readFile(file)).length > 0);
  }
});
