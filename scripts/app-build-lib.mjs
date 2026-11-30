import path from "node:path";
import { createReadStream, createWriteStream } from "node:fs";
import {
  readFile,
  writeFile,
  readdir,
  lstat,
  mkdir,
  mkdtemp,
  rm,
  rename,
  open,
} from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { pipeline } from "node:stream/promises";
import yazl from "yazl";
import yauzl from "yauzl";
const require = createRequire(import.meta.url);
const prefix = "PRO-MEDIA/";
const manifestName = prefix + "APPLICATION-MANIFEST.json";
const privateFile =
  /(^|\/)(data|data-company|\.git|\.arena)(\/|$)|\.sqlite(?:-(?:wal|shm))?$|(^|\/)setup-token\.txt$|(^|\/)\.env(?:\.|$)/i;
const hashFile = async (filename) => {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(filename)) h.update(chunk);
  return h.digest("hex");
};
const requiredRuntime = ["PRO MEDIA.exe", "resources/app.asar", "icudtl.dat"];
function safeName(name) {
  return (
    name.startsWith(prefix) &&
    !name.includes("\\") &&
    !name.split("/").includes("..") &&
    !name.includes(":") &&
    !privateFile.test(name.slice(prefix.length))
  );
}
async function collectFiles(directory, relative = "") {
  const files = [];
  for (const name of (await readdir(path.join(directory, relative))).sort()) {
    const rel = relative ? `${relative}/${name}` : name;
    if (!safeName(prefix + rel))
      throw new Error(`Private or unsafe file in application: ${rel}`);
    const stat = await lstat(path.join(directory, rel));
    if (stat.isSymbolicLink())
      throw new Error(`Symlinks are not allowed in the Windows bundle: ${rel}`);
    if (stat.isDirectory()) files.push(...(await collectFiles(directory, rel)));
    else if (stat.isFile())
      files.push({
        name: rel,
        size: stat.size,
        sha256: await hashFile(path.join(directory, rel)),
      });
    else throw new Error(`Unsupported file: ${rel}`);
  }
  return files;
}
export async function validateWindowsApplication(directory) {
  for (const filename of requiredRuntime)
    if (!(await lstat(path.join(directory, filename))).isFile())
      throw new Error(`Missing runtime file: ${filename}`);
  const locales = await readdir(path.join(directory, "locales"));
  if (!locales.some((name) => name.endsWith(".pak")))
    throw new Error("Windows runtime has no locale packs");
  // Inspect basic PE identity without running resedit or changing EXE resources.
  const exe = await open(path.join(directory, "PRO MEDIA.exe"), "r");
  try {
    const dos = Buffer.alloc(64);
    await exe.read(dos, 0, 64, 0);
    if (dos.toString("ascii", 0, 2) !== "MZ")
      throw new Error("Invalid Windows executable");
    const offset = dos.readUInt32LE(60),
      stat = await exe.stat();
    if (offset < 64 || offset + 26 > stat.size)
      throw new Error("Invalid Windows PE header");
    const pe = Buffer.alloc(26);
    await exe.read(pe, 0, 26, offset);
    if (
      pe.toString("binary", 0, 4) !== "PE\0\0" ||
      pe.readUInt16LE(4) !== 0x8664 ||
      pe.readUInt16LE(24) !== 0x20b
    )
      throw new Error("Expected a Windows x64 executable");
  } finally {
    await exe.close();
  }
  const builderRequire = createRequire(
    require.resolve("app-builder-lib/package.json"),
  );
  const asar = builderRequire("@electron/asar");
  const filename = path.join(directory, "resources", "app.asar");
  const names = asar
    .listPackage(filename)
    .map((name) => name.replaceAll("\\", "/").replace(/^\//, ""));
  for (const item of [
    "package.json",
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
  ])
    if (!names.includes(item))
      throw new Error(`Missing application code in app.asar: ${item}`);
  if (
    names.some(
      (name) =>
        /^(data|data-company|\.arena|\.git)\//.test(name) ||
        /\.sqlite(?:-(wal|shm))?$|(^|\/)setup-token\.txt$/.test(name),
    )
  )
    throw new Error("Private data found inside app.asar");
  const pkg = JSON.parse(
    asar.extractFile(filename, "package.json").toString("utf8"),
  );
  if (pkg.main !== "desktop/main.cjs")
    throw new Error("Unexpected Electron entry point");
}
export async function createWindowsZip({ directory, outputFile, version }) {
  const source = path.resolve(directory),
    target = path.resolve(outputFile);
  if (target === source || target.startsWith(source + path.sep))
    throw new Error("ZIP output cannot be inside its source folder");
  const files = await collectFiles(source);
  for (const name of requiredRuntime)
    if (!files.some((file) => file.name === name))
      throw new Error(`Incomplete Windows bundle: ${name}`);
  const manifest = {
    version,
    platform: "win32",
    arch: "x64",
    kind: "Extract-and-run application; not an installer",
    files: Object.fromEntries(
      files.map(({ name, ...metadata }) => [name, metadata]),
    ),
  };
  const zip = new yazl.ZipFile();
  const output = createWriteStream(target, { flags: "wx" });
  const done = pipeline(zip.outputStream, output);
  zip.on("error", (error) => zip.outputStream.destroy(error));
  try {
    zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), manifestName);
    for (const file of files)
      zip.addFile(path.join(source, file.name), prefix + file.name, {
        compressionLevel: 6,
      });
    zip.end();
    await done;
  } catch (error) {
    zip.outputStream.destroy(error);
    await done.catch(() => {});
    await rm(target, { force: true });
    throw error;
  }
  return { files: files.length + 1 };
}
export async function verifyWindowsZip(filename) {
  const zip = await new Promise((resolve, reject) =>
    yauzl.open(
      filename,
      {
        lazyEntries: true,
        autoClose: false,
        validateEntrySizes: true,
        strictFileNames: true,
      },
      (error, file) => (error ? reject(error) : resolve(file)),
    ),
  );
  const actual = new Map();
  let manifest;
  let total = 0;
  try {
    await new Promise((resolve, reject) => {
      zip.once("error", reject);
      zip.once("end", resolve);
      zip.on("entry", (entry) => {
        (async () => {
          if (
            !safeName(entry.fileName) ||
            entry.fileName.endsWith("/") ||
            actual.has(entry.fileName)
          )
            throw new Error(`Unsafe or repeated ZIP entry: ${entry.fileName}`);
          total += entry.uncompressedSize;
          if (entry.uncompressedSize > 4 * 1024 ** 3 || total > 8 * 1024 ** 3)
            throw new Error("Windows ZIP exceeds supported size limits");
          const stream = await new Promise((res, rej) =>
            zip.openReadStream(entry, (error, s) =>
              error ? rej(error) : res(s),
            ),
          );
          const h = createHash("sha256");
          let size = 0;
          const chunks = [];
          for await (const chunk of stream) {
            h.update(chunk);
            size += chunk.length;
            if (entry.fileName === manifestName) {
              if (size > 8 * 1024 ** 2)
                throw new Error("Application manifest too large");
              chunks.push(chunk);
            }
          }
          if (size !== entry.uncompressedSize)
            throw new Error("Truncated ZIP entry");
          actual.set(entry.fileName, { size, sha256: h.digest("hex") });
          if (entry.fileName === manifestName)
            manifest = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          zip.readEntry();
        })().catch(reject);
      });
      zip.readEntry();
    });
    if (
      !manifest ||
      manifest.platform !== "win32" ||
      manifest.arch !== "x64" ||
      !manifest.files ||
      actual.size !== Object.keys(manifest.files).length + 1
    )
      throw new Error("Invalid Windows application manifest");
    for (const name of requiredRuntime)
      if (!manifest.files[name])
        throw new Error(`Missing runtime entry: ${name}`);
    for (const [name, expected] of Object.entries(manifest.files)) {
      const found = actual.get(prefix + name);
      if (
        !safeName(prefix + name) ||
        !found ||
        found.size !== expected.size ||
        found.sha256 !== expected.sha256
      )
        throw new Error(`ZIP verification failed: ${name}`);
    }
    return manifest;
  } finally {
    await new Promise((resolve) => {
      zip.once("close", resolve);
      zip.close();
    });
  }
}
async function takeBuildLock(outputDir) {
  const filename = path.join(outputDir, ".app-build.lock"),
    token = randomUUID();
  for (let attempt = 0; attempt < 2; attempt++) {
    let handle;
    try {
      handle = await open(filename, "wx");
      await handle.writeFile(JSON.stringify({ pid: process.pid, token }));
      await handle.close();
      return async () => {
        try {
          const saved = JSON.parse(await readFile(filename, "utf8"));
          if (saved.token === token) await rm(filename, { force: true });
        } catch {}
      };
    } catch (error) {
      await handle?.close().catch(() => {});
      if (error.code !== "EEXIST") throw error;
      let saved;
      try {
        saved = JSON.parse(await readFile(filename, "utf8"));
      } catch {
        throw new Error(
          "A previous build lock is incomplete. Close other builds, then remove release/.app-build.lock and retry.",
        );
      }
      try {
        process.kill(saved.pid, 0);
      } catch (e) {
        if (e.code === "ESRCH") {
          await rm(filename, { force: true });
          continue;
        }
      }
      throw new Error(
        "Another app:build is already running. Wait for it to finish.",
      );
    }
  }
  throw new Error("Could not acquire the application build lock");
}
export async function buildApplication({
  root,
  log = console.log,
  buildWeb,
  packageApp,
} = {}) {
  root = path.resolve(root);
  const pkg = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(pkg.version))
    throw new Error("Invalid application version");
  const outputDir = path.join(root, "release");
  await mkdir(outputDir, { recursive: true });
  const releaseLock = await takeBuildLock(outputDir);
  let stage, partial;
  try {
    stage = await mkdtemp(path.join(outputDir, ".app-stage-"));
    log("[2/5] Building the Arabic application...");
    if (buildWeb) await buildWeb(root);
    else {
      const vite = await import("vite");
      await vite.build({ root, configFile: path.join(root, "vite.config.js") });
    }
    log("[3/5] Packaging Windows x64 (no NSIS, no PE resource editor)...");
    const configFile = path.join(stage, "builder.json");
    await writeFile(
      configFile,
      JSON.stringify({
        extends: path.join(root, "electron-builder.app.yml"),
        directories: { output: stage },
      }),
    );
    const options = { projectDir: root, config: configFile, publish: "never" };
    if (packageApp) await packageApp({ root, stage, options });
    else {
      const { build, Platform, Arch } = await import("electron-builder");
      await build({
        ...options,
        targets: Platform.WINDOWS.createTarget("dir", Arch.x64),
      });
    }
    const directory = path.join(stage, "win-unpacked");
    await validateWindowsApplication(directory);
    await writeFile(
      path.join(directory, "READ-ME-FIRST.txt"),
      "\ufeffبرو ميديا — تشغيل Windows\r\nفك ملف ZIP كاملًا، ثم افتح PRO MEDIA.exe من داخل مجلد PRO-MEDIA.\r\nلا تنقل EXE وحده؛ جميع الملفات والمجلدات المرفقة مطلوبة.\r\nلا يحتاج جهاز التشغيل Node.js أو npm. هذه حزمة تشغيل وليست مثبّتًا.\r\nالبيانات محفوظة خارج الحزمة: %APPDATA%\\PRO MEDIA\\data\\bromedia.sqlite\r\nلأجهزة الموظفين استخدم متصفح عنوان الخادم بدل تشغيل قاعدة مستقلة.\r\n",
    );
    const output = path.join(
      outputDir,
      `PRO-MEDIA-${pkg.version}-Windows-x64.zip`,
    );
    partial = path.join(outputDir, `.app-${randomUUID()}.partial`);
    log("[4/5] Creating ZIP with Node.js streaming compression...");
    await createWindowsZip({
      directory,
      outputFile: partial,
      version: pkg.version,
    });
    log("[5/5] Verifying every packaged file...");
    const manifest = await verifyWindowsZip(partial),
      sha256 = await hashFile(partial);
    // Only publish after a successful full verification. Never remove user data
    // or the previous artifact before reaching this point.
    await rename(partial, output);
    partial = null;
    return { output, sha256, files: Object.keys(manifest.files).length + 1 };
  } finally {
    if (partial) await rm(partial, { force: true }).catch(() => {});
    if (stage)
      await rm(stage, { recursive: true, force: true }).catch(() => {});
    await releaseLock();
  }
}
