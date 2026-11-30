// Desktop-only configuration and connection orchestration; no Electron or DB
// import here. In client mode even importing server.js must never happen.
const path = require("node:path");
const fs = require("node:fs/promises");
const http = require("node:http");
const https = require("node:https");
const { desktopOptions } = require("./config.cjs");
const APP_ID = "sd.promedia.office";
const modes = ["standalone", "server", "client"];

function normalizeServerURL(input) {
  let value = String(input || "").trim();
  if (!value || value.length > 2048)
    throw new Error("اكتب عنوان الجهاز الرئيسي");
  if (!/^[a-z][a-z\d+.-]*:/i.test(value) || /^[^/:]+:\d+(?:\/)?$/.test(value))
    value = `http://${value}`;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("عنوان الخادم غير صالح");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("اكتب أصل عنوان HTTP أو HTTPS فقط، دون مسار أو كلمة مرور");
  if (
    url.protocol === "http:" &&
    !url.port &&
    !/^https?:\/\//i.test(String(input).trim())
  )
    url.port = "3000";
  return url.origin;
}
function validateNetworkConfig(value) {
  if (!value || !modes.includes(value.mode))
    throw new Error("وضع التشغيل غير صالح");
  const port = value.serverPort ?? 3000;
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("المنفذ يجب أن يكون عددًا صحيحًا بين 1024 و65535");
  return {
    mode: value.mode,
    serverPort: port,
    serverURL: value.serverURL
      ? normalizeServerURL(value.serverURL)
      : value.mode === "client"
        ? normalizeServerURL("")
        : "",
  };
}
async function loadNetworkConfig(userData, env = process.env) {
  const filename = path.join(userData, "desktop-network.json");
  try {
    return validateNetworkConfig(
      JSON.parse(await fs.readFile(filename, "utf8")),
    );
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new Error(
        `تعذر قراءة إعدادات الشبكة: ${error.message}. افتح إعدادات الشبكة لتصحيحها؛ لم تتغير قاعدة البيانات.`,
      );
  }
  // Preserve the historical LAN listener for existing installations, including
  // custom data directories/ports. New installations are private by default.
  const options = desktopOptions(userData, env);
  let existing = false;
  try {
    await fs.access(path.join(options.dataDir, "bromedia.sqlite"));
    existing = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  // Persist the inferred mode BEFORE the first SQLite start. Otherwise a new
  // standalone install would look like a legacy server on its second launch.
  return saveNetworkConfig(userData, {
    mode: existing || env.PRO_MEDIA_PORT ? "server" : "standalone",
    serverPort: options.port,
    serverURL: "",
  });
}
async function saveNetworkConfig(userData, value) {
  const config = validateNetworkConfig(value);
  await fs.mkdir(userData, { recursive: true });
  const filename = path.join(userData, "desktop-network.json"),
    temporary = filename + ".tmp";
  try {
    await fs.writeFile(temporary, JSON.stringify(config, null, 2), {
      mode: 0o600,
    });
    await fs.rename(temporary, filename);
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {});
  }
  return config;
}
function probeServer(input, { timeout = 5000 } = {}) {
  return new Promise((resolve) => {
    let base;
    try {
      base = normalizeServerURL(input);
    } catch (error) {
      resolve({ ok: false, error: error.message });
      return;
    }
    let settled = false;
    let timer;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const url = new URL(base + "/api/desktop-health");
    const request = (url.protocol === "https:" ? https : http).get(
      url,
      { headers: { Accept: "application/json" } },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
          if (body.length > 16384) {
            finish({ ok: false, error: "رد الخادم أكبر من المتوقع" });
            response.destroy();
            request.destroy();
          }
        });
        response.on("error", () =>
          finish({ ok: false, error: "انقطع الاتصال بالخادم" }),
        );
        response.on("end", () => {
          try {
            const info = JSON.parse(body);
            if (
              response.statusCode !== 200 ||
              info.appId !== APP_ID ||
              info.protocol !== 1 ||
              info.ok !== true
            )
              throw new Error();
            finish({ ok: true, url: base });
          } catch {
            finish({
              ok: false,
              error: "العنوان لا يعرض خادم برو ميديا المتوافق",
            });
          }
        });
      },
    );
    request.on("error", () =>
      finish({
        ok: false,
        error:
          "تعذر الاتصال؛ تأكد من تشغيل الجهاز الرئيسي والشبكة وجدار الحماية",
      }),
    );
    // Total deadline, not a socket-idle timeout. Do not follow redirects or
    // disable TLS verification, even if a remote service asks us to do so.
    timer = setTimeout(() => {
      finish({ ok: false, error: "انتهت مهلة الاتصال بالجهاز الرئيسي" });
      request.destroy();
    }, timeout);
  });
}
async function connectDesktop({
  config,
  userData,
  env = process.env,
  startServer,
  probe = probeServer,
}) {
  config = validateNetworkConfig(config);
  if (config.mode === "client") {
    const result = await probe(config.serverURL);
    if (!result.ok)
      throw new Error(result.error || "تعذر الاتصال بالجهاز الرئيسي");
    return {
      url: config.serverURL,
      dataDir: null,
      host: null,
      port: null,
      close: async () => {},
    };
  }
  const options = desktopOptions(userData, env);
  return startServer({
    ...options,
    host: config.mode === "server" ? "0.0.0.0" : "127.0.0.1",
    port: config.mode === "server" ? config.serverPort : 0,
  });
}
function trustedSettingsSender(event, window, settingsURL) {
  return Boolean(
    window &&
    !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame &&
    event.senderFrame.url === settingsURL,
  );
}
module.exports = {
  APP_ID,
  normalizeServerURL,
  validateNetworkConfig,
  loadNetworkConfig,
  saveNetworkConfig,
  probeServer,
  connectDesktop,
  trustedSettingsSender,
};
