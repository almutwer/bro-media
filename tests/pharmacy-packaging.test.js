import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import path from "node:path";
import {
  getConfig,
  validateConfiguration,
} from "app-builder-lib/out/util/config/config.js";
import { DebugLogger } from "builder-util";

const readJSON = async (name) => JSON.parse(await readFile(name, "utf8"));

test("packaging uses the pharmacy's exact npm CLI commands, without a JS builder wrapper", async () => {
  const pkg = await readJSON("package.json");
  const reference = await readJSON("tests/fixtures/pharmacy-packaging.json");
  for (const [name, command] of Object.entries(reference.scripts))
    assert.equal(pkg.scripts[name], command, name);
  assert.equal(pkg.devDependencies["electron-builder"], "26.15.3");
  assert.equal(pkg.devDependencies.electron, "44.11.6");
  for (const removed of ["electron-builder.yml", "scripts/build-desktop.mjs"])
    await assert.rejects(access(removed), { code: "ENOENT" });
});

test("pharmacy package.json build configuration is copied with only documented app-specific adaptations", async () => {
  const pkg = await readJSON("package.json");
  const reference = await readJSON("tests/fixtures/pharmacy-packaging.json");
  const expected = structuredClone(reference.build);
  expected.appId = "sd.promedia.office";
  expected.productName = "PRO MEDIA";
  expected.copyright = "Copyright © 2026 PRO MEDIA";
  expected.directories.buildResources = "desktop/assets";
  expected.files = [
    "desktop/**/*",
    "dist/**/*",
    "server.js",
    "commerce.js",
    "auth.js",
    "employees.js",
    "modules.js",
    "workflow.js",
    "package.json",
    ...reference.build.files.slice(4, 7),
    "!desktop/**/*.test.*",
    "!data/**",
    "!data-company/**",
    "!**/*.sqlite",
    "!**/*.sqlite-wal",
    "!**/*.sqlite-shm",
    "!**/.env",
    "!**/.env.*",
  ];
  // The reference's only unpack rule is for optional better-sqlite3, not used here.
  delete expected.asarUnpack;
  expected.win.icon = "desktop/assets/icon.ico";
  expected.win.artifactName = "PRO-MEDIA-${version}-${arch}.${ext}";
  expected.nsis.shortcutName = "برو ميديا";
  expected.portable.artifactName = "PRO-MEDIA-${version}-portable.exe";
  expected.linux.icon = "desktop/assets/icon.png";
  expected.mac.icon = "desktop/assets/icon.png";
  assert.deepEqual(pkg.build, expected);
  assert.equal(pkg.build.toolsets, undefined);
  assert.equal(pkg.build.npmRebuild, undefined);
  assert.equal(pkg.build.disableAsarIntegrity, undefined);
  assert.equal(pkg.build.win.signAndEditExecutable, undefined);
  assert.equal(pkg.dependencies["better-sqlite3"], undefined);
});

test("electron-builder discovers package.json directly and validates both reference Windows targets", async () => {
  const cfg = await getConfig(process.cwd());
  await validateConfiguration(cfg, new DebugLogger(false));
  assert.equal(cfg.appId, "sd.promedia.office");
  assert.equal(cfg.productName, "PRO MEDIA");
  assert.deepEqual(cfg.win.target, [
    { target: "nsis", arch: ["x64"] },
    { target: "portable", arch: ["x64"] },
  ]);
  assert.equal(cfg.nsis.deleteAppDataOnUninstall, false);
  assert.equal(cfg.extends, undefined);
  const filters = cfg.files.flatMap((item) => item.filter || item);
  for (const file of [
    "employees.js",
    "modules.js",
    "workflow.js",
    "server.js",
    "dist/**/*",
    "desktop/**/*",
  ])
    assert.ok(filters.includes(file), file);
});

test("optional ZIP and compatibility configs remain separate from the pharmacy default", async () => {
  for (const name of [
    "electron-builder.app.yml",
    "electron-builder.compat.yml",
  ]) {
    const cfg = await getConfig(process.cwd(), path.resolve(name));
    await validateConfiguration(cfg, new DebugLogger(false));
    assert.equal(cfg.appId, "sd.promedia.office");
    assert.equal(cfg.productName, "PRO MEDIA");
    assert.equal(cfg.win.signAndEditExecutable, false);
    assert.equal(cfg.toolsets, undefined);
  }
});
