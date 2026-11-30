import { test, expect, password } from "./fixtures.js";

test("foundation shows only the dashboard, no old modules, KPIs or business API calls", async ({
  page,
}) => {
  const calls = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/"))
      calls.push(new URL(request.url()).pathname);
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "لوحة المعلومات." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "مساحة جاهزة لما هو قادم" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "تم الاتصال بخادم مساحة العمل",
  );
  await expect(
    page.getByRole("navigation", { name: "أقسام النظام" }).getByRole("link"),
  ).toHaveCount(1);
  await expect(page.locator('[aria-current="page"]')).toHaveText(
    "لوحة المعلومات",
  );
  for (const section of [
    "المبيعات والفواتير",
    "الاستقبال والطلبات",
    "الموظفون",
    "المخزون",
    "الخدمات والمنتجات",
    "الحضور والإجازات",
    "جميع تطبيقاتي",
  ])
    await expect(page.getByText(section, { exact: true })).toHaveCount(0);
  expect(
    calls.every((url) => ["/api/auth/session", "/api/dashboard"].includes(url)),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "تحديث الاتصال" }),
  ).toBeEnabled();
  const checked = page.waitForResponse((response) =>
    response.url().endsWith("/api/dashboard"),
  );
  await page.getByRole("button", { name: "تحديث الاتصال" }).click();
  expect((await checked).status()).toBe(200);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "مساحة جاهزة لما هو قادم" }),
  ).toBeVisible();
});

test("mobile navigation and Arabic layout fit without horizontal scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "لوحة المعلومات." }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "أقسام النظام" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "فتح القائمة الرئيسية" }).click();
  await expect(
    page.getByRole("navigation", { name: "أقسام النظام" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("navigation", { name: "أقسام النظام" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "فتح القائمة الرئيسية" }).click();
  await page.getByRole("link", { name: "لوحة المعلومات", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "أقسام النظام" }),
  ).toBeHidden();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily),
  ).toContain("Noto Sans Arabic");
});

test("dashboard connection failure has a working retry and never shows a false connected status", async ({
  page,
}) => {
  let offline = true;
  await page.route("**/api/dashboard", (route) =>
    offline ? route.abort() : route.continue(),
  );
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText(
    "تعذر تحديث الاتصال بالخادم",
  );
  await expect(page.getByRole("alert")).toContainText("تعذر الوصول إلى الخادم");
  offline = false;
  await page.getByRole("button", { name: "تحديث الاتصال" }).click();
  await expect(page.getByRole("status")).toContainText(
    "تم الاتصال بخادم مساحة العمل",
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("logout, login and expired-session recovery use the actual authentication endpoints", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expect(
    page.getByRole("heading", { name: "تسجيل الدخول" }),
  ).toBeVisible();
  await page.getByLabel("اسم الدخول", { exact: true }).fill("browser-admin");
  await page.getByLabel("كلمة المرور", { exact: true }).fill(password);
  await page.getByRole("button", { name: "دخول مساحة العمل" }).click();
  await expect(
    page.getByRole("heading", { name: "لوحة المعلومات." }),
  ).toBeVisible();
  await page.context().clearCookies();
  await page.getByRole("button", { name: "تحديث الاتصال" }).click();
  await expect(
    page.getByRole("heading", { name: "تسجيل الدخول" }),
  ).toBeVisible();
});
