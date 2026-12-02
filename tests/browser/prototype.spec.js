import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";

const prototype = pathToFileURL(path.resolve("prototype.html")).href;

test("single file opens offline without login, backend requests or missing images/fonts", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const requests = [],
    errors = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(prototype);
  await expect(
    page.getByRole("heading", { name: "لوحة المعلومات." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "لا توجد بيانات لعرضها" }),
  ).toBeVisible();
  await expect(page.locator(".welcome-copy #user-greeting")).toHaveText(
    "مرحبًا، أحمد محمد",
  );
  await expect(page.locator("body")).not.toContainText("نبني مساحة واضحة");
  await expect(page.locator("body")).not.toContainText("نموذج تطوير");
  await expect(page.locator("body")).not.toContainText("نصمّم أولًا");
  await expect(page.locator("body")).not.toContainText("نبدأ بالهيكل");
  await expect(page.locator("body")).not.toContainText("ليست النظام الفعلي");
  await expect(page.getByLabel("كلمة المرور", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("navigation").getByRole("link")).toHaveCount(6);
  await expect(page.locator("#today")).not.toBeEmpty();
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      document.fonts.check('500 18px "Noto Sans Arabic"'),
    ),
  ).toBe(true);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("standalone mobile menu opens and closes without horizontal overflow at narrow sizes", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(prototype);
  const nav = page.getByRole("navigation", { name: "أقسام النظام" });
  await expect(nav).toBeHidden();
  await expect(page.locator("#sidebar-overlay")).toBeHidden();
  await page.getByRole("button", { name: "فتح القائمة الرئيسية" }).click();
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "فتح القائمة الرئيسية" }).click();
  await page.getByRole("link", { name: "لوحة المعلومات", exact: true }).click();
  await expect(nav).toBeHidden();
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
