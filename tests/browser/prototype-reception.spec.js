import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import path from "node:path";
const file = pathToFileURL(path.resolve("prototype.html")).href;
const storageKey = "promedia.prototype.reception.v1";

async function openReception(page) {
  await page.goto(file + "#reception");
  await expect(
    page.getByRole("heading", { name: "الاستقبال.", exact: true }),
  ).toBeVisible();
}
async function fillOrder(
  page,
  {
    department = "paper",
    customer = "عميل الاستقبال",
    title = "كروت تعريف",
    price = "150.25",
    quantity = "2",
  } = {},
) {
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم العميل", { exact: true }).fill(customer);
  await dialog.getByLabel("رقم الهاتف", { exact: true }).fill("0912345678");
  await dialog.getByLabel("اسم العمل", { exact: true }).fill(title);
  await dialog
    .getByLabel("القسم المختص", { exact: true })
    .selectOption(department);
  await dialog
    .getByLabel("مواصفات العمل", { exact: true })
    .fill("طباعة وجهين وتشطيب نظيف");
  await dialog
    .getByLabel("وصف البند 1", { exact: true })
    .fill("طباعة كروت ملونة");
  await dialog.getByLabel("الكمية 1", { exact: true }).fill(quantity);
  await dialog.getByLabel("سعر الوحدة 1", { exact: true }).fill(price);
  return dialog;
}
async function saveOrder(page, options = {}) {
  const dialog = await fillOrder(page, options);
  await dialog.getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "تفاصيل الطلب ORD-0001" }),
  ).toBeVisible();
  return dialog;
}
const closeDialog = (page) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();

test("open order, issue one linked invoice, collect its balance, route it once and persist across reload", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await openReception(page);
  let dialog = await saveOrder(page);
  await expect(
    dialog.getByText("الطباعة الورقية", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("300.50", { exact: true }).last(),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "إصدار فاتورة", exact: true })
    .click();
  await dialog.getByLabel("المبلغ المدفوع (ج.س)", { exact: true }).fill("301");
  await dialog
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText(
    "يتجاوز إجمالي الفاتورة",
  );
  await dialog.getByLabel("المبلغ المدفوع (ج.س)", { exact: true }).fill("100");
  await dialog
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  await expect(dialog.getByText("مدفوعة جزئيًا", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "تسجيل دفعة", exact: true }).click();
  await dialog.getByLabel("قيمة الدفعة (ج.س)", { exact: true }).fill("200.50");
  await dialog.getByRole("button", { name: "حفظ الدفعة", exact: true }).click();
  await expect(dialog.getByText("مدفوعة", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "تسجيل دفعة", exact: true }),
  ).toHaveCount(0);
  await closeDialog(page);
  await page.getByRole("tab", { name: /^الطلبات \d/ }).click();
  await page.getByRole("button", { name: "التفاصيل", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "إصدار فاتورة", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "تعديل الطلب", exact: true }),
  ).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await dialog
    .getByLabel("تعليمات للقسم", { exact: true })
    .fill("مطابقة اللون قبل الطباعة");
  await dialog
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("tabpanel").getByText("مرسل للقسم", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("tabpanel")
      .getByRole("button", { name: "إرسال للقسم", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await page
    .getByRole("tab", { name: "الطلبات المرسلة 1", exact: true })
    .click();
  await page.getByRole("button", { name: "التفاصيل", exact: true }).click();
  await expect(
    dialog.getByText("مطابقة اللون قبل الطباعة", { exact: true }),
  ).toBeVisible();
  await closeDialog(page);
  await page.getByRole("link", { name: "لوحة المعلومات", exact: true }).click();
  await expect(page.locator("#dashboard-view")).toBeVisible();
  await expect(
    page
      .locator("#dashboard-reception-summary")
      .getByRole("button", { name: /فواتير المبيعات/ }),
  ).toContainText("1");
  await expect(
    page
      .locator("#dashboard-reception-summary")
      .getByRole("button", { name: /المتبقي على الفواتير/ }),
  ).toContainText("0.00");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    storageKey,
  );
  expect(stored.orders).toHaveLength(1);
  expect(stored.invoices).toHaveLength(1);
  expect(stored.invoices[0].payments).toHaveLength(2);
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});

