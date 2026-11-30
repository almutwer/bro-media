// Optional ZIP fallback bootstrap only; the default app:build uses the pharmacy's
// direct npm/CLI flow. This fallback can install dependencies from a fresh source
// ZIP. npm is invoked as JS, never via a shell/.cmd.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function assertSupportedNode(version = process.versions.node) {
  const [major, minor] = version.split(".").map(Number);
  if (!(major > 22 || (major === 22 && minor >= 13)))
    throw new Error(
      "Install Node.js 24 LTS (minimum 22.13), then run npm run app:build:zip again.",
    );
}
export function runNodeCommand(
  script,
  args,
  { cwd = root, quiet = false, env = process.env } = {},
) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    // Consume probes without holding unbounded log data in memory.
    if (quiet) {
      child.stdout.resume();
      child.stderr.resume();
    }
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}
export async function ensureBuildDependencies({
  projectDir = root,
  npmCli = process.env.npm_execpath,
  run = runNodeCommand,
  log = console.log,
} = {}) {
  if (!npmCli || !existsSync(npmCli))
    throw new Error("Start the ZIP fallback with npm run app:build:zip");
  const options = { cwd: projectDir, quiet: true };
  const probe = await run(
    npmCli,
    ["ls", "--depth=0", "--include=dev", "--json"],
    options,
  );
  if (probe.code === 0) return;
  log("[1/5] Installing the locked project dependencies (first build)...");
  const installed = await run(
    npmCli,
    ["ci", "--include=dev", "--no-audit", "--no-fund"],
    {
      cwd: projectDir,
      env: { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: "1" },
    },
  );
  // electron-builder downloads the target Windows runtime itself. Avoid also
  // downloading an unused host Electron during dependency installation.
  if (installed.code !== 0)
    throw new Error(
      `Dependency installation failed (${installed.signal || installed.code}). Check the connection and retry the same command.`,
    );
}
export async function main() {
  assertSupportedNode();
  await ensureBuildDependencies();
  const { buildApplication } = await import("./app-build-lib.mjs");
  const result = await buildApplication({ root });
  console.log(
    `\nBUILD COMPLETE\n${result.output}\nSHA-256: ${result.sha256}\n\nExtract the entire ZIP, then open PRO-MEDIA\\PRO MEDIA.exe.\nNo installer or Node.js is required on the target Windows PC.\nThe database stays in %APPDATA%\\PRO MEDIA\\data.\n`,
  );
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(
      `\nBUILD FAILED: ${error.message}\nYour database and any previous verified ZIP were not intentionally removed.\nRetry: npm run app:build:zip`,
    );
    process.exitCode = 1;
  });
}
