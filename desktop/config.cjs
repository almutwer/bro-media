const path = require("node:path");

function desktopOptions(userData, env = process.env) {
  const rawPort = String(env.PRO_MEDIA_PORT || "3000");
  if (
    !/^\d+$/.test(rawPort) ||
    Number(rawPort) < 1 ||
    Number(rawPort) > 65535
  ) {
    throw new Error("PRO_MEDIA_PORT must be a port between 1 and 65535.");
  }
  return {
    port: Number(rawPort),
    host: "0.0.0.0",
    dataDir: env.PRO_MEDIA_DATA_DIR
      ? path.resolve(env.PRO_MEDIA_DATA_DIR)
      : path.join(userData, "data"),
    seedDemo: env.PRO_MEDIA_DEMO === "true",
    dev: false,
  };
}

function isLocalURL(url, origin) {
  try {
    const parsed = new URL(url);
    return (
      ["http:", "https:"].includes(parsed.protocol) && parsed.origin === origin
    );
  } catch {
    return false;
  }
}

function isLocalDownload(url, origin) {
  return isLocalURL(url.startsWith("blob:") ? url.slice(5) : url, origin);
}

module.exports = { desktopOptions, isLocalURL, isLocalDownload };
