import { test, expect } from "@playwright/test";
import path from "node:path";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
const file = pathToFileURL(path.resolve("prototype.html")).href;
const ck = "promedia.prototype.catalog.v1",
  rk = "promedia.prototype.reception.v1",
  sk = "promedia.prototype.inventory.v1";
const d = (p) => p.getByRole("dialog");
const close = (p) =>
  d(p).getByRole("button", { name: "إغلاق النافذة", exact: true }).click();
const html = await readFile("prototype.html", "utf8");
const extract = (n) =>
  html.match(
    new RegExp(
      `/\\* ${n} model start \\*/([\\s\\S]*?)/\\* ${n} model end \\*/`,
    ),
  )[1];
const model = vm.runInNewContext(
  ["Reception", "Catalog", "Inventory"].map(extract).join("\n") +
    "\n({newCatalog,newInventory,saveCatalogMaterial,recordStockMovement})",
);
function rollSeed() {
  const c = model.newCatalog(),
    i = model.newInventory(),
    now = "2026-11-27T10:00:00.000Z";
  model.saveCatalogMaterial(
    c,
    {
      name: "رول فليكس عرض 3.2 م",
      unit: "متر طولي",
      rollFamily: "فليكس",
      dimensions: { width: "3.2", unit: "m" },
      notes: "",
    },
    null,
    now,
  );
  model.recordStockMovement(
    i,
    c,
    {
      materialId: 1,
      type: "opening",
      quantity: "20",
      reason: "رصيد تجربة الرول",
    },
    now,
    "أحمد",
  );
  return { c, i };
}
async function service(p, withRoll = true) {
  await p.goto(file + "#catalog");
  await p
    .getByRole("button", { name: "إضافة خدمة أو منتج", exact: true })
    .first()
    .click();
  await d(p).getByLabel("اسم الصنف", { exact: true }).fill("طباعة فليكس");
  await d(p).getByLabel("طريقة التسعير", { exact: true }).selectOption("area");
  await expect(d(p).getByLabel("وحدة البيع", { exact: true })).toHaveValue(
    "متر مربع",
  );
  await expect(d(p).getByLabel("وحدة البيع", { exact: true })).toHaveAttribute(
    "readonly",
    "",
  );
  await d(p).getByLabel("سعر البيع (ج.س)", { exact: true }).fill("1000");
  await d(p).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(d(p)).not.toBeVisible();
  if (withRoll) {
    await p.evaluate(
      ({ c, i, ck, sk }) => {
        const catalog = JSON.parse(localStorage.getItem(ck));
        catalog.materials = c.materials;
        catalog.nextMaterial = c.nextMaterial;
        localStorage.setItem(ck, JSON.stringify(catalog));
        localStorage.setItem(sk, JSON.stringify(i));
      },
      { ...rollSeed(), ck, sk },
    );
    await p.reload();
  }
}
async function order(p) {
  await p.evaluate(() => (location.hash = "reception"));
  await p.getByRole("button", { name: "طلب جديد", exact: true }).click();
  await d(p).getByLabel("اسم العميل", { exact: true }).fill("معرض النور");
  await d(p)
    .getByLabel("اسم العمل", { exact: true })
    .fill("لافتة بمقاس العميل");
  await d(p).getByLabel("القسم المختص", { exact: true }).selectOption("banner");
  await d(p)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("1");
  await d(p)
    .getByLabel("نوع الخامة للبند 1", { exact: true })
    .selectOption("فليكس");
}
async function size(p, width = "3.2", length = "4.7", copies = "2") {
  await d(p).getByLabel("الضلع الأول بالمتر 1", { exact: true }).fill(width);
  await d(p).getByLabel("الضلع الثاني بالمتر 1", { exact: true }).fill(length);
  await d(p).getByLabel("عدد النسخ 1", { exact: true }).fill(copies);
}
async function stored(p, key) {
  return p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
}

