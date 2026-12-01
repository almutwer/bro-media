import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
const file = pathToFileURL(path.resolve("prototype.html")).href;
const key = "promedia.prototype.inventory.v1",
  catalogKey = "promedia.prototype.catalog.v1",
  receptionKey = "promedia.prototype.reception.v1";
const dialog = (page) => page.getByRole("dialog");
const close = (page) =>
  dialog(page)
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
const confirm = (page) =>
  dialog(page).getByRole("button", { name: "تأكيد وحفظ", exact: true }).click();
async function navigate(page, hash) {
  await page.evaluate((hash) => {
    location.hash = hash;
  }, hash);
  await expect(page.locator(`#${hash}-view`)).toBeVisible();
}
async function material(page, { name = "ورق كوشيه", unit = "ورقة" } = {}) {
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  await expect(
    dialog(page).getByLabel("كود الخامة", { exact: true }),
  ).toHaveValue("0001");
  await dialog(page).getByLabel("اسم الخامة", { exact: true }).fill(name);
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill(unit);
  await dialog(page).getByLabel("العرض", { exact: true }).fill("70");
  await dialog(page).getByLabel("الطول", { exact: true }).fill("100");
  await dialog(page)
    .getByLabel("وحدة الأبعاد", { exact: true })
    .selectOption("cm");
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page)).not.toBeVisible();
}
async function openMovement(page, type = "opening", quantity = "10") {
  await page.getByRole("button", { name: "تسجيل حركة", exact: true }).click();
  await dialog(page).getByLabel("الخامة", { exact: true }).selectOption("1");
  await dialog(page)
    .getByLabel("نوع الحركة", { exact: true })
    .selectOption(type);
  await dialog(page).getByLabel("الكمية", { exact: true }).fill(quantity);
  await dialog(page)
    .getByLabel("سبب الحركة / المرجع", { exact: true })
    .fill("مرجع اختبار المخزون");
}
async function movement(page, type, quantity) {
  await openMovement(page, type, quantity);
  await confirm(page);
  await expect(dialog(page)).not.toBeVisible();
}
async function linkedOrder(page) {
  await navigate(page, "catalog");
  await page
    .getByRole("button", { name: /إضافة خدمة أو منتج/ })
    .first()
    .click();
  await dialog(page)
    .getByLabel("نوع الصنف", { exact: true })
    .selectOption("product");
  for (const [label, value] of [
    ["اسم الصنف", "كروت شخصية"],
    ["وحدة البيع", "علبة"],
    ["سعر البيع (ج.س)", "150"],
  ])
    await dialog(page).getByLabel(label, { exact: true }).fill(value);
  await dialog(page)
    .getByRole("button", { name: /إضافة خامة/ })
    .click();
  await dialog(page).getByLabel("الخامة 1", { exact: true }).selectOption("1");
  await dialog(page)
    .getByLabel("الكمية المستهلكة 1", { exact: true })
    .fill("0.5");
  await dialog(page).getByLabel("العرض 1", { exact: true }).fill("35");
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await navigate(page, "reception");
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل المخزون");
  await dialog(page)
    .getByLabel("اسم العمل", { exact: true })
    .fill("طلب كروت مرتبط بالمخزون");
  await dialog(page)
    .getByLabel("القسم المختص", { exact: true })
    .selectOption("paper");
  await dialog(page)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("1");
  await dialog(page).getByLabel("الكمية 1", { exact: true }).fill("2.5");
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await navigate(page, "inventory");
  await page.getByRole("tab", { name: "صرف الطلبات", exact: true }).click();
}

test("raw material management moves to inventory without duplicating catalog records; opening, receipt, issue and count adjustment persist exact balances", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(file + "#inventory");
  await material(page);
  await expect(page.locator("#inventory-panel")).toContainText("ورق كوشيه");
  await navigate(page, "catalog");
  await expect(
    page.getByRole("tab", { name: "الخامات", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "تعريف خامة", exact: true }),
  ).toHaveCount(0);
  await navigate(page, "inventory");
  await movement(page, "opening", "10");
  await movement(page, "receipt", "2.5");
  await movement(page, "issue", "0.5");
  await expect(page.locator("#inventory-panel tbody tr")).toContainText("12");
  await movement(page, "adjustment", "7.000001");
  await page
    .locator("#inventory-panel")
    .getByRole("button", { name: "حد التنبيه", exact: true })
    .click();
  await dialog(page).getByLabel("حد التنبيه", { exact: true }).fill("8");
  await confirm(page);
  await expect(page.locator("#inventory-panel")).toContainText(
    "وصل حد التنبيه",
  );
  await expect(page.locator("#inventory-panel")).toContainText("7.000001");
  await page.reload();
  await expect(page.locator("#inventory-panel")).toContainText("7.000001");
  await page.getByRole("tab", { name: "حركات المخزون", exact: true }).click();
  await expect(page.locator("#inventory-panel tbody tr")).toHaveCount(4);
  await page
    .locator("#inventory-panel tbody tr")
    .first()
    .getByRole("button", { name: "التفاصيل", exact: true })
    .click();
  await expect(dialog(page)).toContainText("-4.999999");
  await close(page);
  expect(errors).toEqual([]);
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(saved.movements).toHaveLength(4);
  const catalog = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    catalogKey,
  );
  expect(catalog.materials).toHaveLength(1);
  expect(catalog.materials[0].code).toBe("0001");
});

