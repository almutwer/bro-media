import { fileURLToPath } from "node:url";
import path from "node:path";
import { createSourceArchive } from "./archive-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = await createSourceArchive(root);
console.log(
  `ZIP ready: ${result.output}\nFiles: ${result.files}\nSize: ${(result.size / 1024 / 1024).toFixed(2)} MB\nSHA-256: ${result.sha256}`,
);
