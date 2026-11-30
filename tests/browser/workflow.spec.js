import { test, expect, password } from "./fixtures.js";
const go = (page, name) =>
  page.locator(".sidebar").getByRole("button", { name, exact: true }).click();

test("reception and paper operator complete one shared order without double stock or revenue", async ({
  page,
  request,
  browser,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("لوحة التحكم");
  await go(page, "العملاء");
  await page.getByRole("button", { name: "إضافة عميل", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل دورة الإنتاج");
  await dialog.getByLabel("رقم الهاتف", { exact: true }).fill("0911111111");
  await dialog
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await go(page, "الخدمات والمنتجات");
  await page.getByRole("button", { name: "إضافة خدمة", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("اسم الخدمة", { exact: true })
    .fill("طباعة كتاب اختبار");
  await dialog.getByLabel("سعر الوحدة الافتراضي").fill("100");
  await dialog
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await go(page, "المخزون");
  await page
    .getByRole("button", { name: "إضافة خامة / رول", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("نوع الخامة", { exact: true }).selectOption("paper");
  await dialog
    .getByLabel("رمز الرول / الخامة", { exact: true })
    .fill("BROWSER-P80");
  await dialog.getByLabel("اسم الخامة", { exact: true }).fill("ورق المتصفح A4");
  await dialog.getByLabel("العرض بالملليمتر").fill("210");
  await dialog.getByLabel("طول الورقة بالملليمتر").fill("297");
  await dialog.getByLabel("وزن الورق بالجرام").fill("80");
  await dialog.getByLabel("الرصيد الافتتاحي بالأوراق").fill("500");
  await dialog
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  expect(
    (
      await request.post("/api/users", {
        data: {
          username: "reception-browser",
          name: "محاسب الاستقبال",
          role: "reception",
          password,
        },
      })
    ).ok(),
  ).toBe(true);
  await page.getByRole("button", { name: "خروج", exact: true }).click();
  await page
    .getByLabel("اسم الدخول", { exact: true })
    .fill("reception-browser");
  await page.getByLabel("كلمة المرور", { exact: true }).fill(password);
  await page.getByRole("button", { name: "دخول", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("لوحة التحكم");
  await go(page, "الاستقبال والطلبات");
  await expect(page.locator(".sidebar")).not.toContainText(
    "المستخدمون والصلاحيات",
  );
  await expect(page.locator(".sidebar")).not.toContainText(
    "الإعدادات والنسخ الاحتياطي",
  );
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("العميل", { exact: true })
    .selectOption({ label: "عميل دورة الإنتاج" });
  await dialog
    .getByLabel("الخدمة", { exact: true })
    .selectOption({ label: "طباعة كتاب اختبار — 100 ج.س" });
  await dialog
    .getByLabel("عنوان الطلب", { exact: true })
    .fill("كتاب 67 صفحة للمتصفح");
  await dialog.getByLabel("قسم الإنتاج", { exact: true }).selectOption("paper");
  await dialog.getByLabel("عدد نسخ العمل", { exact: true }).fill("10");
  await dialog
    .getByLabel("نوع الورق والمقاس والوزن والألوان")
    .fill("A4 80 جرام أسود");
  await dialog
    .getByLabel("مرجع ملف الطباعة أو تعليمات استلامه")
    .fill("shared/book.pdf");
  await dialog.getByLabel("يحتاج تشطيبًا / تجليدًا قبل التسليم").check();
  await dialog.getByLabel("كمية البيع", { exact: true }).fill("10");
  await dialog
    .getByLabel("سعر وحدة البيع المتفق عليه (ج.س)", { exact: true })
    .fill("100");
  await dialog.getByLabel("المدفوع مقدمًا (ج.س)", { exact: true }).fill("100");
  await expect(dialog).toContainText("340 ورقة داخلية");
  await dialog
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  const orderRow = page
    .locator("tbody tr")
    .filter({ hasText: "كتاب 67 صفحة للمتصفح" });
  const open = orderRow.getByRole("button");
  const openName = await open.textContent();
  await open.click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "إرسال إلى الإنتاج", exact: true })
    .click();
  await expect(dialog).toContainText("بانتظار الإنتاج");
  await dialog.getByRole("button", { name: "إغلاق", exact: true }).click();
  const username = "paper-browser";
  expect(
    (
      await request.post("/api/users", {
        data: { username, name: "عامل الورق", role: "paper", password },
      })
    ).ok(),
  ).toBe(true);
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  const operator = await context.newPage();
  operator.on("pageerror", (e) => errors.push(e.message));
  await operator.goto("/");
  await operator.getByLabel("اسم الدخول", { exact: true }).fill(username);
  await operator.getByLabel("كلمة المرور", { exact: true }).fill(password);
  await operator.getByRole("button", { name: "دخول", exact: true }).click();
  await expect(operator.locator("h1")).toHaveText("لوحة التحكم");
  await go(operator, "الطباعة الورقية");
  await expect(operator.locator(".sidebar")).not.toContainText(
    "المبيعات والفواتير",
  );
  await expect(operator.locator(".sidebar")).not.toContainText(
    "المستخدمون والصلاحيات",
  );
  expect((await context.request.get("/api/data")).status()).toBe(403);
  await operator.getByRole("button", { name: openName, exact: true }).click();
  let job = operator.getByRole("dialog");
  await expect(job).not.toContainText("عميل دورة الإنتاج");
  await expect(job).not.toContainText("المتبقي");
  await job
    .getByRole("button", { name: "استلام وبدء التنفيذ", exact: true })
    .click();
  await expect(
    job.getByRole("button", { name: "تسجيل الكمية المستهلكة", exact: true }),
  ).toBeVisible();
  await job
    .getByRole("button", { name: "تسجيل الكمية المستهلكة", exact: true })
    .click();
  const consumption = operator.getByRole("dialog", {
    name: "تسجيل الكمية المستهلكة",
    exact: true,
  });
  await consumption
    .getByLabel("الخامة المستخدمة", { exact: true })
    .selectOption({
      label: "BROWSER-P80 — ورق المتصفح A4 — عرض 210 مم — المتاح 500 ورقة",
    });
  await consumption
    .getByLabel("إجمالي ما تم استهلاكه (ورقة)", { exact: true })
    .fill("343");
  await consumption
    .getByLabel("التالف ضمن المستهلك (ليس كمية إضافية)", { exact: true })
    .fill("3");
  await consumption
    .getByLabel("سبب التالف أو ملاحظة إعادة الطباعة")
    .fill("تجهيز الماكينة");
  await consumption
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(consumption).toBeHidden();
  job = operator.getByRole("dialog");
  await expect(job).toContainText("343 ورقة");
  await job.getByRole("button", { name: "إنهاء الطباعة", exact: true }).click();
  await expect(job).toContainText("بانتظار التشطيب");
  await job
    .getByRole("button", { name: "اكتمل التشطيب — جاهز للتسليم", exact: true })
    .click();
  await expect(job).toContainText("جاهز للتسليم");
  await page.getByRole("button", { name: "تحديث", exact: true }).click();
  await orderRow.getByRole("button").click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "إصدار فاتورة الطلب", exact: true })
    .click();
  await expect(page.locator("h1")).toHaveText("المبيعات والفواتير");
  await expect(page.locator("tbody")).toContainText("عميل دورة الإنتاج");
  await go(page, "المالية والتقارير");
  await expect(
    page.locator("tbody tr").filter({ hasText: "عميل دورة الإنتاج" }),
  ).toHaveCount(1);
  await go(page, "الاستقبال والطلبات");
  await orderRow.getByRole("button").click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "تحديث المدفوع", exact: true })
    .click();
  const pay = page.getByRole("dialog", {
    name: "تحديث إجمالي المدفوع",
    exact: true,
  });
  await pay.getByLabel("إجمالي المدفوع بعد التحصيل أو الرد").fill("1000");
  await pay.getByRole("button", { name: "حفظ البيانات", exact: true }).click();
  await expect(pay).toBeHidden();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "تأكيد التسليم للعميل", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("مكتمل");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "إغلاق", exact: true })
    .click();
  await go(page, "المخزون");
  await expect(
    page.locator("tbody tr").filter({ hasText: "BROWSER-P80" }),
  ).toContainText("157 ورقة");
  await page.reload();
  await expect(page.locator("h1")).toHaveText("لوحة التحكم");
  expect(errors).toEqual([]);
  await context.close();
});

test("user administration, logout, phone drawer and forms remain accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await go(page, "المستخدمون والصلاحيات");
  await page.getByRole("button", { name: "إضافة مستخدم", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("اسم الموظف", { exact: true })
    .fill("عامل لافتات المتصفح");
  await dialog.getByLabel("اسم الدخول", { exact: true }).fill("banner-browser");
  await dialog.getByLabel("كلمة المرور", { exact: true }).fill(password);
  await dialog.getByLabel("الصلاحية", { exact: true }).selectOption("banner");
  await dialog
    .getByRole("button", { name: "حفظ البيانات", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("tbody")).toContainText("عامل لافتات المتصفح");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await page.getByRole("button", { name: "خروج", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "تسجيل الدخول", exact: true }),
  ).toBeVisible();
});