test("a department receives estimated usage, changes it to actual and approves once; sending and cancelled review never debit stock", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await movement(page, "opening", "10");
  await linkedOrder(page);
  let saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(saved.movements).toHaveLength(1);
  await page
    .getByRole("button", { name: "مراجعة المقدّر واعتماد الفعلي", exact: true })
    .click();
  await expect(dialog(page)).toContainText("الطباعة الورقية");
  await expect(
    dialog(page).getByLabel("الكمية الفعلية 1", { exact: true }),
  ).toHaveValue("1.25");
  await close(page);
  saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  expect(saved.movements).toHaveLength(1);
  await page
    .getByRole("button", { name: "مراجعة المقدّر واعتماد الفعلي", exact: true })
    .click();
  await dialog(page)
    .getByLabel("الكمية الفعلية 1", { exact: true })
    .fill("1.1");
  await dialog(page)
    .getByLabel("اسم مسؤول القسم", { exact: true })
    .fill("مسؤول الطباعة");
  await dialog(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("استهلاك فعلي أقل من المقدر");
  await confirm(page);
  await expect(page.locator("#inventory-panel")).toContainText(
    "تم اعتماد الصرف",
  );
  await expect(
    page.getByRole("button", {
      name: "مراجعة المقدّر واعتماد الفعلي",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "عرض الصرف", exact: true }).click();
  await expect(dialog(page)).toContainText("1.25");
  await expect(dialog(page)).toContainText("1.1");
  await expect(dialog(page)).toContainText("مسؤول الطباعة");
  await close(page);
  await page.reload();
  saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  expect(saved.movements).toHaveLength(2);
  expect(saved.movements[1].lines[0].deltaMicro).toBe(-1100000);
  expect(saved.movements[1].lines[0].plannedMicro).toBe(1250000);
  await expect(page.locator("#inventory-panel")).toContainText("8.9");
});

test("insufficient stock, repeated opening and unit changes never produce negative balances or overwrite material identity", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await movement(page, "opening", "2");
  await openMovement(page, "issue", "3");
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("سالب");
  await expect(dialog(page).getByLabel("الكمية", { exact: true })).toHaveValue(
    "3",
  );
  page.once("dialog", (prompt) => prompt.accept());
  await close(page);
  await openMovement(page, "opening", "1");
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("حركات سابقة");
  page.once("dialog", (prompt) => prompt.accept());
  await close(page);
  await page
    .locator("#inventory-panel")
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill("كيلوجرام");
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("تغيّرت وحدته");
  page.once("dialog", (prompt) => prompt.accept());
  await close(page);
  page.once("dialog", (prompt) => prompt.accept());
  await page
    .locator("#inventory-panel")
    .getByRole("button", { name: "تعطيل", exact: true })
    .click();
  await expect(page.locator("#app-toast")).toContainText("رصيد متاح");
  expect(
    (await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key))
      .movements,
  ).toHaveLength(1);
});

test("production approval rejects insufficient stock atomically and permits explicit zero usage instead of deleting an estimated material", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await linkedOrder(page);
  await page
    .getByRole("button", { name: "مراجعة المقدّر واعتماد الفعلي", exact: true })
    .click();
  await dialog(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("اختبار عدم كفاية الرصيد");
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("سالب");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
  await dialog(page).getByLabel("الكمية الفعلية 1", { exact: true }).fill("0");
  await dialog(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("لم تستخدم هذه الخامة");
  await confirm(page);
  await expect(dialog(page)).not.toBeVisible();
  expect(
    (await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key))
      .movements[0].lines[0].deltaMicro,
  ).toBe(0);
});

test("corrupt inventory and failed storage writes preserve data and keep unsaved movement forms visible", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await page.evaluate((k) => localStorage.setItem(k, '{"broken":true}'), key);
  await page.reload();
  await expect(page.locator("#inventory-warning")).toContainText("الحفظ متوقف");
  await openMovement(page);
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("الحفظ متوقف");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
    '{"broken":true}',
  );
});