test("direct sale supports fractional quantities and discounts, prints letterhead and never creates an order", async ({
  page,
}) => {
  await openReception(page);
  await page
    .getByRole("button", { name: "فاتورة بيع مباشر", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم العميل", { exact: true }).fill("عميل بيع مباشر");
  await dialog.getByLabel("وصف البند 1", { exact: true }).fill("منتج جاهز");
  await dialog.getByLabel("الكمية 1", { exact: true }).fill("2.5");
  await dialog.getByLabel("سعر الوحدة 1", { exact: true }).fill("20");
  await dialog.getByLabel("الخصم (ج.س)", { exact: true }).fill("5");
  await expect(dialog.locator("#document-total")).toHaveText("45.00");
  await dialog.getByLabel("المبلغ المدفوع (ج.س)", { exact: true }).fill("45");
  await dialog
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  await page.evaluate(() => {
    window.print = () => {
      window.printCalled = true;
    };
  });
  await dialog
    .getByRole("button", { name: "طباعة الفاتورة", exact: true })
    .click();
  expect(await page.evaluate(() => window.printCalled)).toBe(true);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-document")).toBeVisible();
  await expect(page.locator("#print-document")).toContainText("عميل بيع مباشر");
  await expect(page.locator(".workspace")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => dispatchEvent(new Event("afterprint")));
  await closeDialog(page);
  await page.getByRole("tab", { name: /^الطلبات \d/ }).click();
  await expect(
    page.getByText("لا توجد طلبات بعد", { exact: true }),
  ).toBeVisible();
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    storageKey,
  );
  expect(stored.orders).toHaveLength(0);
  expect(stored.invoices[0].orderId).toBe(null);
  expect(stored.invoices[0].discountMinor).toBe(500);
});

test("draft editing, multi-line calculations, filters and narrow screens work without injecting entered HTML", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReception(page);
  const customer = '<img src=x onerror="window.injected=true">';
  const dialog = await fillOrder(page, { customer, department: "banner" });
  await dialog.getByRole("button", { name: "إضافة بند", exact: false }).click();
  await dialog.getByLabel("وصف البند 2", { exact: true }).fill("تشطيب");
  await dialog.getByLabel("سعر الوحدة 2", { exact: true }).fill("10");
  await expect(dialog.locator("#document-total")).toHaveText("310.50");
  await dialog.getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(dialog.getByText(customer, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
  await dialog
    .getByRole("button", { name: "تعديل الطلب", exact: true })
    .click();
  await dialog.getByLabel("اسم العمل", { exact: true }).fill("لافتة محل");
  await dialog.getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await closeDialog(page);
  await page.getByLabel("تصفية السجلات", { exact: true }).selectOption("paper");
  await expect(
    page.getByText("لا توجد نتائج مطابقة", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("تصفية السجلات", { exact: true })
    .selectOption("banner");
  await page
    .getByLabel("بحث في سجلات الاستقبال", { exact: true })
    .fill("لافتة");
  await expect(
    page.getByRole("tabpanel").getByText("لافتة محل", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("invalid stored data is preserved and storage write failures do not report false saves", async ({
  page,
}) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, '{"broken":true}'),
    storageKey,
  );
  await openReception(page);
  await expect(page.locator("#storage-warning")).toContainText("الحفظ متوقف");
  const dialog = await fillOrder(page);
  await dialog.getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("الحفظ متوقف");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBe('{"broken":true}');
});

test("quota errors keep the unsaved document open without adding a record", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    };
  });
  await openReception(page);
  const dialog = await fillOrder(page);
  await dialog.getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("لم يتم تسجيل العملية");
  await expect(dialog.getByLabel("اسم العمل", { exact: true })).toHaveValue(
    "كروت تعريف",
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBe(null);
});
