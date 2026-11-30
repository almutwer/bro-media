import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
const file = pathToFileURL(path.resolve("prototype.html")).href + "#reception";
const key = "promedia.prototype.reception.v1";
const draftsKey = "promedia.prototype.reception.drafts.v1";
const dialog = (page) => page.getByRole("dialog");
const close = (page) =>
  dialog(page)
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
const drafts = (page) => page.getByRole("tab", { name: /^المسودات / }).click();
async function startOrder(page) {
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
}
async function fillOrder(page) {
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل المسودة");
  await dialog(page)
    .getByLabel("اسم العمل", { exact: true })
    .fill("طلب محفوظ كمسودة");
  await dialog(page)
    .getByLabel("القسم المختص", { exact: true })
    .selectOption("paper");
  await dialog(page)
    .getByLabel("وصف البند 1", { exact: true })
    .fill("طباعة ورقية");
  await dialog(page).getByLabel("سعر الوحدة 1", { exact: true }).fill("25");
}

test("incomplete order auto-saves on close and reload; restoring and saving issues one order without consuming IDs early", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.goto(file);
  await startOrder(page);
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل المسودة");
  await dialog(page)
    .getByLabel("مواصفات العمل", { exact: true })
    .fill("تفاصيل أولية قبل تحديد السعر");
  await expect(dialog(page).locator("#draft-save-status")).toHaveText(
    "تم حفظ المسودة تلقائيًا",
  );
  await close(page);
  await expect(dialog(page)).not.toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
  await page.reload();
  await drafts(page);
  await expect(page.getByRole("tabpanel")).toContainText("عميل المسودة");
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("اسم العميل", { exact: true }),
  ).toHaveValue("عميل المسودة");
  await expect(
    dialog(page).getByLabel("مواصفات العمل", { exact: true }),
  ).toHaveValue("تفاصيل أولية قبل تحديد السعر");
  await fillOrder(page);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "تفاصيل الطلب ORD-0001" }),
  ).toBeVisible();
  await close(page);
  await drafts(page);
  await expect(page.getByRole("tabpanel")).toContainText(
    "لا توجد مسودات محفوظة",
  );
  const records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.orders).toHaveLength(1);
  expect(records.nextOrder).toBe(2);
  expect(records.invoices).toHaveLength(0);
});

test("direct-invoice draft retains invalid and multi-line input through refresh before a real invoice is issued", async ({
  page,
}) => {
  await page.goto(file);
  await page
    .getByRole("button", { name: "فاتورة بيع مباشر", exact: true })
    .first()
    .click();
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل فاتورة المسودة");
  await dialog(page)
    .getByLabel("وصف البند 1", { exact: true })
    .fill("منتج أول");
  await dialog(page).getByLabel("سعر الوحدة 1", { exact: true }).fill("40");
  await dialog(page).getByLabel("الخصم (ج.س)", { exact: true }).fill("500");
  await dialog(page)
    .getByRole("button", { name: /إضافة بند/ })
    .click();
  await dialog(page)
    .getByLabel("وصف البند 2", { exact: true })
    .fill("منتج ثان");
  await dialog(page).getByLabel("الكمية 2", { exact: true }).fill("2.5");
  await dialog(page).getByLabel("سعر الوحدة 2", { exact: true }).fill("10");
  await page.reload();
  await drafts(page);
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("الخصم (ج.س)", { exact: true }),
  ).toHaveValue("500");
  await expect(
    dialog(page).getByLabel("الكمية 2", { exact: true }),
  ).toHaveValue("2.5");
  await dialog(page).getByLabel("الخصم (ج.س)", { exact: true }).fill("5");
  await expect(dialog(page).locator("#document-total")).toHaveText("60.00");
  await dialog(page)
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  await close(page);
  await drafts(page);
  await expect(page.getByRole("tabpanel")).toContainText(
    "لا توجد مسودات محفوظة",
  );
  const records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.orders).toHaveLength(0);
  expect(records.invoices).toHaveLength(1);
});

test("linked invoice draft restores its payment and notes without creating an invoice or a payment on close", async ({
  page,
}) => {
  await page.goto(file);
  await startOrder(page);
  await fillOrder(page);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "إصدار فاتورة", exact: true })
    .click();
  await dialog(page)
    .getByLabel("المبلغ المدفوع (ج.س)", { exact: true })
    .fill("10");
  await dialog(page)
    .getByLabel("طريقة التحصيل", { exact: true })
    .selectOption("تحويل بنكي");
  await dialog(page)
    .getByLabel("ملاحظات الفاتورة", { exact: true })
    .fill("ملاحظة محفوظة");
  await page.keyboard.press("Escape");
  let records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.invoices).toHaveLength(0);
  await page.reload();
  await drafts(page);
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("المبلغ المدفوع (ج.س)", { exact: true }),
  ).toHaveValue("10");
  await expect(
    dialog(page).getByLabel("طريقة التحصيل", { exact: true }),
  ).toHaveValue("تحويل بنكي");
  await expect(
    dialog(page).getByLabel("ملاحظات الفاتورة", { exact: true }),
  ).toHaveValue("ملاحظة محفوظة");
  await dialog(page)
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.invoices).toHaveLength(1);
  expect(records.invoices[0].payments).toHaveLength(1);
});

