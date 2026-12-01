import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
const file = pathToFileURL(path.resolve("prototype.html")).href;
const key = "promedia.prototype.catalog.v1";
const receptionKey = "promedia.prototype.reception.v1";
const dialog = (p) => p.getByRole("dialog");
const save = (p) =>
  dialog(p).getByRole("button", { name: "حفظ", exact: true }).click();
const close = (p) =>
  dialog(p).getByRole("button", { name: "إغلاق النافذة", exact: true }).click();
async function material(page, { name = "ورق كوشيه", unit = "ورقة" } = {}) {
  const originalHash = new URL(page.url()).hash;
  await page.evaluate(() => {
    location.hash = "inventory";
  });
  await expect(page.locator("#inventory-view")).toBeVisible();
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  await expect(
    dialog(page).getByLabel("كود الخامة", { exact: true }),
  ).toHaveAttribute("readonly", "");
  await dialog(page).getByLabel("اسم الخامة", { exact: true }).fill(name);
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill(unit);
  await dialog(page).getByLabel("العرض", { exact: true }).fill("70");
  await dialog(page).getByLabel("الطول", { exact: true }).fill("100");
  await dialog(page)
    .getByLabel("وحدة الأبعاد", { exact: true })
    .selectOption("cm");
  await save(page);
  await expect(dialog(page)).not.toBeVisible();
  await page.evaluate((hash) => {
    location.hash = hash;
  }, originalHash);
}
async function entry(
  page,
  {
    name = "كروت شخصية",
    kind = "product",
    recipe = true,
    price = "150.25",
  } = {},
) {
  await page.evaluate(() => {
    location.hash = "catalog";
  });
  await expect(page.locator("#catalog-view")).toBeVisible();
  await page
    .getByRole("button", { name: /إضافة خدمة أو منتج/ })
    .first()
    .click();
  await dialog(page)
    .getByLabel("نوع الصنف", { exact: true })
    .selectOption(kind);
  await expect(
    dialog(page).getByLabel("كود الصنف", { exact: true }),
  ).toHaveAttribute("readonly", "");
  await dialog(page).getByLabel("اسم الصنف", { exact: true }).fill(name);
  await dialog(page).getByLabel("وحدة البيع", { exact: true }).fill("علبة");
  await dialog(page).getByLabel("سعر البيع (ج.س)", { exact: true }).fill(price);
  await dialog(page)
    .getByLabel("وصف الصنف", { exact: true })
    .fill("علبة 100 كرت");
  if (recipe) {
    await dialog(page)
      .getByRole("button", { name: /إضافة خامة/ })
      .click();
    await dialog(page)
      .getByLabel("الخامة 1", { exact: true })
      .selectOption("1");
    await expect(
      dialog(page).getByLabel("العرض 1", { exact: true }),
    ).toHaveValue("70");
    await dialog(page)
      .getByLabel("الكمية المستهلكة 1", { exact: true })
      .fill("0.5");
    await dialog(page).getByLabel("العرض 1", { exact: true }).fill("35");
    await dialog(page).getByLabel("الطول 1", { exact: true }).fill("50");
  }
  await save(page);
  await expect(dialog(page)).not.toBeVisible();
}
async function prepare(page) {
  await page.goto(file + "#catalog");
  await material(page);
  await entry(page);
}
async function order(page) {
  await page.getByRole("link", { name: "الاستقبال", exact: true }).click();
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل الدليل");
  await dialog(page)
    .getByLabel("اسم العمل", { exact: true })
    .fill("طباعة كروت");
  await dialog(page)
    .getByLabel("القسم المختص", { exact: true })
    .selectOption("paper");
  await dialog(page)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("1");
}

