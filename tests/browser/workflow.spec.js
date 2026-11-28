import { test, expect } from "@playwright/test";

const go = (page, name) =>
  page.locator(".sidebar").getByRole("button", { name, exact: true }).click();
test("Arabic administration workflow saves and reloads real data", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("نظرة شاملة");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  await go(page, "العملاء");
  await page.getByRole("button", { name: "إضافة عميل", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel(/اسم العميل/).fill("عميل المتصفح");
  await dialog.getByLabel(/اسم الشركة/).fill("شركة الاختبارات");
  await dialog.getByLabel(/رقم الهاتف/).fill("0911111111");
  await dialog.getByRole("button", { name: "حفظ وإضافة" }).click();
  await expect(
    page.getByRole("heading", { name: "عميل المتصفح", exact: true }),
  ).toBeVisible();

  await go(page, "المنتجات والخدمات");
  await page
    .getByRole("button", { name: "إضافة منتج / خدمة", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/اسم المنتج/).fill("طباعة اختبار المتصفح");
  await dialog.getByLabel(/وحدة البيع/).fill("قطعة");
  await dialog.getByLabel(/سعر الوحدة/).fill("5000");
  await dialog.getByRole("button", { name: "حفظ وإضافة" }).click();
  await expect(
    page.getByRole("heading", { name: "طباعة اختبار المتصفح", exact: true }),
  ).toBeVisible();

  await go(page, "الطلبات والمشاريع");
  await page
    .getByRole("button", { name: "إضافة طلب جديد", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/عنوان الطلب/).fill("طلب متصفح تجريبي");
  await dialog
    .getByLabel(/العميل/)
    .selectOption({ label: "عميل المتصفح — شركة الاختبارات" });
  await dialog
    .getByLabel(/المنتج \/ الخدمة/)
    .selectOption({ label: "طباعة اختبار المتصفح" });
  await dialog.getByLabel(/الكمية/).fill("3");
  await dialog.getByLabel(/الدفعة المقدمة/).fill("5000");
  await expect(dialog.locator(".order-total")).toContainText("15,000");
  await dialog.getByRole("button", { name: "حفظ وإضافة" }).click();
  const row = page.locator("tr").filter({ hasText: "طلب متصفح تجريبي" });
  await expect(row).toBeVisible();
  await row.click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("تحديث الحالة").selectOption("قيد التنفيذ");
  await dialog.getByLabel("إجمالي المدفوع (ج.س)").fill("10000");
  await dialog.getByRole("button", { name: "حفظ التحديثات" }).click();
  await expect(row).toContainText("قيد التنفيذ");
  await page.reload();
  await go(page, "الطلبات والمشاريع");
  await page.getByLabel("بحث في سجل الطلبات").fill("طلب متصفح تجريبي");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.locator("tbody tr").click();
  await expect(
    page.getByRole("dialog").getByLabel("إجمالي المدفوع (ج.س)"),
  ).toHaveValue("10000");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();

  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "تصدير", exact: true }).click();
  await expect((await csv).suggestedFilename()).toMatch(/\.csv$/);

  await go(page, "الحسابات المالية");
  await page.getByRole("button", { name: "تسجيل مصروف", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/وصف المصروف/).fill("حبر اختبار");
  await dialog.getByLabel(/المبلغ/).fill("1500");
  await dialog.getByRole("button", { name: "حفظ وإضافة" }).click();
  await expect(
    page.locator(".expense-cell").filter({ hasText: "حبر اختبار" }),
  ).toBeVisible();

  await go(page, "التقارير والإحصائيات");
  await expect(
    page.getByRole("heading", { name: "أداء العملاء", exact: true }),
  ).toBeVisible();
  await go(page, "الإعدادات");
  const backup = page.waitForEvent("download");
  await page.getByRole("link", { name: "تنزيل نسخة احتياطية" }).click();
  expect((await backup).suggestedFilename()).toMatch(/\.sqlite$/);
  await page
    .getByLabel("اسم الشركة", { exact: true })
    .fill("برو ميديا الاختبار");
  await page.getByRole("button", { name: "حفظ التغييرات" }).click();
  await expect(page.locator(".workspace")).toContainText("برو ميديا الاختبار");
  await go(page, "المساعدة والدعم");
  await expect(page.locator("h1")).toHaveText("المساعدة والدعم");
  expect(errors).toEqual([]);
});

test("mobile layout, drawer, modal and global search", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await expect(page.locator(".sidebar")).toHaveClass(/open/);
  await go(page, "المنتجات والخدمات");
  await expect(page.locator("h1")).toHaveText("المنتجات والخدمات");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "إضافة منتج / خدمة", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("بحث في الطلبات والعملاء").fill("بنرات");
  await expect(page.locator(".search-results")).toBeVisible();
  await expect(page.locator(".search-results button").first()).toBeVisible();
});
