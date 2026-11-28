import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifySourceArchive } from "./archive-lib.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const filename =
  process.argv[2] ||
  path.join(root, "artifacts", `PRO-MEDIA-Electron-${pkg.version}.zip`);
const result = verifySourceArchive(await readFile(filename));
console.log(
  `Verified ${result.name}: ${Object.keys(result.files).length} files; all SHA-256 hashes match.`,
);
