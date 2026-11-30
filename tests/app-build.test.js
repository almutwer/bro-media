import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
  copyFile,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { unzipSync, zipSync } from "fflate";
import {
  getConfig,
  validateConfiguration,
} from "app-builder-lib/out/util/config/config.js";
import { DebugLogger } from "builder-util";
import {
  assertSupportedNode,
  ensureBuildDependencies,
} from "../scripts/build-app.mjs";
import {
  buildApplication,
  createWindowsZip,
  verifyWindowsZip,
} from "../scripts/app-build-lib.mjs";
const require = createRequire(import.meta.url);
const builderRequire = createRequire(
  require.resolve("app-builder-lib/package.json"),
);
const asar = builderRequire("@electron/asar");
const noLog = () => {};
const requiredCode = [
  "desktop/main.cjs",
  "desktop/config.cjs",
  "desktop/network.cjs",
  "desktop/network-preload.cjs",
  "desktop/network.html",
  "desktop/network-ui.js",
  "desktop/network.css",
  "desktop/assets/network-arabic.woff2",
  "server.js",
  "commerce.js",
  "auth.js",
  "employees.js",
  "modules.js",
  "workflow.js",
  "dist/index.html",
  "node_modules/express/package.json",
];
// This tests assembly and PE-header validation, not Windows execution. No real
// Windows runtime is needed for deterministic tests on the Linux build host.
function fixtureExe() {
  const b = Buffer.alloc(256);
  b.write("MZ");
  b.writeUInt32LE(128, 60);
  b.write("PE\0\0", 128, "binary");
  b.writeUInt16LE(0x8664, 132);
  b.writeUInt16LE(0x20b, 152);
  return b;
}
async function fixtureProject() {
  const parent = await mkdtemp(path.join(tmpdir(), "promedia-app-test-"));
  const root = path.join(parent, "مشاريع المحل", "PRO MEDIA");
  await mkdir(root, { recursive: true });
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({
      name: "bro-media",
      version: "1.1.0",
      main: "desktop/main.cjs",
    }),
  );
  for (const name of ["electron-builder.base.yml", "electron-builder.app.yml"])
    await copyFile(name, path.join(root, name));
  await mkdir(path.join(root, "data"));
  await writeFile(
    path.join(root, "data", "bromedia.sqlite"),
    "PRIVATE-DATA-MUST-SURVIVE",
  );
  return { root, parent };
}
async function packageFixture({ root, stage, options }) {
  const config = await getConfig(root, options.config);
  await validateConfiguration(config, new DebugLogger(false));
  assert.deepEqual(config.win.target, [{ target: "dir", arch: ["x64"] }]);
  assert.equal(config.nsis, undefined);
  assert.equal(config.win.signAndEditExecutable, false);
  assert.equal(config.disableAsarIntegrity, true);
  assert.equal(config.directories.output, stage);
  assert.equal(options.publish, "never");
  const directory = path.join(stage, "win-unpacked");
  await mkdir(path.join(directory, "resources"), { recursive: true });
  await mkdir(path.join(directory, "locales"));
  await writeFile(path.join(directory, "PRO MEDIA.exe"), fixtureExe());
  await writeFile(path.join(directory, "icudtl.dat"), "fixture-icu");
  await writeFile(
    path.join(directory, "locales", "en-US.pak"),
    "fixture-locale",
  );
  const payload = path.join(stage, "fixture-payload");
  await mkdir(payload);
  await writeFile(
    path.join(payload, "package.json"),
    JSON.stringify({ main: "desktop/main.cjs" }),
  );
  for (const name of requiredCode) {
    await mkdir(path.dirname(path.join(payload, name)), { recursive: true });
    await writeFile(
      path.join(payload, name),
      "test fixture, not executable app code",
    );
  }
  await asar.createPackage(
    payload,
    path.join(directory, "resources", "app.asar"),
  );
  return directory;
}