test("offline catalog defines materials, consumed dimensions and sale prices, then fills editable reception lines and preserves linked invoices", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await prepare(page);
  await expect(page.locator("#catalog-panel")).toContainText("كروت شخصية");
  await page.getByRole("button", { name: "التفاصيل", exact: true }).click();
  await expect(dialog(page)).toContainText("ورق كوشيه");
  await expect(dialog(page)).toContainText("0.5");
  await expect(dialog(page)).toContainText("35");
  await close(page);
  await order(page);
  await expect(
    dialog(page).getByLabel("وصف البند 1", { exact: true }),
  ).toHaveValue("كروت شخصية");
  await expect(
    dialog(page).getByLabel("الوحدة 1", { exact: true }),
  ).toHaveValue("علبة");
  await expect(
    dialog(page).getByLabel("سعر الوحدة 1", { exact: true }),
  ).toHaveValue("150.25");
  await dialog(page).getByLabel("الكمية 1", { exact: true }).fill("2.5");
  await dialog(page).getByLabel("سعر الوحدة 1", { exact: true }).fill("140");
  await dialog(page).locator("[data-catalog-info] summary").click();
  await expect(dialog(page).locator("[data-catalog-info]")).toContainText(
    "1.25",
  );
  await expect(dialog(page).locator("#document-total")).toHaveText("350.00");
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "الخامات المطلوبة تخطيطيًا" }),
  ).toBeVisible();
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    receptionKey,
  );
  expect(saved.orders[0].items[0].catalog.recipe[0].qtyMilli).toBe(500);
  expect(saved.orders[0].items[0].catalog.recipe[0].dimensions.widthMilli).toBe(
    35000,
  );
  expect(saved.orders[0].items[0].priceMinor).toBe(14000);
  await dialog(page)
    .getByRole("button", { name: "إصدار فاتورة", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  await close(page);
  await page.reload();
  expect(errors).toEqual([]);
  const c = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(c.materials[0].dimensions.widthMilli).toBe(70000);
  expect(c.entries[0].priceMinor).toBe(15025);
});

test("drafts keep their original recipe snapshot after catalogue changes and direct invoices can use or detach catalogue items", async ({
  page,
}) => {
  await prepare(page);
  await order(page);
  await close(page);
  await page
    .getByRole("link", { name: "الخدمات والمنتجات", exact: true })
    .click();
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await dialog(page).getByLabel("سعر البيع (ج.س)", { exact: true }).fill("200");
  await dialog(page)
    .getByLabel("الكمية المستهلكة 1", { exact: true })
    .fill("2");
  await save(page);
  await page.getByRole("link", { name: "الاستقبال", exact: true }).click();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("الوحدة 1", { exact: true }),
  ).toHaveValue("علبة");
  await expect(
    dialog(page).getByLabel("سعر الوحدة 1", { exact: true }),
  ).toHaveValue("150.25");
  await dialog(page).locator("[data-catalog-info] summary").click();
  await expect(dialog(page).locator("[data-catalog-info]")).toContainText(
    "0.5",
  );
  await dialog(page)
    .getByLabel("الوحدة 1", { exact: true })
    .selectOption("قطعة");
  await expect(dialog(page).locator("[data-catalog-info]")).toContainText(
    "تغيّرت وحدة البند",
  );
  await close(page);
  await page
    .getByRole("button", { name: "فاتورة بيع مباشر", exact: true })
    .first()
    .click();
  await dialog(page)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("1");
  await expect(
    dialog(page).getByLabel("سعر الوحدة 1", { exact: true }),
  ).toHaveValue("200.00");
  await dialog(page)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("custom");
  await expect(dialog(page).locator("[data-catalog-info]")).toBeEmpty();
  await expect(
    dialog(page).getByLabel("وصف البند 1", { exact: true }),
  ).toHaveValue("كروت شخصية");
  await close(page);
});

