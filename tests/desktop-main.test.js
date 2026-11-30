// Run the real main-process wiring with a minimal Electron test double. This
// exercises startup/recovery and IPC registration, not an actual Electron GUI.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { readFile, mkdtemp, rm, readdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const network = require("../desktop/network.cjs");
async function runClient({ reachable = true } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "pm-main-"));
  const windows = [],
    handlers = new Map(),
    scheduled = [];
  let imports = 0,
    closed = 0,
    relaunched = 0,
    template;
  let loaded;
  const ready = new Promise((resolve) => {
    loaded = resolve;
  });
  const app = new EventEmitter();
  Object.assign(app, {
    setName: () => {},
    setAppUserModelId: () => {},
    setPath: () => {},
    getPath: (key) => (key === "appData" ? root : path.join(root, "PRO MEDIA")),
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    getVersion: () => "1.1.0",
    isPackaged: true,
    relaunch: () => {
      relaunched++;
    },
    quit: () => {
      app.emit("before-quit", { preventDefault: () => {} });
    },
  });
  class Window extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new EventEmitter();
      const wc = this.webContents;
      Object.assign(wc, {
        setWindowOpenHandler: () => {},
        mainFrame: { url: "" },
        session: Object.assign(new EventEmitter(), {
          setPermissionRequestHandler: () => {},
          setPermissionCheckHandler: () => {},
          webRequest: { onHeadersReceived: () => {} },
        }),
      });
      windows.push(this);
    }
    setMenuBarVisibility() {}
    isDestroyed() {
      return false;
    }
    show() {}
    focus() {}
    isMinimized() {
      return false;
    }
    async loadURL(url) {
      this.webContents.mainFrame.url = url;
      this.url = url;
      loaded({ type: "app", url });
    }
    async loadFile(file) {
      this.webContents.mainFrame.url = pathToFileURL(file).href;
      loaded({ type: "settings", url: this.webContents.mainFrame.url });
    }
  }
  const dialog = {
    showErrorBox: () => assert.fail("unexpected fatal dialog"),
    showMessageBox: async () => ({ response: 0 }),
  };
  const electron = {
    app,
    BrowserWindow: Window,
    Menu: {
      buildFromTemplate: (t) => {
        template = t;
        return t;
      },
      setApplicationMenu: () => {},
    },
    dialog,
    shell: {},
    ipcMain: {
      handle: (key, fn) => {
        assert.equal(handlers.has(key), false);
        handlers.set(key, fn);
      },
    },
  };
  const source = await readFile("desktop/main.cjs", "utf8");
  vm.runInNewContext(
    source,
    {
      require: (name) => {
        if (name === "electron") return electron;
        if (name === "./config.cjs") return require("../desktop/config.cjs");
        if (name === "./network.cjs")
          return {
            ...network,
            loadNetworkConfig: async () => ({
              mode: "client",
              serverPort: 3000,
              serverURL: "http://192.168.1.20:3000",
            }),
            connectDesktop: async (args) => {
              const backend = await network.connectDesktop({
                ...args,
                probe: async () => ({
                  ok: reachable,
                  error: "remote unavailable",
                }),
              });
              return {
                ...backend,
                close: async () => {
                  closed++;
                },
              };
            },
          };
        return require(name);
      },
      __dirname: path.resolve("desktop"),
      process,
      console,
      setTimeout: (fn) => {
        scheduled.push(fn);
      },
    },
    {
      importModuleDynamically: () => {
        imports++;
        throw Error("client must not import server");
      },
    },
  );
  const result = await ready;
  return {
    root,
    windows,
    handlers,
    scheduled,
    app,
    dialog,
    result,
    get template() {
      return template;
    },
    get imports() {
      return imports;
    },
    get closed() {
      return closed;
    },
    get relaunched() {
      return relaunched;
    },
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

test("real main-process client wiring loads only remote shop content without preload/SQLite, and settings IPC is isolated", async () => {
  const harness = await runClient();
  try {
    assert.equal(harness.result.type, "app");
    assert.equal(harness.result.url, "http://192.168.1.20:3000");
    assert.equal(harness.imports, 0);
    assert.deepEqual(await readdir(harness.root), []);
    const shop = harness.windows[0];
    assert.equal(shop.options.webPreferences.preload, undefined);
    assert.equal(shop.options.webPreferences.nodeIntegration, false);
    assert.equal(shop.options.webPreferences.contextIsolation, true);
    assert.equal(shop.options.webPreferences.sandbox, true);
    const state = harness.handlers.get("desktop-network:state");
    await assert.rejects(
      state({
        sender: shop.webContents,
        senderFrame: shop.webContents.mainFrame,
      }),
      /مصدر إعدادات الشبكة/,
    );
    assert.equal(
      harness.template
        .find((x) => x.label === "ملف")
        .submenu.find((x) => x.label === "فتح مجلد قاعدة البيانات").enabled,
      false,
    );
    harness.template.find((x) => x.label === "الشبكة").submenu[0].click();
    const settings = harness.windows[1];
    assert.ok(
      settings.options.webPreferences.preload.endsWith("network-preload.cjs"),
    );
    assert.equal(settings.options.webPreferences.partition, "network-settings");
    assert.equal(settings.options.webPreferences.sandbox, true);
    const event = {
      sender: settings.webContents,
      senderFrame: settings.webContents.mainFrame,
    };
    const snapshot = await state(event);
    assert.equal(snapshot.config.mode, "client");
    assert.equal(snapshot.config.serverURL, harness.result.url);
    // A canceled switch is not persisted and never schedules a relaunch.
    const save = harness.handlers.get("desktop-network:save");
    const canceled = await save(event, {
      mode: "standalone",
      serverPort: 3000,
      serverURL: "",
    });
    assert.equal(canceled.ok, false);
    assert.equal(harness.scheduled.length, 0);
    assert.deepEqual(await readdir(harness.root), []);
    harness.dialog.showMessageBox = async () => ({ response: 1 });
    const saved = await save(event, {
      mode: "standalone",
      serverPort: 3000,
      serverURL: "",
    });
    assert.equal(saved.ok, true);
    assert.equal(harness.scheduled.length, 1);
    const config = JSON.parse(
      await readFile(
        path.join(harness.root, "PRO MEDIA", "desktop-network.json"),
        "utf8",
      ),
    );
    assert.equal(config.mode, "standalone");
    harness.scheduled[0]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(harness.relaunched, 1);
    assert.equal(harness.closed, 1);
    assert.equal(harness.imports, 0);
  } finally {
    await harness.cleanup();
  }
});

test("real main-process client connection failure opens settings rather than creating a fallback database", async () => {
  const harness = await runClient({ reachable: false });
  try {
    assert.equal(harness.result.type, "settings");
    assert.equal(harness.windows.length, 1);
    assert.equal(harness.imports, 0);
    const settings = harness.windows[0];
    const snapshot = await harness.handlers.get("desktop-network:state")({
      sender: settings.webContents,
      senderFrame: settings.webContents.mainFrame,
    });
    assert.equal(snapshot.config.mode, "client");
    assert.equal(snapshot.error, "remote unavailable");
    assert.deepEqual(await readdir(harness.root), []);
  } finally {
    await harness.cleanup();
  }
});