test("ZIP fallback has a dir-only Windows profile with stable identity", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(pkg.scripts["app:build:zip"], "node scripts/build-app.mjs");
  assert.ok(pkg.devDependencies.yazl);
  assert.ok(pkg.devDependencies.yauzl);
  const cfg = await getConfig(process.cwd(), "electron-builder.app.yml");
  await validateConfiguration(cfg, new DebugLogger(false));
  assert.deepEqual(cfg.win.target, [{ target: "dir", arch: ["x64"] }]);
  assert.equal(cfg.nsis, undefined);
  assert.equal(cfg.portable, undefined);
  assert.equal(cfg.asar, true);
  assert.equal(cfg.appId, "sd.promedia.office");
  assert.equal(cfg.productName, "PRO MEDIA");
  assert.equal(cfg.disableAsarIntegrity, true);
  assert.equal(cfg.win.signAndEditExecutable, false);
  assert.notEqual(
    cfg.electronFuses?.enableEmbeddedAsarIntegrityValidation,
    true,
  );
  const cmd = await readFile("BUILD-WINDOWS.cmd", "utf8");
  assert.match(cmd, /call npm run app:build/);
  assert.doesNotMatch(cmd, /call npm ci|call npm run desktop:win/);
});

test("bootstrap handles Node versions and installs missing locked tooling without redundant Electron host download", async () => {
  assertSupportedNode("22.13.0");
  assertSupportedNode("24.1.0");
  assert.throws(() => assertSupportedNode("22.12.0"), /24 LTS/);
  assert.throws(() => assertSupportedNode("20.19.0"), /24 LTS/);
  const calls = [];
  await ensureBuildDependencies({
    npmCli: process.execPath,
    projectDir: "/a path with spaces",
    log: noLog,
    run: async (...args) => {
      calls.push(args);
      return { code: calls.length === 1 ? 1 : 0 };
    },
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1][1], [
    "ci",
    "--include=dev",
    "--no-audit",
    "--no-fund",
  ]);
  assert.equal(calls[1][2].env.ELECTRON_SKIP_BINARY_DOWNLOAD, "1");
  assert.equal(calls[1][2].cwd, "/a path with spaces");
  let count = 0;
  await ensureBuildDependencies({
    npmCli: process.execPath,
    log: noLog,
    run: async () => {
      count++;
      return { code: 0 };
    },
  });
  assert.equal(count, 1);
  await assert.rejects(
    ensureBuildDependencies({
      npmCli: process.execPath,
      log: noLog,
      run: async () => ({ code: 1 }),
    }),
    /Dependency installation failed/,
  );
});

