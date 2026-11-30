const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
  ipcMain,
} = require("electron");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { mkdir, writeFile } = require("node:fs/promises");
const fs = require("node:fs");
const { isLocalURL, isLocalDownload } = require("./config.cjs");
const {
  loadNetworkConfig,
  saveNetworkConfig,
  validateNetworkConfig,
  probeServer,
  connectDesktop,
  trustedSettingsSender,
} = require("./network.cjs");

app.setName("PRO MEDIA");
app.setAppUserModelId("sd.promedia.office");
// Stable across versions and outside app.asar / Program Files.
app.setPath("userData", path.join(app.getPath("appData"), "PRO MEDIA"));

let mainWindow;
let networkWindow;
let networkConfig;
let networkError = "";
let savingNetwork = false;
const settingsURL = pathToFileURL(path.join(__dirname, "network.html")).href;
let backend;
let quitting = false;
const root = path.join(__dirname, "..");

async function invoicePDF() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const contents = mainWindow.webContents;
  const hasInvoice = await contents.executeJavaScript(
    'document.fonts.ready.then(() => Boolean(document.querySelector(".invoice-paper")))',
  );
  if (!hasInvoice) {
    await dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "حفظ فاتورة PDF",
      message: "افتح الفاتورة من قسم المبيعات أولًا، ثم اختر حفظ الفاتورة PDF.",
      buttons: ["حسنًا"],
    });
    return;
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "حفظ فاتورة برو ميديا",
    defaultPath: path.join(
      app.getPath("documents"),
      `PRO-MEDIA-Invoice-${new Date().toISOString().slice(0, 10)}.pdf`,
    ),
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (result.canceled || !result.filePath) return;
  const bytes = await contents.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    pageSize: "A4",
  });
  await writeFile(result.filePath, bytes);
}

function action(fn) {
  return () =>
    Promise.resolve()
      .then(fn)
      .catch((error) => {
        if (mainWindow && !mainWindow.isDestroyed())
          dialog.showMessageBox(mainWindow, {
            type: "error",
            title: "برو ميديا",
            message: "تعذر إكمال العملية",
            detail: error.message,
            buttons: ["حسنًا"],
          });
      });
}