test("drafts are not created for untouched forms; saved drafts can be deleted explicitly without changing real records", async ({
  page,
}) => {
  await page.goto(file);
  await startOrder(page);
  await close(page);
  await drafts(page);
  await expect(page.getByRole("tabpanel")).toContainText(
    "لا توجد مسودات محفوظة",
  );
  await startOrder(page);
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill('<img src=x onerror="window.badDraft=true">');
  await close(page);
  await drafts(page);
  await expect(page.getByRole("tabpanel")).toContainText(
    '<img src=x onerror="window.badDraft=true">',
  );
  expect(await page.evaluate(() => window.badDraft)).toBeUndefined();
  page.once("dialog", (prompt) => prompt.accept());
  await page.getByRole("button", { name: "حذف المسودة", exact: true }).click();
  await expect(page.getByRole("tabpanel")).toContainText(
    "لا توجد مسودات محفوظة",
  );
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
});

test("failed draft writes keep the editor open rather than claiming that data was saved", async ({
  page,
}) => {
  await page.addInitScript((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key)
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, draftsKey);
  await page.goto(file);
  await startOrder(page);
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("لا تفقد بياناتي");
  await close(page);
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("alert")).toContainText(
    "لم تُغلق النافذة",
  );
  await expect(
    dialog(page).getByLabel("اسم العميل", { exact: true }),
  ).toHaveValue("لا تفقد بياناتي");
  expect(await page.evaluate((k) => localStorage.getItem(k), draftsKey)).toBe(
    null,
  );
});

test("completion markers prevent duplicate invoices if draft cleanup fails after the actual invoice save", async ({
  page,
}) => {
  await page.goto(file);
  await page
    .getByRole("button", { name: "فاتورة بيع مباشر", exact: true })
    .first()
    .click();
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل فاتورة واحدة");
  await dialog(page).getByLabel("وصف البند 1", { exact: true }).fill("منتج");
  await dialog(page).getByLabel("سعر الوحدة 1", { exact: true }).fill("30");
  await page.evaluate((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key)
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, draftsKey);
  await dialog(page)
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  const leftover = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    draftsKey,
  );
  expect(leftover.entries).toHaveLength(1);
  await page.reload();
  await drafts(page);
  await expect(page.getByRole("tabpanel")).toContainText(
    "لا توجد مسودات محفوظة",
  );
  const records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.invoices).toHaveLength(1);
});

test("editing an existing order saves changes only to a draft until resumed and confirmed", async ({
  page,
}) => {
  await page.goto(file);
  await startOrder(page);
  await fillOrder(page);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "تعديل الطلب", exact: true })
    .click();
  await dialog(page)
    .getByLabel("اسم العمل", { exact: true })
    .fill("تعديل لم يعتمد بعد");
  await close(page);
  let records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.orders[0].title).toBe("طلب محفوظ كمسودة");
  await page.reload();
  await drafts(page);
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("اسم العمل", { exact: true }),
  ).toHaveValue("تعديل لم يعتمد بعد");
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  records = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(records.orders).toHaveLength(1);
  expect(records.orders[0].title).toBe("تعديل لم يعتمد بعد");
  expect(records.nextOrder).toBe(2);
});

test("several independent drafts remain searchable and reachable on a narrow mobile screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(file);
  await startOrder(page);
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("مسودة العميل الأول");
  await close(page);
  await startOrder(page);
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("مسودة العميل الثاني");
  await close(page);
  await drafts(page);
  await expect(
    page.getByRole("button", { name: "استكمال", exact: true }),
  ).toHaveCount(2);
  await page.locator("#reception-search").fill("الأول");
  await expect(
    page.getByRole("button", { name: "استكمال", exact: true }),
  ).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("اسم العميل", { exact: true }),
  ).toHaveValue("مسودة العميل الأول");
  await close(page);
  const store = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    draftsKey,
  );
  expect(store.entries).toHaveLength(2);
});

test("malformed drafts are not overwritten when a new draft cannot be saved", async ({
  page,
}) => {
  await page.addInitScript(
    (k) => localStorage.setItem(k, '{"broken":true}'),
    draftsKey,
  );
  await page.goto(file);
  await startOrder(page);
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("لا تستبدل التخزين التالف");
  await close(page);
  await expect(dialog(page)).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), draftsKey)).toBe(
    '{"broken":true}',
  );
});

test("a failed real-record save preserves the valid draft for the next visit", async ({
  page,
}) => {
  await page.addInitScript((k) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === k)
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, key);
  await page.goto(file);
  await startOrder(page);
  await fillOrder(page);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(dialog(page).getByRole("alert")).toContainText(
    "لم يتم تسجيل العملية",
  );
  await close(page);
  await page.reload();
  await drafts(page);
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("اسم العميل", { exact: true }),
  ).toHaveValue("عميل المسودة");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
});
