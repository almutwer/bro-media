import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
} from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import http from "node:http";
import { startServer } from "../server.js";
import { buildDesktop, formatBuildFailure } from "../scripts/build-desktop.mjs";
import {
  getConfig,
  validateConfiguration,
} from "app-builder-lib/out/util/config/config.js";
import { DebugLogger } from "builder-util";
const require = createRequire(import.meta.url);
const {
  APP_ID,
  normalizeServerURL,
  validateNetworkConfig,
  loadNetworkConfig,
  saveNetworkConfig,
  probeServer,
  connectDesktop,
  trustedSettingsSender,
} = require("../desktop/network.cjs");
const { isLocalURL, isLocalDownload } = require("../desktop/config.cjs");
const config = (mode, extra = {}) => ({
  mode,
  serverPort: 3000,
  serverURL: "",
  ...extra,
});
async function temporary(run) {
  const root = await mkdtemp(path.join(tmpdir(), "pm-desktop-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
async function endpoint(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("desktop config migration preserves old LAN/database paths; a fresh installation is private", async () =>
  temporary(async (root) => {
    assert.deepEqual(await loadNetworkConfig(root, {}), config("standalone"));
    assert.deepEqual(await readdir(root), ["desktop-network.json"]);
    await mkdir(path.join(root, "data"));
    await writeFile(
      path.join(root, "data", "bromedia.sqlite"),
      "old database bytes",
    );
    // A second fresh-install launch stays private after creating its database.
    assert.deepEqual(await loadNetworkConfig(root, {}), config("standalone"));
    // An installation predating the mode selector still migrates as LAN server.
    await rm(path.join(root, "desktop-network.json"));
    assert.deepEqual(await loadNetworkConfig(root, {}), config("server"));
    const custom = path.join(root, "custom");
    await mkdir(custom);
    await writeFile(path.join(custom, "bromedia.sqlite"), "custom database");
    assert.deepEqual(
      await loadNetworkConfig(path.join(root, "custom-profile"), {
        PRO_MEDIA_PORT: "3105",
        PRO_MEDIA_DATA_DIR: custom,
      }),
      config("server", { serverPort: 3105 }),
    );
    await saveNetworkConfig(
      root,
      config("client", { serverURL: "192.168.1.20:3000" }),
    );
    assert.deepEqual(
      await loadNetworkConfig(root, {}),
      config("client", { serverURL: "http://192.168.1.20:3000" }),
    );
    assert.equal(
      await readFile(path.join(root, "data", "bromedia.sqlite"), "utf8"),
      "old database bytes",
    );
    await writeFile(path.join(root, "desktop-network.json"), "{bad JSON");
    await assert.rejects(loadNetworkConfig(root, {}), /إعدادات الشبكة/);
    await saveNetworkConfig(root, config("standalone"));
    assert.equal((await loadNetworkConfig(root, {})).mode, "standalone");
    assert.ok(!(await readdir(root)).some((n) => n.endsWith(".tmp")));
  }));

test("network settings strictly validate mode/port and exact HTTP origins, including IPv6 and HTTPS", () => {
  for (const [input, expected] of [
    ["192.168.1.20", "http://192.168.1.20:3000"],
    ["192.168.1.20:3105", "http://192.168.1.20:3105"],
    [" http://localhost:3000/ ", "http://localhost:3000"],
    ["http://localhost:80", "http://localhost"],
    ["https://office.local", "https://office.local"],
    ["[::1]:3105", "http://[::1]:3105"],
  ]) {
    assert.equal(normalizeServerURL(input), expected);
    assert.equal(normalizeServerURL(expected), expected);
  }
  for (const value of [
    "",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "ftp://office",
    "http://a/api",
    "http://a?x=1",
    "http://a/#fragment",
    "http://user:password@a/",
    "http://a:70000",
  ])
    assert.throws(() => normalizeServerURL(value), value);
  for (const value of [
    { mode: "invalid" },
    config("server", { serverPort: 0 }),
    config("server", { serverPort: 65536 }),
    config("server", { serverPort: 3000.1 }),
    config("server", { serverPort: "3000" }),
    config("client"),
  ])
    assert.throws(() => validateNetworkConfig(value));
  const origin = "https://office.local";
  assert.ok(isLocalURL(origin + "/api", origin));
  assert.ok(isLocalDownload("blob:" + origin + "/backup", origin));
  assert.equal(isLocalURL("https://office.local.evil/", origin), false);
  assert.equal(isLocalURL("http://office.local/", origin), false);
});

test("probe identifies only PRO MEDIA, refuses redirects/malformed replies, caps response and total duration", async () => {
  await endpoint(
    (req, res) => {
      assert.equal(req.url, "/api/desktop-health");
      res.end(JSON.stringify({ ok: true, appId: APP_ID, protocol: 1 }));
    },
    async (url) => assert.deepEqual(await probeServer(url), { ok: true, url }),
  );
  for (const reply of [
    { ok: true },
    { ok: true, appId: "com.pharmacy.system", protocol: 1 },
    { ok: true, appId: APP_ID, protocol: 2 },
  ])
    await endpoint(
      (_q, r) => r.end(JSON.stringify(reply)),
      async (url) => assert.equal((await probeServer(url)).ok, false),
    );
  await endpoint(
    (_q, r) => r.writeHead(302, { Location: "http://example.invalid/" }).end(),
    async (url) => assert.equal((await probeServer(url)).ok, false),
  );
  await endpoint(
    (_q, r) => r.end("x".repeat(20000)),
    async (url) => assert.equal((await probeServer(url)).ok, false),
  );
  await endpoint(
    (_q, r) => {
      r.writeHead(200);
      r.write("{");
    },
    async (url) =>
      assert.equal((await probeServer(url, { timeout: 60 })).ok, false),
  );
  assert.equal((await probeServer("file:///wrong")).ok, false);
});

test("client mode neither imports/starts a server nor opens/touches a local database, even on failure", async () =>
  temporary(async (root) => {
    const untouched = path.join(root, "data");
    await mkdir(untouched);
    await writeFile(
      path.join(untouched, "bromedia.sqlite"),
      "PRIVATE-EXISTING-DATA",
    );
    const remote = "http://192.168.1.20:3000";
    let called = 0;
    const args = {
      config: config("client", { serverURL: remote }),
      userData: root,
      startServer: () => {
        called++;
        assert.fail("client must not start SQLite");
      },
    };
    const client = await connectDesktop({
      ...args,
      probe: async (url) => ({ ok: true, url }),
    });
    assert.equal(client.url, remote);
    assert.equal(client.dataDir, null);
    await client.close();
    assert.equal(called, 0);
    await assert.rejects(
      connectDesktop({
        ...args,
        probe: async () => ({ ok: false, error: "unreachable" }),
      }),
      /unreachable/,
    );
    assert.equal(called, 0);
    assert.equal(
      await readFile(path.join(untouched, "bromedia.sqlite"), "utf8"),
      "PRIVATE-EXISTING-DATA",
    );
    assert.deepEqual(await readdir(root), ["data"]);
  }));

test("standalone binds loopback on an OS-selected port; server mode preserves a fixed LAN port", async () =>
  temporary(async (root) => {
    let captured;
    const startServer = async (options) => {
      captured = options;
      return options;
    };
    await connectDesktop({
      config: config("standalone"),
      userData: root,
      env: {},
      startServer,
    });
    assert.equal(captured.port, 0);
    assert.equal(captured.host, "127.0.0.1");
    assert.equal(captured.seedDemo, false);
    assert.equal(captured.dataDir, path.join(root, "data"));
    await connectDesktop({
      config: config("server", { serverPort: 3105 }),
      userData: root,
      env: {},
      startServer,
    });
    assert.equal(captured.port, 3105);
    assert.equal(captured.host, "0.0.0.0");
  }));

test("real SQLite server supplies a data-free health marker while business APIs remain protected; remote client shares the same origin", async () =>
  temporary(async (root) => {
    const server = await startServer({
      dataDir: root,
      host: "127.0.0.1",
      port: 0,
      seedDemo: false,
    });
    try {
      const marker = await fetch(server.url + "/api/desktop-health");
      assert.equal(marker.status, 200);
      assert.deepEqual(await marker.json(), {
        ok: true,
        appId: APP_ID,
        protocol: 1,
      });
      assert.equal(marker.headers.get("cache-control"), "no-store");
      assert.equal((await fetch(server.url + "/api/customers")).status, 401);
      const client = await connectDesktop({
        config: config("client", { serverURL: server.url }),
        userData: path.join(root, "client"),
        startServer: () => assert.fail("no local server"),
      });
      assert.equal(client.url, server.url);
      assert.equal(client.dataDir, null);
      await assert.rejects(
        readFile(path.join(root, "client", "data", "bromedia.sqlite")),
        /ENOENT/,
      );
    } finally {
      await server.close();
    }
  }));

test("network-settings IPC trusts only its exact packaged top-level file frame, not the shop or subframes", () => {
  const frame = { url: "file:///install/desktop/network.html" };
  const webContents = { mainFrame: frame };
  const window = { webContents, isDestroyed: () => false };
  const event = { sender: webContents, senderFrame: frame };
  assert.equal(trustedSettingsSender(event, window, frame.url), true);
  assert.equal(
    trustedSettingsSender({ ...event, sender: {} }, window, frame.url),
    false,
  );
  assert.equal(
    trustedSettingsSender(
      { ...event, senderFrame: { url: frame.url } },
      window,
      frame.url,
    ),
    false,
  );
  assert.equal(
    trustedSettingsSender(event, window, "http://127.0.0.1:3000"),
    false,
  );
  assert.equal(trustedSettingsSender(event, null, frame.url), false);
  assert.equal(
    trustedSettingsSender(
      event,
      { ...window, isDestroyed: () => true },
      frame.url,
    ),
    false,
  );
});

test("pharmacy-style installer builds UI first, validates config, protects data identity, and propagates failures", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(pkg.scripts["app:build"], "node scripts/build-desktop.mjs");
  assert.equal(pkg.devDependencies.electron, "44.11.6");
  assert.equal(pkg.devDependencies["electron-builder"], "26.15.3");
  assert.equal(pkg.scripts["app:start"], "npm run desktop");
  const calls = [];
  await buildDesktop({
    log: () => {},
    buildWeb: async () => calls.push("web"),
    packageApp: async (options) => {
      calls.push("installer");
      assert.equal(options.publish, "never");
      const cfg = await getConfig(options.projectDir, options.config);
      await validateConfiguration(cfg, new DebugLogger(false));
      assert.equal(cfg.appId, APP_ID);
      assert.equal(cfg.productName, "PRO MEDIA");
      assert.equal(cfg.nsis.deleteAppDataOnUninstall, false);
      assert.equal(cfg.nsis.shortcutName, "برو ميديا");
      assert.deepEqual(cfg.nsis.installerLanguages, ["ar_SA", "en_US"]);
      assert.equal(cfg.win.target[0].target, "nsis");
      assert.equal(cfg.toolsets.nsis, "1.2.1");
      assert.notEqual(cfg.disableAsarIntegrity, true);
      assert.notEqual(cfg.win.signAndEditExecutable, false);
    },
  });
  assert.deepEqual(calls, ["web", "installer"]);
  await assert.rejects(
    buildDesktop({
      log: () => {},
      buildWeb: async () => {
        throw Error("web failed");
      },
      packageApp: () => assert.fail(),
    }),
    /web failed/,
  );
  await assert.rejects(
    buildDesktop({
      log: () => {},
      buildWeb: async () => {},
      packageApp: () => {
        throw Error("installer failed");
      },
    }),
    /installer failed/,
  );
});

test("NSIS crash diagnostics retain compiler details and do not pretend the ZIP is an installer", () => {
  const error = new Error(
    "makensis.exe exited with code 3221225477 ERR_ELECTRON_BUILDER_CANNOT_EXECUTE",
  );
  const message = formatBuildFailure(error);
  assert.ok(message.includes(error.stack));
  assert.match(message, /NSIS 3\.12/);
  assert.match(message, /C:\\build\\PRO-MEDIA/);
  assert.match(message, /app-build\.log/);
  assert.match(message, /ZIP fallback \(not an installer\)/);
  assert.match(message, /Do not delete %APPDATA%\\PRO MEDIA/);
  const other = formatBuildFailure(new Error("Vite failed"));
  assert.match(other, /Vite failed/);
  assert.doesNotMatch(other, /NSIS installer compilation failed/);
});
