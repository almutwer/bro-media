import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  expect: { timeout: 15000 },
  timeout: 120000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    headless: true,
    actionTimeout: 20000,
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 1000 },
    launchOptions: process.env.CHROMIUM_EXECUTABLE_PATH
      ? {
          executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
          args: process.env.CHROMIUM_ARGS
            ? JSON.parse(process.env.CHROMIUM_ARGS)
            : ["--no-sandbox"],
        }
      : {},
  },
  webServer: {
    command: "npm start",
    url: "http://127.0.0.1:3100/api/data",
    reuseExistingServer: false,
    env: {
      PORT: "3100",
      DATA_DIR: mkdtempSync(path.join(tmpdir(), "bromedia-browser-")),
      SEED_DEMO: "true",
    },
  },
});