test("catalog tabs, search, multi-material editing, active filtering and dependency-safe archiving work without deleting history", async ({
  page,
}) => {
  await prepare(page);
  await entry(page, {
    name: "تصميم شعار",
    kind: "service",
    recipe: false,
    price: "500",
  });
  await page.getByRole("tab", { name: "الخدمات", exact: true }).click();
  await expect(page.locator("#catalog-panel")).toContainText("تصميم شعار");
  await expect(page.locator("#catalog-panel")).not.toContainText("كروت شخصية");
  await page.evaluate(() => {
    location.hash = "inventory";
  });
  await expect(page.locator("#inventory-view")).toBeVisible();
  page.once("dialog", (prompt) => prompt.accept());
  await page
    .locator("#inventory-panel")
    .getByRole("button", { name: "تعطيل", exact: true })
    .click();
  await expect(page.locator("#app-toast")).toContainText("الخامة مرتبطة");
  await page.evaluate(() => {
    location.hash = "catalog";
  });
  await expect(page.locator("#catalog-view")).toBeVisible();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: /إضافة خامة/ })
    .click();
  await dialog(page).getByLabel("الخامة 2", { exact: true }).selectOption("1");
  await dialog(page)
    .getByLabel("الكمية المستهلكة 2", { exact: true })
    .fill("0.25");
  await dialog(page).getByLabel("العرض 2", { exact: true }).fill("10");
  await save(page);
  page.once("dialog", (prompt) => prompt.accept());
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تعطيل", exact: true })
    .click();
  await expect(page.locator("#catalog-panel")).not.toContainText("كروت شخصية");
  await page.getByLabel("حالة الصنف", { exact: true }).selectOption("inactive");
  await expect(page.locator("#catalog-panel")).toContainText("كروت شخصية");
  await page.getByLabel("بحث في الدليل", { exact: true }).fill("0001");
  await expect(page.locator("#catalog-panel tbody tr")).toHaveCount(1);
  page.once("dialog", (prompt) => prompt.accept());
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تفعيل", exact: true })
    .click();
  await page.getByLabel("حالة الصنف", { exact: true }).selectOption("all");
  await expect(page.locator("#catalog-panel")).toContainText("كروت شخصية");
});

test("corrupt catalogs are preserved and their editor does not overwrite stored data", async ({
  page,
}) => {
  await page.addInitScript(
    (k) => localStorage.setItem(k, '{"broken":true}'),
    key,
  );
  await page.goto(file + "#catalog");
  await expect(page.locator("#catalog-warning")).toContainText("الحفظ متوقف");
  await page.evaluate(() => {
    location.hash = "inventory";
  });
  await expect(page.locator("#inventory-view")).toBeVisible();
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  await dialog(page).getByLabel("اسم الخامة", { exact: true }).fill("خامة");
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill("قطعة");
  await save(page);
  await expect(dialog(page).getByRole("alert")).toContainText("الحفظ متوقف");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
    '{"broken":true}',
  );
});

test("quota failures do not report a successful catalog save", async ({
  page,
}) => {
  await page.addInitScript((k) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException("Quota", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, key);
  await page.goto(file + "#catalog");
  await page
    .getByRole("button", { name: /إضافة خدمة أو منتج/ })
    .first()
    .click();
  await dialog(page).getByLabel("اسم الصنف", { exact: true }).fill("تصميم");
  await dialog(page).getByLabel("وحدة البيع", { exact: true }).fill("خدمة");
  await dialog(page).getByLabel("سعر البيع (ج.س)", { exact: true }).fill("10");
  await save(page);
  await expect(dialog(page).getByRole("alert")).toContainText(
    "لم تُسجل العملية",
  );
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
});

test("catalog mobile navigation, escaped names and recipe forms work without document overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(file + "#catalog");
  await material(page, {
    name: "<img src=x onerror='window.badCatalog=true'>",
  });
  await page.evaluate(() => {
    location.hash = "inventory";
  });
  await expect(page.locator("#inventory-view")).toBeVisible();
  await expect(page.locator("#inventory-panel")).toContainText("<img src=x");
  expect(await page.evaluate(() => window.badCatalog)).toBeUndefined();
  await entry(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "فتح القائمة الرئيسية", exact: true })
    .click();
  await page.getByRole("link", { name: "لوحة المعلومات", exact: true }).click();
  await expect(page.locator("#dashboard-catalog")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "أقسام النظام" }),
  ).toBeHidden();
});

