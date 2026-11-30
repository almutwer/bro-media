import { test, expect } from "./fixtures.js";
const go = (page, name) =>
  page.locator(".sidebar").getByRole("button", { name, exact: true }).click();

test("stock, branded invoices, payments, printing and voiding are connected", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const customer = await (
    await request.post("/api/customers", {
      data: { name: "عميل فاتورة المتصفح", company: "شركة العميل" },
    })
  ).json();
  expect(customer.id).toBeTruthy();
  await request.put("/api/settings", {
    data: {
      company: "برو ميديا",
      tagline: "للدعاية والإعلان",
      address: "الخرطوم — عنوان اختبار",
      phone: "0912345678",
      invoice_footer: "شكرًا لثقتكم",
    },
  });
  await page.goto("/");
  await expect(page.locator(".official-logo")).toBeVisible();
  await go(page, "المخزون");
  await page
    .getByRole("button", { name: "أصناف البيع الجاهزة", exact: true })
    .click();
  await page
    .getByRole("button", { name: "إضافة صنف للمخزون", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("اسم الصنف", { exact: true })
    .fill("بنر مخزني اختبار");
  await dialog.getByLabel("وحدة البيع والتخزين").fill("متر");
  await dialog.getByLabel("سعر البيع للوحدة (ج.س)").fill("1250.50");
  await dialog.getByLabel("الرصيد الافتتاحي").fill("12.5");
  await dialog.getByLabel("رمز الصنف (اختياري)").fill("BROWSER-001");
  await dialog.getByLabel("حد التنبيه").fill("10");
  await dialog.getByLabel("تكلفة الوحدة الحالية (ج.س)").fill("800");
  await dialog.getByRole("button", { name: "حفظ البيانات" }).click();
  const row = page.locator("tbody tr").filter({ hasText: "بنر مخزني اختبار" });
  await expect(row).toContainText("12.5");
  await go(page, "المبيعات والفواتير");
  await page
    .getByRole("button", { name: "فاتورة بيع جديدة", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "فاتورة بيع جديدة", exact: true });
  await dialog
    .getByLabel("العميل", { exact: false })
    .selectOption(String(customer.id));
  await dialog
    .getByLabel("صنف 1", { exact: true })
    .selectOption({ label: "بنر مخزني اختبار" });
  await dialog.getByLabel("كمية 1", { exact: true }).fill("2.5");
  await dialog.getByRole("button", { name: "إضافة بند آخر" }).click();
  await dialog
    .getByLabel("صنف 2", { exact: true })
    .selectOption({ label: "هوية بصرية متكاملة" });
  await dialog.getByLabel("سعر 2", { exact: true }).fill("1000");
  await dialog.getByLabel("خصم (ج.س)", { exact: true }).fill("100");
  await dialog.getByLabel("المبلغ المدفوع (ج.س)", { exact: true }).fill("2000");
  await expect(dialog.locator(".calculation-total")).toContainText("4,026.25");
  await dialog
    .getByRole("button", { name: "اعتماد فاتورة البيع", exact: true })
    .click();
  await expect(page.locator(".invoice-paper")).toBeVisible();
  await expect(page.locator(".invoice-letterhead")).toContainText(
    "الخرطوم — عنوان اختبار",
  );
  await expect(page.locator(".invoice-letterhead")).toContainText("0912345678");
  await expect(page.locator(".invoice-bill-to")).toContainText(
    "عميل فاتورة المتصفح",
  );
  await expect(page.locator(".invoice-items-table tbody tr")).toHaveCount(2);
  await expect(page.locator(".grand-total")).toContainText("4,026.25");
  expect(
    await page
      .locator(".invoice-letterhead img")
      .evaluate((img) => img.complete && img.naturalWidth > 0),
  ).toBe(true);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#root")).toBeHidden();
  await expect(page.locator(".invoice-toolbar")).toBeHidden();
  await expect(page.locator(".invoice-paper")).toBeVisible();
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  expect(pdf.length).toBeGreaterThan(10000);
  await page.emulateMedia({ media: "screen" });
  await page
    .getByRole("button", { name: "العودة للمبيعات", exact: true })
    .click();
  await go(page, "المخزون");
  await page
    .getByRole("button", { name: "أصناف البيع الجاهزة", exact: true })
    .click();
  await expect(row.locator(".stock-quantity")).toHaveText("10");
  await expect(row).toContainText("مخزون منخفض");
  await page.getByRole("button", { name: "سجل الحركات", exact: true }).click();
  await expect(page.locator("tbody")).toContainText("بيع");
  await go(page, "المبيعات والفواتير");
  await page
    .locator("tbody tr")
    .filter({ hasText: "عميل فاتورة المتصفح" })
    .click();
  await page
    .getByRole("button", { name: "إلغاء الفاتورة", exact: true })
    .click();
  await page.getByLabel("سبب الإلغاء", { exact: true }).fill("إلغاء للتجربة");
  await page
    .getByRole("button", { name: "تأكيد إلغاء الفاتورة وإعادة المخزون" })
    .click();
  await expect(page.getByRole("alert")).toContainText("رد المبلغ");
  await page
    .getByRole("button", { name: "تحديث المدفوع", exact: true })
    .click();
  await page
    .getByLabel("إجمالي المدفوع حتى الآن (ج.س)", { exact: true })
    .fill("0");
  await page.getByRole("button", { name: "حفظ المدفوع", exact: true }).click();
  await expect(page.locator(".invoice-action-panel")).toHaveCount(0);
  await page
    .getByRole("button", { name: "إلغاء الفاتورة", exact: true })
    .click();
  await page.getByLabel("سبب الإلغاء", { exact: true }).fill("إلغاء للتجربة");
  await page
    .getByRole("button", { name: "تأكيد إلغاء الفاتورة وإعادة المخزون" })
    .click();
  await expect(page.locator(".invoice-void-stamp")).toContainText(
    "فاتورة ملغاة",
  );
  await page
    .getByRole("button", { name: "العودة للمبيعات", exact: true })
    .click();
  await go(page, "المخزون");
  await page
    .getByRole("button", { name: "أصناف البيع الجاهزة", exact: true })
    .click();
  await expect(row.locator(".stock-quantity")).toHaveText("12.5");
  expect(errors).toEqual([]);
});

test("sales and inventory forms fit a phone and handle insufficient stock", async ({
  page,
  request,
}) => {
  const product = await (
    await request.post("/api/inventory/items", {
      data: {
        name: "صنف هاتف",
        category: "طباعة",
        unit: "قطعة",
        price: 100,
        cost: 30,
        opening_stock: 1,
        reorder_level: 0,
      },
    })
  ).json();
  expect(product.id).toBeTruthy();
  // Plain HTTP on the LAN is not a secure context: randomUUID may be absent.
  await page.addInitScript(() => {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await go(page, "المبيعات والفواتير");
  await page
    .getByRole("button", { name: "فاتورة بيع جديدة", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "فاتورة بيع جديدة",
    exact: true,
  });
  await dialog
    .getByLabel("العميل", { exact: false })
    .selectOption({ index: 1 });
  await dialog
    .getByLabel("صنف 1", { exact: true })
    .selectOption(String(product.id));
  await dialog.getByLabel("كمية 1", { exact: true }).fill("2");
  await dialog
    .getByRole("button", { name: "اعتماد فاتورة البيع", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("غير كافية");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await dialog.getByRole("button", { name: "إلغاء", exact: true }).click();
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await go(page, "المخزون");
  await page
    .getByRole("button", { name: "أصناف البيع الجاهزة", exact: true })
    .click();
  await expect(page.locator("h1")).toHaveText("المخزون");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "تسجيل حركة", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "تسجيل حركة مخزون" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