function installMenu() {
  const menus = [
    {
      label: "ملف",
      submenu: [
        {
          label: "حفظ الفاتورة PDF…",
          accelerator: "CmdOrCtrl+Shift+S",
          click: action(invoicePDF),
        },
        { type: "separator" },
        {
          label: "فتح النظام في المتصفح",
          click: action(() => backend && shell.openExternal(backend.url)),
        },
        {
          label: "فتح مجلد قاعدة البيانات",
          enabled: Boolean(backend?.dataDir),
          click: action(
            () => backend?.dataDir && shell.openPath(backend.dataDir),
          ),
        },
        { type: "separator" },
        { label: "خروج", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
      ],
    },
    {
      label: "الشبكة",
      submenu: [
        {
          label: "إعدادات التشغيل والشبكة…",
          accelerator: "CmdOrCtrl+Shift+N",
          click: () => openNetworkWindow(),
        },
      ],
    },
    {
      label: "تحرير",
      submenu: [
        { role: "undo", label: "تراجع" },
        { role: "redo", label: "إعادة" },
        { type: "separator" },
        { role: "cut", label: "قص" },
        { role: "copy", label: "نسخ" },
        { role: "paste", label: "لصق" },
        { role: "selectAll", label: "تحديد الكل" },
      ],
    },
    {
      label: "عرض",
      submenu: [
        { role: "reload", label: "تحديث البيانات" },
        { type: "separator" },
        { role: "resetZoom", label: "الحجم الأصلي" },
        { role: "zoomIn", label: "تكبير" },
        { role: "zoomOut", label: "تصغير" },
        { role: "togglefullscreen", label: "ملء الشاشة" },
        ...(!app.isPackaged
          ? [
              { type: "separator" },
              { role: "toggleDevTools", label: "أدوات التطوير" },
            ]
          : []),
      ],
    },
    {
      label: "مساعدة",
      submenu: [
        {
          label: "عن برو ميديا",
          click: action(() =>
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "PRO MEDIA",
              message: `برو ميديا — ${app.getVersion()}`,
              detail: `المبيعات والمخزون وإدارة الأعمال\n\nالبيانات: ${backend?.dataDir || "على الجهاز الرئيسي (وضع جهاز فرعي)"}\nعنوان التطبيق: ${backend?.url || "غير متصل"}\n\nأبقِ التطبيق مفتوحًا عند الاتصال من أجهزة الشركة. استخدم شبكة خاصة موثوقة فقط. الدخول بحسابات وصلاحيات الموظفين؛ لا توجد كلمة مرور افتراضية.`,
              buttons: ["حسنًا"],
            }),
          ),
        },
      ],
    },
  ];
  if (process.platform === "darwin")
    menus.unshift({
      label: "PRO MEDIA",
      submenu: [
        { role: "about", label: "عن برو ميديا" },
        { type: "separator" },
        { role: "hide", label: "إخفاء" },
        { role: "unhide", label: "إظهار" },
        { role: "quit", label: "خروج" },
      ],
    });
  Menu.setApplicationMenu(Menu.buildFromTemplate(menus));
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    ...loadWindowState(),
    minWidth: 900,
    minHeight: 640,
    show: false,
    title: `PRO MEDIA | برو ميديا — ${{ standalone: "جهاز واحد", server: "خادم الشبكة", client: "جهاز فرعي" }[networkConfig.mode]}`,
    backgroundColor: "#f5f7fa",
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      safeDialogs: true,
      spellcheck: false,
    },
  });
  const contents = mainWindow.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, url) => {
    if (!isLocalURL(url, backend.url)) event.preventDefault();
  });
  contents.on("will-redirect", (event, url) => {
    if (!isLocalURL(url, backend.url)) event.preventDefault();
  });
  contents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  contents.session.setPermissionCheckHandler(() => false);
  contents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-src 'none'; form-action 'self'",
        ],
      },
    });
  });
  contents.session.on("will-download", (event, item) => {
    if (!isLocalDownload(item.getURL(), backend.url)) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({
      title: "حفظ ملف برو ميديا",
      defaultPath: path.join(
        app.getPath("downloads"),
        path.basename(item.getFilename()),
      ),
    });
  });
  mainWindow.once("ready-to-show", () => {
    if (loadWindowState().maximized) mainWindow?.maximize();
    mainWindow?.show();
  });
  mainWindow.on("close", () => {
    try {
      fs.writeFileSync(
        path.join(app.getPath("userData"), "window-state.json"),
        JSON.stringify({
          ...mainWindow.getNormalBounds(),
          maximized: mainWindow.isMaximized(),
        }),
      );
    } catch (error) {
      console.error("Window state:", error.message);
    }
  });
  contents.on(
    "did-fail-load",
    (_event, code, description, _url, isMainFrame) => {
      if (isMainFrame && code !== -3 && networkConfig.mode === "client")
        openNetworkWindow(
          `تعذر تحميل الجهاز الرئيسي: ${description}. تحقق من الشبكة ثم أعد التشغيل.`,
        );
    },
  );
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(backend.url);
}