test("full assembly pipeline creates and verifies an extract-and-run ZIP and preserves database across rebuilds", async () => {
  const { root, parent } = await fixtureProject();
  try {
    let packaged = 0;
    const run = () =>
      buildApplication({
        root,
        log: noLog,
        buildWeb: async () => {},
        packageApp: async (args) => {
          packaged++;
          await packageFixture(args);
        },
      });
    const result = await run();
    assert.equal(packaged, 1);
    assert.equal(
      path.basename(result.output),
      "PRO-MEDIA-1.1.0-Windows-x64.zip",
    );
    assert.match(result.sha256, /^[a-f0-9]{64}$/);
    const verified = await verifyWindowsZip(result.output);
    assert.equal(
      verified.kind,
      "Extract-and-run application; not an installer",
    );
    const entries = unzipSync(await readFile(result.output));
    assert.ok(entries["PRO-MEDIA/PRO MEDIA.exe"]);
    assert.ok(entries["PRO-MEDIA/resources/app.asar"]);
    assert.ok(entries["PRO-MEDIA/READ-ME-FIRST.txt"]);
    assert.ok(!Object.keys(entries).some((n) => n.includes(".sqlite")));
    assert.equal(
      await readFile(path.join(root, "data", "bromedia.sqlite"), "utf8"),
      "PRIVATE-DATA-MUST-SURVIVE",
    );
    const second = await run();
    assert.equal(second.output, result.output);
    await verifyWindowsZip(second.output);
    assert.deepEqual(await readdir(path.join(root, "release")), [
      "PRO-MEDIA-1.1.0-Windows-x64.zip",
    ]);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("build errors keep the last verified ZIP and database, clean staging, and propagate failure", async () => {
  const { root, parent } = await fixtureProject();
  try {
    const good = await buildApplication({
      root,
      log: noLog,
      buildWeb: async () => {},
      packageApp: packageFixture,
    });
    const bytes = await readFile(good.output);
    await assert.rejects(
      buildApplication({
        root,
        log: noLog,
        buildWeb: async () => {
          throw new Error("web build failed");
        },
        packageApp: () => assert.fail("must not package failed web build"),
      }),
      /web build failed/,
    );
    await assert.rejects(
      buildApplication({
        root,
        log: noLog,
        buildWeb: async () => {},
        packageApp: async (args) => {
          await packageFixture(args);
          await writeFile(
            path.join(args.stage, "win-unpacked", "leak.sqlite"),
            "private",
          );
        },
      }),
      /Private or unsafe file/,
    );
    await assert.rejects(
      buildApplication({
        root,
        log: noLog,
        buildWeb: async () => {},
        packageApp: async (args) => {
          await packageFixture(args);
          await rm(
            path.join(args.stage, "win-unpacked", "resources", "app.asar"),
          );
        },
      }),
      /ENOENT/,
    );
    assert.deepEqual(await readFile(good.output), bytes);
    assert.equal(
      await readFile(path.join(root, "data", "bromedia.sqlite"), "utf8"),
      "PRIVATE-DATA-MUST-SURVIVE",
    );
    assert.deepEqual(await readdir(path.join(root, "release")), [
      "PRO-MEDIA-1.1.0-Windows-x64.zip",
    ]);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("ZIP verifier catches tampered payloads and archive writer rejects symlinks", async (t) => {
  const { root, parent } = await fixtureProject();
  try {
    const good = await buildApplication({
      root,
      log: noLog,
      buildWeb: async () => {},
      packageApp: packageFixture,
    });
    const entries = unzipSync(await readFile(good.output));
    entries["PRO-MEDIA/icudtl.dat"] = Buffer.from("tampered");
    const bad = path.join(parent, "bad.zip");
    await writeFile(bad, zipSync(entries));
    await assert.rejects(verifyWindowsZip(bad), /ZIP verification failed/);
    const input = path.join(parent, "symlink-input");
    await mkdir(input);
    try {
      await symlink(
        path.join(root, "data", "bromedia.sqlite"),
        path.join(input, "external-file"),
      );
    } catch (e) {
      if (e.code === "EPERM") {
        t.diagnostic(
          "Symlink privilege unavailable; tamper verification still tested",
        );
        return;
      }
      throw e;
    }
    await assert.rejects(
      createWindowsZip({
        directory: input,
        outputFile: path.join(parent, "unsafe.zip"),
        version: "1.1.0",
      }),
      /Symlinks/,
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("simultaneous builds are rejected while an abandoned lock is recovered", async () => {
  const { root, parent } = await fixtureProject();
  let unblock;
  try {
    const gate = new Promise((resolve) => {
      unblock = resolve;
    });
    let entered;
    const ready = new Promise((resolve) => (entered = resolve));
    const running = buildApplication({
      root,
      log: noLog,
      buildWeb: async () => {
        entered();
        await gate;
      },
      packageApp: packageFixture,
    });
    await ready;
    await assert.rejects(
      buildApplication({
        root,
        log: noLog,
        buildWeb: async () => {},
        packageApp: packageFixture,
      }),
      /already running/,
    );
    unblock();
    await running;
    // A child PID that has exited is guaranteed stale rather than guessing a PID.
    const { spawn } = await import("node:child_process");
    const child = spawn(process.execPath, ["-e", ""]);
    const pid = child.pid;
    await new Promise((resolve) => child.once("exit", resolve));
    await writeFile(
      path.join(root, "release", ".app-build.lock"),
      JSON.stringify({ pid, token: "abandoned" }),
    );
    await buildApplication({
      root,
      log: noLog,
      buildWeb: async () => {},
      packageApp: packageFixture,
    });
  } finally {
    unblock?.();
    await rm(parent, { recursive: true, force: true });
  }
});
