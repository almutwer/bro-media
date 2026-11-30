import { test, expect, password } from "./fixtures.js";
const go = (page, name) =>
  page.locator(".sidebar").getByRole("button", { name, exact: true }).click();
test("module launcher separates customers, catalog and both production departments; operator visibility follows its role", async ({
  page,
  request,
  browser,
}) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("لوحة التحكم");
  await page
    .getByRole("button", { name: "فتح التطبيقات", exact: true })
    .click();
  await expect(page.locator("h1")).toHaveText("التطبيقات");
  await expect(page.locator(".module-tile")).toHaveCount(13);
  await page
    .locator(".module-tile")
    .filter({ has: page.locator("strong", { hasText: /^العملاء$/ }) })
    .click();
  await expect(page.locator("h1")).toHaveText("العملاء");
  await expect(
    page.getByRole("button", { name: "إضافة خدمة", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "إضافة عميل", exact: true }),
  ).toBeVisible();
  await go(page, "الخدمات والمنتجات");
  await expect(
    page.getByRole("button", { name: "إضافة خدمة", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "إضافة عميل", exact: true }),
  ).toHaveCount(0);
  for (const [role, title, hidden] of [
    ["paper", "الطباعة الورقية", "ماكينة طباعة اللافتات"],
    ["banner", "ماكينة طباعة اللافتات", "الطباعة الورقية"],
  ]) {
    const username = "module-" + role;
    expect(
      (
        await request.post("/api/users", {
          data: { username, name: title, role, password },
        })
      ).ok(),
    ).toBe(true);
    const context = await browser.newContext({
      baseURL: new URL(page.url()).origin,
    });
    try {
      expect(
        (
          await context.request.post("/api/auth/login", {
            data: { username, password },
          })
        ).ok(),
      ).toBe(true);
      const operator = await context.newPage();
      await operator.goto("/");
      await expect(operator.locator("h1")).toHaveText("لوحة التحكم");
      await expect(
        operator
          .locator(".sidebar")
          .getByRole("button", { name: title, exact: true }),
      ).toBeVisible();
      for (const name of [
        hidden,
        "العملاء",
        "الخدمات والمنتجات",
        "الموظفون",
        "المالية والتقارير",
        "المستخدمون والصلاحيات",
      ])
        await expect(
          operator
            .locator(".sidebar")
            .getByRole("button", { name, exact: true }),
        ).toHaveCount(0);
      await go(operator, "التطبيقات");
      await expect(operator.locator(".module-tile")).toHaveCount(4);
      await go(operator, title);
      await expect(operator.locator("h1")).toHaveText(title);
      expect((await context.request.get("/api/data")).status()).toBe(403);
      expect(
        (
          await context.request.post("/api/hr/employees", {
            data: { code: "EVIL", name: "ممنوع" },
          })
        ).status(),
      ).toBe(403);
    } finally {
      await context.close();
    }
  }
});

test("employee file links to an account; self attendance and leave work while administration stays private", async ({
  page,
  request,
  browser,
}) => {
  const username = "attendance-ui";
  const created = await request.post("/api/users", {
    data: { username, name: "موظف الحضور", role: "paper", password },
  });
  expect(created.ok()).toBe(true);
  const account = await created.json();
  await page.goto("/");
  await go(page, "الموظفون");
  await page.getByRole("button", { name: "إضافة موظف", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("رمز الموظف", { exact: true }).fill("ATT-UI");
  await dialog.getByLabel("اسم الموظف", { exact: true }).fill("موظف الحضور");
  await dialog.getByLabel("المسمى الوظيفي").fill("مسؤول طباعة ورقية");
  await dialog.getByLabel("قسم الموظف").fill("الطباعة الورقية");
  await dialog
    .getByLabel("حساب الدخول المرتبط")
    .selectOption(String(account.id));
  await dialog
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator("tbody tr").filter({ hasText: "ATT-UI" }),
  ).toContainText(username);
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  try {
    expect(
      (
        await context.request.post("/api/auth/login", {
          data: { username, password },
        })
      ).ok(),
    ).toBe(true);
    const operator = await context.newPage();
    await operator.goto("/");
    await go(operator, "الحضور والإجازات");
    await operator
      .getByRole("button", { name: "تسجيل حضوري", exact: true })
      .click();
    await expect(
      operator.getByRole("button", { name: "تسجيل انصرافي", exact: true }),
    ).toBeEnabled();
    await expect(operator.locator("tbody").first()).toContainText(
      "وردية مفتوحة",
    );
    await operator
      .getByRole("button", { name: "تسجيل انصرافي", exact: true })
      .click();
    await expect(
      operator.getByRole("button", { name: "تسجيل انصرافي", exact: true }),
    ).toBeDisabled();
    await expect(operator.locator("tbody").first()).not.toContainText(
      "وردية مفتوحة",
    );
    const future = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Khartoum",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(Date.now() + 5 * 86400000));
    await operator.getByLabel("إلى تاريخ", { exact: true }).fill(future);
    await operator
      .getByRole("button", { name: "طلب إجازة", exact: true })
      .click();
    dialog = operator.getByRole("dialog");
    await dialog.getByLabel("بداية الإجازة").fill(future);
    await dialog.getByLabel("نهاية الإجازة").fill(future);
    await dialog.getByLabel("سبب الإجازة").fill("مراجعة طبية للمتصفح");
    await dialog
      .getByRole("button", { name: "حفظ البيانات", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(
      operator.locator("tbody tr").filter({ hasText: "مراجعة طبية للمتصفح" }),
    ).toContainText("بانتظار المراجعة");
    await go(page, "الحضور والإجازات");
    await page.getByLabel("إلى تاريخ", { exact: true }).fill(future);
    await page
      .getByRole("button", { name: "مراجعة إجازة موظف الحضور", exact: true })
      .click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("قرار الإجازة").selectOption("approved");
    await dialog
      .getByRole("button", { name: "حفظ البيانات", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator("tbody tr").filter({ hasText: "مراجعة طبية للمتصفح" }),
    ).toContainText("معتمدة");
    await operator
      .getByRole("button", { name: "تحديث السجلات", exact: true })
      .click();
    await expect(
      operator.locator("tbody tr").filter({ hasText: "مراجعة طبية للمتصفح" }),
    ).toContainText("معتمدة");
    await page.setViewportSize({ width: 320, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await context.close();
  }
});