test("one area-priced service accepts arbitrary customer dimensions, restores size drafts and preserves them through editing, billing and machine routing offline", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await service(page);
  await order(page);
  await size(page);
  await expect(d(page).getByLabel("الكمية 1", { exact: true })).toHaveValue(
    "30.08",
  );
  await expect(page.locator("#document-total")).toHaveText("30,080.00");
  await expect(d(page).getByLabel("الوحدة 1", { exact: true })).toBeDisabled();
  await close(page);
  await page.reload();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    d(page).getByLabel("الضلع الثاني بالمتر 1", { exact: true }),
  ).toHaveValue("4.7");
  await expect(d(page).getByLabel("عدد النسخ 1", { exact: true })).toHaveValue(
    "2",
  );
  await expect(page.locator("#document-total")).toHaveText("30,080.00");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(d(page)).toContainText("4.7 م × 2 نسخة");
  await d(page)
    .getByRole("button", { name: "تعديل الطلب", exact: true })
    .click();
  await expect(
    d(page).getByLabel("الضلع الأول بالمتر 1", { exact: true }),
  ).toHaveValue("3.2");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await d(page)
    .getByRole("button", { name: "إصدار فاتورة", exact: true })
    .click();
  await expect(d(page)).toContainText("4.7 م × 2 نسخة");
  await d(page)
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(d(page)).toContainText("30,080.00");
  await close(page);
  await page.getByRole("tab", { name: /^الطلبات [0-9]/ }).click();
  await page.getByRole("button", { name: "إرسال للقسم", exact: true }).click();
  await d(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await expect(d(page)).not.toBeVisible();
  await page.evaluate(() => (location.hash = "machine"));
  await page.getByRole("button", { name: "فتح الطلب", exact: true }).click();
  await expect(d(page)).toContainText("3.2 م × 4.7 م × 2 نسخة");
  await expect(d(page)).toContainText("الرول المختار تلقائيًا");
  await expect(d(page)).not.toContainText("30,080.00");
  const r = await stored(page, rk);
  expect(r.invoices[0].items).toEqual(r.orders[0].items);
  expect(r.orders[0].items[0].area).toEqual({
    widthMilli: 3200,
    lengthMilli: 4700,
    copies: 2,
  });
  expect((await stored(page, ck)).entries).toHaveLength(1);
  expect((await stored(page, sk)).movements).toHaveLength(1);
  await close(page);
  await order(page);
  await size(page, "2", "6.25", "1");
  await expect(page.locator("#document-total")).toHaveText("12,500.00");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  expect((await stored(page, ck)).entries).toHaveLength(1);
  expect((await stored(page, rk)).orders).toHaveLength(2);
  expect(errors).toEqual([]);
});

test("invalid/incomplete dimensions remain drafts and exact micro-area pricing is distinct from the rounded quantity display", async ({
  page,
}) => {
  await service(page);
  await order(page);
  await d(page).getByLabel("الضلع الأول بالمتر 1", { exact: true }).fill("3");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  expect(await stored(page, rk)).toBeNull();
  await close(page);
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    d(page).getByLabel("الضلع الأول بالمتر 1", { exact: true }),
  ).toHaveValue("3");
  await expect(
    d(page).getByLabel("الضلع الثاني بالمتر 1", { exact: true }),
  ).toHaveValue("");
  await size(page, "1.111", "1.111", "3");
  await d(page).getByLabel("سعر الوحدة 1", { exact: true }).fill("999.99");
  await expect(d(page).getByLabel("الكمية 1", { exact: true })).toHaveValue(
    "3.703",
  );
  await expect(page.locator("#document-total")).toHaveText("3,702.93");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(d(page)).toContainText("3.702963 م²");
});

