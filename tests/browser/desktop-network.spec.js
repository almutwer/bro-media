import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";

test("desktop network settings offer three modes and save client configuration through the narrow bridge", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.proMediaNetwork = {
      state: async () => ({
        config: { mode: "standalone", serverPort: 3000, serverURL: "" },
        urls: [],
        error: "",
      }),
      test: async (url) => ({
        ok: url === "http://192.168.1.20:3000",
        error: "تعذر الاتصال",
      }),
      save: async (config) => {
        window.savedNetworkConfig = config;
        return { ok: true };
      },
    };
  });
  await page.goto(pathToFileURL(path.resolve("desktop/network.html")).href);
  await expect(
    page.getByRole("heading", { name: "إعدادات التشغيل والشبكة" }),
  ).toBeVisible();
  await expect(page.locator('input[value="standalone"]')).toBeChecked();
  await expect(page.locator("#server-fields")).toBeHidden();
  await expect(page.locator("#client-fields")).toBeHidden();
  await page.locator('input[value="server"]').check();
  await expect(page.getByLabel("منفذ الجهاز الرئيسي")).toBeVisible();
  await page.locator('input[value="client"]').check();
  await expect(page.locator("#server-fields")).toBeHidden();
  await page
    .getByLabel("عنوان الجهاز الرئيسي")
    .fill("http://192.168.1.20:3000");
  await page.getByRole("button", { name: "اختبار الاتصال" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "تم الاتصال بخادم برو ميديا بنجاح",
  );
  await page.getByRole("button", { name: "حفظ وإعادة تشغيل البرنامج" }).click();
  await expect(page.getByRole("status")).toContainText("تم الحفظ");
  expect(await page.evaluate(() => window.savedNetworkConfig)).toEqual({
    mode: "client",
    serverPort: 3000,
    serverURL: "http://192.168.1.20:3000",
  });
});

test("desktop network settings display failed probes and load errors as text rather than HTML", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.proMediaNetwork = {
      state: async () => ({
        config: { mode: "client", serverPort: 3000, serverURL: "192.168.1.20" },
        urls: [],
        error: "<b>الخادم متوقف</b>",
      }),
      test: async () => ({ ok: false, error: "تعذر الاتصال بالخادم" }),
      save: async () => ({ ok: false, error: "تم إلغاء التغيير" }),
    };
  });
  await page.goto(pathToFileURL(path.resolve("desktop/network.html")).href);
  await expect(page.getByRole("status")).toHaveText("<b>الخادم متوقف</b>");
  await expect(page.locator("#status b")).toHaveCount(0);
  await page.getByRole("button", { name: "اختبار الاتصال" }).click();
  await expect(page.getByRole("status")).toHaveText("تعذر الاتصال بالخادم");
  await expect(
    page.getByRole("button", { name: "اختبار الاتصال" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "حفظ وإعادة تشغيل البرنامج" }).click();
  await expect(page.getByRole("status")).toHaveText("تم إلغاء التغيير");
  await expect(
    page.getByRole("button", { name: "حفظ وإعادة تشغيل البرنامج" }),
  ).toBeEnabled();
});
