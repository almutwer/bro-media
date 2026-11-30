import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import {
  getConfig,
  validateConfiguration,
} from "app-builder-lib/out/util/config/config.js";
import { DebugLogger } from "builder-util";
import { Platform } from "app-builder-lib";
import { WinPackager } from "app-builder-lib/out/winPackager.js";
import { createElectronFrameworkSupport } from "app-builder-lib/out/electron/ElectronFramework.js";
import { addWinAsarIntegrity } from "app-builder-lib/out/electron/electronWin.js";
const require = createRequire(import.meta.url);
const builderRequire = createRequire(
  require.resolve("app-builder-lib/package.json"),
);
const { NtExecutable, NtExecutableResource, Resource } =
  builderRequire("resedit");
const { Format } = builderRequire("pe-library");

// A deliberately non-runnable PE fixture, not a downloaded Electron executable.
// A non-relocation section after .rsrc reproduces the exact reported parser error.
function unsupportedLayout() {
  const exe = NtExecutable.createEmpty(false, false);
  const resources = NtExecutableResource.from(exe);
  const version = Resource.VersionInfo.createEmpty();
  version.setStringValues(
    { lang: 1033, codepage: 1200 },
    { FileVersion: "1.1.0", ProductVersion: "1.1.0" },
  );
  version.outputToResourceEntries(resources.entries);
  resources.outputResource(exe);
  exe.setSectionByEntry(Format.ImageDirectoryEntry.Debug, {
    info: {
      name: ".debug",
      virtualSize: 512,
      virtualAddress: 0,
      sizeOfRawData: 512,
      pointerToRawData: 0,
      pointerToRelocations: 0,
      pointerToLineNumbers: 0,
      numberOfRelocations: 0,
      numberOfLineNumbers: 0,
      characteristics: 0x40000040,
    },
    data: new ArrayBuffer(512),
  });
  return Buffer.from(exe.generate());
}

test("Windows compatibility profile is opt-in, valid, and retains runtime files and persistent app identity", async () => {
  const normal = await getConfig(process.cwd());
  const compat = await getConfig(process.cwd(), "electron-builder.compat.yml");
  await validateConfiguration(compat, new DebugLogger(false));
  assert.notEqual(normal.disableAsarIntegrity, true);
  assert.notEqual(normal.win.signAndEditExecutable, false);
  assert.equal(compat.disableAsarIntegrity, true);
  assert.equal(compat.win.signAndEditExecutable, false);
  assert.equal(compat.asar, true); // Do not unpack the application as an unrelated workaround.
  assert.equal(compat.forceCodeSigning, false);
  assert.notEqual(
    compat.electronFuses?.enableEmbeddedAsarIntegrityValidation,
    true,
  );
  assert.equal(compat.appId, normal.appId);
  assert.equal(compat.productName, normal.productName);
  assert.equal(compat.nsis.deleteAppDataOnUninstall, false);
  assert.equal(compat.nsis.allowToChangeInstallationDirectory, true);
  assert.equal(normal.directories.output, "release");
  assert.equal(compat.directories.output, "release-compat");
  assert.match(compat.nsis.artifactName, /-compat\./);
  const filters = compat.files.flatMap((item) =>
    typeof item === "string" ? [item] : item.filter,
  );
  for (const file of [
    "server.js",
    "commerce.js",
    "auth.js",
    "workflow.js",
    "dist/**/*",
    "desktop/**/*",
  ])
    assert.ok(filters.includes(file), file);
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.match(
    pkg.scripts["desktop:win:compat"],
    /--config electron-builder\.compat\.yml --win nsis --x64/,
  );
  assert.match(
    pkg.scripts["desktop:unpacked:compat"],
    /--config electron-builder\.compat\.yml --win --x64 --dir/,
  );
});

test("compatibility flags bypass both failing PE resource-editing paths without modifying EXE bytes", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "promedia-pe-compat-"));
  try {
    const bytes = unsupportedLayout();
    const original = path.join(directory, "electron.exe");
    await writeFile(original, bytes);
    await assert.rejects(
      addWinAsarIntegrity(original, {}),
      /After Resource section, sections except for relocation are not supported/,
    );
    assert.deepEqual(await readFile(original), bytes);
    const config = await getConfig(
      process.cwd(),
      "electron-builder.compat.yml",
    );
    const framework = await createElectronFrameworkSupport(
      { ...config, electronVersion: "45.5.0" },
      {},
    );
    const packager = {
      config,
      platformSpecificBuildOptions: config.win,
      platform: Platform.WINDOWS,
      appInfo: { productFilename: "PRO MEDIA" },
    };
    // This mirrors the documented disableAsarIntegrity gate in PlatformPackager.
    await framework.beforeCopyExtraFiles({
      packager,
      appOutDir: directory,
      asarIntegrity: config.disableAsarIntegrity ? null : {},
      platformName: "win32",
    });
    const renamed = path.join(directory, "PRO MEDIA.exe");
    assert.deepEqual(await readFile(renamed), bytes);
    // The later icon/version editing step must also be skipped, not only integrity.
    const result = await WinPackager.prototype.signApp.call(
      {
        appInfo: packager.appInfo,
        platformSpecificBuildOptions: config.win,
        forceCodeSigning: config.forceCodeSigning,
        signAndEditResources() {
          throw new Error("Resource editing must not run");
        },
      },
      { appOutDir: directory },
      true,
    );
    assert.equal(result, false);
    assert.deepEqual(await readFile(renamed), bytes);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
