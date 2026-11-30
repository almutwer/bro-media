import { readdir, readFile, lstat, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";

const files = [
  "package.json",
  "package-lock.json",
  "electron-builder.yml",
  "electron-builder.base.yml",
  "electron-builder.compat.yml",
  "electron-builder.app.yml",
  "index.html",
  "vite.config.js",
  "playwright.config.js",
  "server.js",
  "commerce.js",
  "auth.js",
  "employees.js",
  "modules.js",
  "workflow.js",
  "README.md",
  "ELECTRON-SETUP.md",
  "BUILD-WINDOWS.cmd",
  ".gitignore",
];
const folders = ["src", "public", "desktop", "scripts", "tests", "dist"];
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function createSourceArchive(
  root,
  outputDir = path.join(root, "artifacts"),
) {
  const pkg = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  const name = `PRO-MEDIA-Electron-${pkg.version}`;
  const entries = {},
    manifest = {};
  async function add(relative) {
    const filename = path.join(root, relative);
    const stat = await lstat(filename);
    if (stat.isSymbolicLink())
      throw new Error(`Refusing symlink in archive: ${relative}`);
    if (stat.isDirectory()) {
      for (const entry of (await readdir(filename)).sort())
        await add(`${relative}/${entry}`);
    } else {
      // Defense in depth: a future temporary file must not leak into the archive.
      if (
        /(^|\/)(node_modules|data|data-company|\.git|\.arena|release|artifacts)(\/|$)|\.sqlite(?:-(?:wal|shm))?$|(^|\/)\.env(?:\.|$)|\.log$/.test(
          relative,
        )
      ) {
        throw new Error(
          `Private or generated file in source tree: ${relative}`,
        );
      }
      const bytes = await readFile(filename);
      entries[`${name}/${relative}`] = bytes;
      manifest[relative] = { size: bytes.length, sha256: hash(bytes) };
    }
  }
  for (const file of [...files, ...folders]) await add(file);
  if (!manifest["dist/index.html"])
    throw new Error("Run npm run build before creating the ZIP.");
  entries[`${name}/ARCHIVE-MANIFEST.json`] = strToU8(
    JSON.stringify(
      {
        name,
        version: pkg.version,
        kind: "Electron-ready source project (not a compiled installer)",
        note: "No database, credentials, node_modules, Electron runtime, or installers are included.",
        files: manifest,
      },
      null,
      2,
    ),
  );
  await mkdir(outputDir, { recursive: true });
  const output = path.join(outputDir, `${name}.zip`);
  const bytes = zipSync(entries, { level: 6 });
  verifySourceArchive(bytes);
  await writeFile(output, bytes);
  return {
    output,
    size: bytes.length,
    sha256: hash(bytes),
    files: Object.keys(entries).length,
  };
}

export function verifySourceArchive(bytes) {
  const entries = unzipSync(bytes);
  const names = Object.keys(entries);
  const manifestFile = names.find((name) =>
    name.endsWith("/ARCHIVE-MANIFEST.json"),
  );
  if (!manifestFile) throw new Error("Missing archive manifest.");
  const manifest = JSON.parse(strFromU8(entries[manifestFile]));
  if (names.length !== Object.keys(manifest.files).length + 1)
    throw new Error("Unexpected archive entries.");
  for (const [name, expected] of Object.entries(manifest.files)) {
    const data = entries[`${manifest.name}/${name}`];
    if (
      !data ||
      data.length !== expected.size ||
      hash(data) !== expected.sha256
    )
      throw new Error(`Archive verification failed: ${name}`);
  }
  return manifest;
}
