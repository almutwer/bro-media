// Pharmacy-style Windows installer flow. Keep the dependency bootstrap built-in
// only, so `npm run app:build` also works from a fresh source archive.
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { assertSupportedNode, ensureBuildDependencies } from "./build-app.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildDesktop({
  projectDir = root,
  buildWeb,
  packageApp,
  log = console.log,
} = {}) {
  log("[1/2] Building PRO MEDIA...");
  if (buildWeb) await buildWeb(projectDir);
  else {
    const vite = await import("vite");
    await vite.build({
      root: projectDir,
      configFile: path.join(projectDir, "vite.config.js"),
    });
  }
  log("[2/2] Building the Windows x64 installer...");
  const options = {
    projectDir,
    config: path.join(projectDir, "electron-builder.yml"),
    publish: "never",
  };
  if (packageApp) return packageApp(options);
  const { build, Platform, Arch } = await import("electron-builder");
  // Explicit NSIS target: the normal command builds ONE installer, not an
  // implicit collection of platform targets or a portable NSIS executable.
  return build({
    ...options,
    targets: Platform.WINDOWS.createTarget("nsis", Arch.x64),
  });
}
export async function main() {
  assertSupportedNode();
  await ensureBuildDependencies();
  await buildDesktop();
  const pkg = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  console.log(
    `\nBUILD COMPLETE: release/PRO-MEDIA-Setup-${pkg.version}-x64.exe\nInstall it and open PRO MEDIA. Node.js is not required on the destination PC.\nUser data stays in %APPDATA%\\PRO MEDIA\\data.\n`,
  );
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(
      `\nBUILD FAILED: ${error.message}\nYour application data was not removed.\n`,
    );
    process.exitCode = 1;
  });
}