test("custom dimensions and removing the catalog link preserve entered size values", async ({
  page,
}) => {
  await service(page);
  await order(page);
  await size(page);
  await d(page)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("custom");
  await expect(
    d(page).getByLabel("حساب بالمتر المربع 1", { exact: true }),
  ).toBeEnabled();
  await expect(
    d(page).getByLabel("الضلع الثاني بالمتر 1", { exact: true }),
  ).toHaveValue("4.7");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  const r = await stored(page, rk);
  expect(r.orders[0].items[0].catalog).toBeUndefined();
  expect(r.orders[0].items[0].area.copies).toBe(2);
});

test("area controls fit mobile without document overflow and failed saves preserve entered dimensions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await service(page);
  await order(page);
  await size(page, "3.2", "6.25", "1");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === key) throw new DOMException("quota", "QuotaExceededError");
      return set.call(this, k, v);
    };
  }, rk);
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await expect(d(page).getByRole("alert")).toContainText("تعذر حفظ السجل");
  await expect(
    d(page).getByLabel("الضلع الثاني بالمتر 1", { exact: true }),
  ).toHaveValue("6.25");
  expect(await stored(page, rk)).toBeNull();
});

test("square-metre billing never becomes linear roll consumption; the operator explicitly issues the actual roll length once", async ({
  page,
}) => {
  await service(page, false);
  await page.evaluate(() => (location.hash = "inventory"));
  await page
    .getByRole("button", { name: "تعريف خامة رول", exact: true })
    .first()
    .click();
  await d(page).getByLabel("اسم الخامة", { exact: true }).fill("فليكس");
  await d(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await page
    .getByRole("button", { name: "إدارة الرولات", exact: true })
    .first()
    .click();
  await d(page)
    .getByRole("button", { name: "+ إضافة عرض", exact: true })
    .click();
  await d(page).getByLabel("عرض الرول بالمتر", { exact: true }).fill("3.2");
  await d(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await page.getByRole("button", { name: "تسجيل حركة", exact: true }).click();
  await d(page).getByLabel("الخامة", { exact: true }).selectOption("1");
  await d(page)
    .getByLabel("نوع الحركة", { exact: true })
    .selectOption("opening");
  await d(page).getByLabel("الكمية", { exact: true }).fill("20");
  await d(page)
    .getByLabel("سبب الحركة / المرجع", { exact: true })
    .fill("رصيد تجربة الرول");
  await d(page)
    .getByRole("button", { name: "تأكيد وحفظ", exact: true })
    .click();
  await order(page);
  await size(page);
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  await d(page)
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  expect((await stored(page, sk)).movements).toHaveLength(1);
  await page.evaluate(() => (location.hash = "machine"));
  await page.getByRole("button", { name: "فتح الطلب", exact: true }).click();
  await d(page)
    .getByRole("button", { name: "بدء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد بدء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "مراجعة الخامات واعتماد الفعلي", exact: true })
    .click();
  await expect(page.locator("#stock-issue-lines tr")).toHaveCount(1);
  await expect(d(page).getByLabel("خامة الصرف 1", { exact: true })).toHaveValue(
    "1",
  );
  await expect(
    d(page).getByLabel("الكمية الفعلية 1", { exact: true }),
  ).toHaveValue("9.4");
  await d(page).getByLabel("الكمية الفعلية 1", { exact: true }).fill("9.6");
  await d(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("نسختان بطول 4.7 م على عرض الرول، وزيادة تجهيز 0.2 م");
  await d(page)
    .getByRole("button", { name: "تأكيد وحفظ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد إنهاء التنفيذ", exact: true })
    .click();
  const stock = await stored(page, sk);
  expect(stock.movements).toHaveLength(2);
  expect(stock.movements[1].lines[0].deltaMicro).toBe(-9600000);
  expect((await stored(page, rk)).orders[0].items[0].qtyMilli).toBe(30080);
  await close(page);
  await page.evaluate(() => (location.hash = "inventory"));
  await expect(page.locator("#inventory-panel")).toContainText("10.4");
});