test("quota failures and stale inventory revisions never falsely confirm stock movements", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await openMovement(page);
  await page.evaluate((k) => {
    const set = Storage.prototype.setItem;
    window.restoreStockSet = () => (Storage.prototype.setItem = set);
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException("Quota", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, key);
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText(
    "لم تُسجل العملية",
  );
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
  await page.evaluate((k) => {
    window.restoreStockSet();
    localStorage.setItem(
      k,
      JSON.stringify({
        version: 1,
        revision: 1,
        nextMovement: 1,
        movements: [],
        limits: [],
      }),
    );
  }, key);
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("تغيّر المخزون");
  await expect(dialog(page).getByLabel("الكمية", { exact: true })).toHaveValue(
    "10",
  );
});

test("legacy material IDs, codes and recipe links remain valid after moving their management to inventory", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await linkedOrder(page);
  const before = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    catalogKey,
  );
  await page.reload();
  await expect(page.getByRole("navigation").getByRole("link")).toHaveCount(5);
  const after = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    catalogKey,
  );
  expect(after).toEqual(before);
  const reception = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    receptionKey,
  );
  expect(reception.orders[0].items[0].catalog.recipe[0].materialId).toBe(
    after.materials[0].id,
  );
});

test("inventory search, keyboard tabs and mobile navigation escape material names and fit narrow screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(file + "#inventory");
  await material(page, { name: '<img src=x onerror="window.badStock=true">' });
  await expect(page.locator("#inventory-panel")).toContainText("<img src=x");
  expect(await page.evaluate(() => window.badStock)).toBeUndefined();
  await page.getByLabel("بحث في المخزون", { exact: true }).fill("غير موجود");
  await expect(page.locator("#inventory-panel")).toContainText(
    "لا توجد نتائج مطابقة",
  );
  await page.getByLabel("بحث في المخزون", { exact: true }).fill("");
  await page
    .getByRole("tab", { name: "الخامات والأرصدة", exact: true })
    .focus();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("tab", { name: "صرف الطلبات", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "فتح القائمة الرئيسية", exact: true })
    .click();
  await page.getByRole("link", { name: "لوحة المعلومات", exact: true }).click();
  await expect(page.locator("#dashboard-inventory")).toBeVisible();
});

test("manual additions to a department's issue are possible and changed order snapshots must be reopened before approval", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await linkedOrder(page);
  await page
    .getByRole("button", { name: "مراجعة المقدّر واعتماد الفعلي", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: /إضافة خامة للصرف/ })
    .click();
  await dialog(page)
    .getByLabel("خامة الصرف 2", { exact: true })
    .selectOption("1");
  await dialog(page).getByLabel("الكمية الفعلية 2", { exact: true }).fill("0");
  await dialog(page).getByLabel("الكمية الفعلية 1", { exact: true }).fill("0");
  await dialog(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("مراجعة الصرف");
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("غير مكررة");
  await dialog(page)
    .getByRole("button", { name: "حذف خامة الصرف 2", exact: true })
    .click();
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.orders[0].routingNote = "تعديل خارجي";
    s.revision++;
    localStorage.setItem(k, JSON.stringify(s));
  }, receptionKey);
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("تغيّر الطلب");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
});

test("custom orders without recipes can be reviewed with explicitly selected materials and are never silently marked as consumed", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await movement(page, "opening", "5");
  await navigate(page, "reception");
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  for (const [label, value] of [
    ["اسم العميل", "عميل يدوي"],
    ["اسم العمل", "عمل مخصص"],
    ["وصف البند 1", "طباعة خاصة"],
    ["سعر الوحدة 1", "100"],
  ])
    await dialog(page).getByLabel(label, { exact: true }).fill(value);
  await dialog(page)
    .getByLabel("القسم المختص", { exact: true })
    .selectOption("banner");
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await navigate(page, "inventory");
  await page.getByRole("tab", { name: "صرف الطلبات", exact: true }).click();
  await page
    .getByLabel("تصفية المخزون", { exact: true })
    .selectOption("banner");
  await page
    .getByRole("button", { name: "فتح في المكينة", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "بدء التنفيذ", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "تأكيد بدء التنفيذ", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "مراجعة الخامات واعتماد الفعلي", exact: true })
    .click();
  await expect(dialog(page)).toContainText("لا توجد تركيبة");
  await dialog(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("خامة إضافية للعمل المخصص");
  await confirm(page);
  await expect(dialog(page).getByRole("alert")).toContainText("خامة واحدة");
  await dialog(page)
    .getByRole("button", { name: /إضافة خامة للصرف/ })
    .click();
  await dialog(page)
    .getByLabel("خامة الصرف 1", { exact: true })
    .selectOption("1");
  await dialog(page)
    .getByLabel("الكمية الفعلية 1", { exact: true })
    .fill("0.25");
  await confirm(page);
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(saved.movements[1].department).toBe("banner");
  expect(saved.movements[1].lines[0].plannedMicro).toBe(0);
  expect(saved.movements[1].lines[0].deltaMicro).toBe(-250000);
});

test("missing material definitions stop stock writes after reload without erasing any old movements", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await material(page);
  await movement(page, "opening", "5");
  const before = await page.evaluate((k) => localStorage.getItem(k), key);
  await page.evaluate((k) => localStorage.removeItem(k), catalogKey);
  await page.reload();
  await expect(page.locator("#inventory-warning")).toContainText("تعذر مطابقة");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(before);
});