function loadWindowState() {
  try {
    const state = JSON.parse(
      fs.readFileSync(
        path.join(app.getPath("userData"), "window-state.json"),
        "utf8",
      ),
    );
    return {
      width: Number.isInteger(state.width)
        ? Math.max(900, Math.min(2400, state.width))
        : 1440,
      height: Number.isInteger(state.height)
        ? Math.max(640, Math.min(1600, state.height))
        : 960,
      maximized: state.maximized === true,
    };
  } catch {
    return { width: 1440, height: 960 };
  }
}
function openNetworkWindow(error = "") {
  if (error) networkError = error;
  if (networkWindow && !networkWindow.isDestroyed()) {
    networkWindow.show();
    networkWindow.focus();
    return;
  }
  networkWindow = new BrowserWindow({
    width: 880,
    height: 900,
    minWidth: 600,
    minHeight: 640,
    title: "برو ميديا — إعدادات التشغيل والشبكة",
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "network-preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false,
      partition: "network-settings",
    },
  });
  networkWindow.setMenuBarVisibility(false);
  const contents = networkWindow.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const name of ["will-navigate", "will-redirect"])
    contents.on(name, (event, url) => {
      if (url !== settingsURL) event.preventDefault();
    });
  contents.session.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false),
  );
  contents.session.setPermissionCheckHandler(() => false);
  contents.session.on("will-download", (event) => event.preventDefault());
  networkWindow.on("closed", () => {
    networkWindow = null;
  });
  networkWindow
    .loadFile(path.join(__dirname, "network.html"))
    .catch((error) => {
      dialog.showErrorBox("تعذر فتح إعدادات الشبكة", error.message);
      app.quit();
    });
}
function installNetworkIPC() {
  const handle = (channel, fn) =>
    ipcMain.handle(`desktop-network:${channel}`, async (event, ...args) => {
      if (!trustedSettingsSender(event, networkWindow, settingsURL))
        throw new Error("مصدر إعدادات الشبكة غير مسموح");
      return fn(...args);
    });
  handle("state", () => ({
    config: networkConfig || {
      mode: "standalone",
      serverPort: 3000,
      serverURL: "",
    },
    error: networkError,
    urls:
      networkConfig?.mode === "server" && backend
        ? Object.values(os.networkInterfaces())
            .flat()
            .filter((item) => item?.family === "IPv4" && !item.internal)
            .map((item) => `http://${item.address}:${backend.port}`)
        : [],
  }));
  handle("test", (input) => probeServer(input));
  handle("save", async (patch) => {
    if (savingNetwork) return { ok: false, error: "جارٍ حفظ الإعدادات" };
    savingNetwork = true;
    try {
      const next = validateNetworkConfig(patch);
      if (next.mode === "client") {
        const test = await probeServer(next.serverURL);
        if (!test.ok) return test;
      }
      const confirmed = await dialog.showMessageBox(networkWindow, {
        type: "question",
        title: "تغيير طريقة التشغيل",
        message:
          "هل حفظت عملك؟ سيُعاد تشغيل البرنامج وينقطع اتصال الأجهزة التابعة مؤقتًا إن كان هذا الجهاز خادمًا. لن تُنقل أو تُحذف أي قاعدة بيانات.",
        buttons: ["إلغاء", "حفظ وإعادة التشغيل"],
        defaultId: 0,
        cancelId: 0,
      });
      if (confirmed.response !== 1)
        return {
          ok: false,
          error: "تم إلغاء التغيير؛ الإعدادات والبيانات كما هي",
        };
      await saveNetworkConfig(app.getPath("userData"), next);
      // app.quit uses the normal graceful DB shutdown below (never app.exit).
      setTimeout(() => {
        app.relaunch();
        app.quit();
      }, 350);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    } finally {
      savingNetwork = false;
    }
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (networkWindow && !networkWindow.isDestroyed()) {
      networkWindow.show();
      networkWindow.focus();
    } else if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app
    .whenReady()
    .then(async () => {
      installNetworkIPC();
      installMenu();
      networkConfig = await loadNetworkConfig(app.getPath("userData"));
      // In client mode this callback is never invoked: no SQLite module is
      // imported, no data folder or local database is opened.
      backend = await connectDesktop({
        config: networkConfig,
        userData: app.getPath("userData"),
        startServer: async (options) => {
          await mkdir(options.dataDir, { recursive: true });
          const { startServer } = await import(
            pathToFileURL(path.join(root, "server.js")).href
          );
          return startServer(options);
        },
      });
      installMenu();
      await createWindow();
    })
    .catch((error) => {
      networkError =
        error.code === "EADDRINUSE"
          ? "المنفذ مستخدم. أغلق الخادم الآخر أو غيّر المنفذ من الإعدادات. لم يتم الاتصال بالخادم الموجود."
          : error.message;
      openNetworkWindow(networkError);
    });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (!backend || quitting) return;
    event.preventDefault();
    quitting = true;
    backend
      .close()
      .catch((error) => console.error("Server shutdown:", error))
      .finally(() => app.quit());
  });
}