test("concurrent catalog revisions protect newer records and keep unsaved edits visible", async ({
  page,
}) => {
  await prepare(page);
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await dialog(page).getByLabel("سعر البيع (ج.س)", { exact: true }).fill("300");
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.revision++;
    s.entries[0].priceMinor = 25000;
    s.entries[0].revision++;
    localStorage.setItem(k, JSON.stringify(s));
  }, key);
  await save(page);
  await expect(dialog(page).getByRole("alert")).toContainText(
    "تغيّر الدليل في نافذة أخرى",
  );
  await expect(
    dialog(page).getByLabel("سعر البيع (ج.س)", { exact: true }),
  ).toHaveValue("300");
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)).entries[0].priceMinor,
      key,
    ),
  ).toBe(25000);
});

test("catalogue selection and draft restoration keep an order line's attachments and tiny consumption is never rounded to zero", async ({
  page,
}) => {
  await prepare(page);
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await dialog(page)
    .getByLabel("الكمية المستهلكة 1", { exact: true })
    .fill("0.001");
  await save(page);
  await order(page);
  await dialog(page).getByLabel("الكمية 1", { exact: true }).fill("0.001");
  await dialog(page).locator("[data-catalog-info] summary").click();
  await expect(dialog(page).locator("[data-catalog-info]")).toContainText(
    "0.000001",
  );
  await dialog(page)
    .getByLabel("إرفاق مستند للبند 1", { exact: true })
    .setInputFiles({
      name: "design.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF"),
    });
  await expect(dialog(page).locator("[data-upload-status]")).toHaveText(
    "تم إرفاق الملفات محليًا",
  );
  await close(page);
  await page.reload();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByRole("button", { name: "تنزيل design.pdf", exact: true }),
  ).toBeVisible();
  await dialog(page).locator("[data-catalog-info] summary").click();
  await expect(dialog(page).locator("[data-catalog-info]")).toContainText(
    "0.000001",
  );
  const download = page.waitForEvent("download");
  await dialog(page)
    .getByRole("button", { name: "تنزيل design.pdf", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("design.pdf");
});

test("read-only automatic codes start separately at 0001, do not reserve on cancel, and share item numbering across services/products", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  await expect(
    dialog(page).getByLabel("كود الخامة", { exact: true }),
  ).toHaveValue("0001");
  await expect(
    dialog(page).getByLabel("كود الخامة", { exact: true }),
  ).toHaveAttribute("readonly", "");
  await close(page);
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(null);
  await material(page);
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  await expect(
    dialog(page).getByLabel("كود الخامة", { exact: true }),
  ).toHaveValue("0002");
  await close(page);
  await entry(page, { name: "تصميم", kind: "service", recipe: false });
  let saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(saved.materials[0].code).toBe("0001");
  expect(saved.entries[0].code).toBe("0001");
  await entry(page, { name: "منتج ثان", kind: "product", recipe: false });
  await page.reload();
  saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  expect(saved.entries.map((item) => item.code)).toEqual(["0001", "0002"]);
  await page
    .locator("#catalog-panel tbody tr")
    .filter({ hasText: "تصميم" })
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await expect(
    dialog(page).getByLabel("كود الصنف", { exact: true }),
  ).toHaveValue("0001");
  await dialog(page)
    .getByLabel("اسم الصنف", { exact: true })
    .fill("تصميم محدث");
  await save(page);
  saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  expect(saved.entries[0].code).toBe("0001");
});

test("existing catalog codes are preserved while new codes are generated automatically without a destructive migration", async ({
  page,
}) => {
  await prepare(page);
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.materials[0].code = "RAW-1";
    s.entries[0].code = "P-1";
    localStorage.setItem(k, JSON.stringify(s));
  }, key);
  await page.reload();
  await page
    .locator("#catalog-panel")
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await expect(
    dialog(page).getByLabel("كود الصنف", { exact: true }),
  ).toHaveValue("P-1");
  await dialog(page).getByLabel("سعر البيع (ج.س)", { exact: true }).fill("200");
  await save(page);
  await entry(page, { name: "صنف جديد", recipe: false });
  await material(page, { name: "خامة جديدة" });
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  expect(saved.entries.map((item) => item.code)).toEqual(["P-1", "0001"]);
  expect(saved.materials.map((item) => item.code)).toEqual(["RAW-1", "0001"]);
});
