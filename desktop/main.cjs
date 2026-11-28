const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { mkdir, writeFile } = require("node:fs/promises");
const { desktopOptions, isLocalURL, isLocalDownload } = require("./config.cjs");

app.setName("PRO MEDIA");
app.setAppUserModelId("sd.promedia.office");
// Stable across versions and outside app.asar / Program Files.
app.setPath("userData", path.join(app.getPath("appData"), "PRO MEDIA"));

let mainWindow;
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
          click: action(() => shell.openExternal(backend.url)),
        },
        {
          label: "فتح مجلد قاعدة البيانات",
          click: action(() => shell.openPath(backend.dataDir)),
        },
        { type: "separator" },
        { label: "خروج", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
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
              detail: `المبيعات والمخزون وإدارة الأعمال\n\nالبيانات: ${backend.dataDir}\nالخادم المحلي: ${backend.url}\n\nأبقِ التطبيق مفتوحًا عند الاتصال من أجهزة الشركة. استخدم شبكة خاصة موثوقة فقط؛ لا توجد حسابات دخول في هذه النسخة.`,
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
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    show: false,
    title: "PRO MEDIA | برو ميديا",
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
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(backend.url);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app
    .whenReady()
    .then(async () => {
      const options = desktopOptions(app.getPath("userData"));
      await mkdir(options.dataDir, { recursive: true });
      const { startServer } = await import(
        pathToFileURL(path.join(root, "server.js")).href
      );
      backend = await startServer(options);
      installMenu();
      await createWindow();
    })
    .catch((error) => {
      dialog.showErrorBox(
        "تعذر تشغيل برو ميديا",
        error.code === "EADDRINUSE"
          ? "المنفذ مستخدم بالفعل. أغلق خادم برو ميديا الآخر أو غيّر PRO_MEDIA_PORT ثم أعد التشغيل. لم يتم الاتصال بالخادم الموجود أو تغيير بياناته."
          : `تعذر بدء التطبيق. تأكد من صلاحية الكتابة في مجلد البيانات.\n\n${error.message}`,
      );
      app.quit();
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
