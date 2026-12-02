import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import path from "node:path";
import { pathToFileURL } from "node:url";
const file = pathToFileURL(path.resolve("prototype.html")).href;
const html = await readFile("prototype.html", "utf8"),
  extract = (n) =>
    html.match(
      new RegExp(
        `/\\* ${n} model start \\*/([\\s\\S]*?)/\\* ${n} model end \\*/`,
      ),
    )[1];
const m = vm.runInNewContext(
  ["Reception", "Catalog", "Inventory"].map(extract).join("\n") +
    "\n({newCatalog,newInventory,saveCatalogMaterial,saveCatalogEntry,recordStockMovement})",
);
const ck = "promedia.prototype.catalog.v1",
  sk = "promedia.prototype.inventory.v1",
  rk = "promedia.prototype.reception.v1";
const d = (p) => p.getByRole("dialog"),
  close = (p) =>
    d(p).getByRole("button", { name: "إغلاق النافذة", exact: true }).click();
function seed() {
  const c = m.newCatalog(),
    i = m.newInventory(),
    now = "2026-11-27T10:00:00.000Z";
  for (const [width, family] of [
    ["1.6", "فليكس"],
    ["3", "فليكس"],
    ["2", "فليكس"],
    ["3", "بنر"],
  ]) {
    const raw = m.saveCatalogMaterial(
      c,
      {
        name: `رول ${family} عرض ${width}`,
        unit: "متر طولي",
        rollFamily: family,
        dimensions: { width, unit: "m" },
        notes: "",
      },
      null,
      now,
    );
    m.recordStockMovement(
      i,
      c,
      {
        materialId: raw.id,
        type: "opening",
        quantity: "20",
        reason: "رصيد رول تجريبي",
      },
      now,
      "أحمد",
    );
  }
  m.saveCatalogEntry(
    c,
    {
      kind: "service",
      pricing: "area",
      name: "طباعة لافتات",
      unit: "متر مربع",
      price: "1000",
      description: "",
      recipe: [],
    },
    null,
    now,
  );
  return { c, i };
}
async function setup(p) {
  await p.goto(file + "#reception");
  await p.evaluate(
    ({ c, i, ck, sk }) => {
      localStorage.setItem(ck, JSON.stringify(c));
      localStorage.setItem(sk, JSON.stringify(i));
    },
    { ...seed(), ck, sk },
  );
  await p.reload();
  await p.getByRole("button", { name: "طلب جديد", exact: true }).click();
  await d(p).getByLabel("اسم العميل", { exact: true }).fill("معرض النور");
  await d(p)
    .getByLabel("اسم العمل", { exact: true })
    .fill("لافتة حسب مقاس العميل");
  await d(p).getByLabel("القسم المختص", { exact: true }).selectOption("banner");
  await d(p)
    .getByLabel("اختيار خدمة أو منتج للبند 1", { exact: true })
    .selectOption("1");
}
async function sizes(p, a = "1.5", b = "2", copies = "2", index = 1) {
  await d(p).getByLabel(`الضلع الأول بالمتر ${index}`, { exact: true }).fill(a);
  await d(p)
    .getByLabel(`الضلع الثاني بالمتر ${index}`, { exact: true })
    .fill(b);
  await d(p).getByLabel(`عدد النسخ ${index}`, { exact: true }).fill(copies);
}
async function family(p, name = "فليكس", index = 1) {
  await d(p)
    .getByLabel(`نوع الخامة للبند ${index}`, { exact: true })
    .selectOption(name);
}
const saved = (p, key) =>
  p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

test("two interchangeable sides draw a live rectangle, choose the least-waste matching roll and automatically populate the machine's actual-consumption form", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  await sizes(page);
  await family(page);
  await expect(
    d(page).getByRole("img", { name: "شكل اللافتة: ضلع 1.5 متر وضلع 2 متر" }),
  ).toBeVisible();
  await expect(
    d(page).getByLabel("العرض بالمتر 1", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("[data-roll-result]")).toContainText(
    "رول فليكس عرض 3",
  );
  await expect(page.locator("[data-roll-result]")).toContainText(
    "2 نسخة في الصف × 1 صف",
  );
  await expect(page.locator("#document-total")).toHaveText("6,000.00");
  await sizes(page, "2", "1.5");
  await expect(
    d(page).getByRole("img", { name: "شكل اللافتة: ضلع 2 متر وضلع 1.5 متر" }),
  ).toBeVisible();
  await expect(page.locator("[data-roll-result]")).toContainText(
    "استهلاك مقدّر 2 متر طولي",
  );
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  let r = await saved(page, rk);
  expect(r.orders[0].items[0].rollPlan.materialId).toBe(2);
  expect(r.orders[0].items[0].rollPlan.rotated).toBe(true);
  await d(page)
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  expect((await saved(page, sk)).movements).toHaveLength(4);
  r = await saved(page, rk);
  await page.evaluate(() => (location.hash = "machine"));
  await page.getByRole("button", { name: "فتح الطلب", exact: true }).click();
  await expect(d(page)).toContainText("رول فليكس عرض 3");
  await expect(d(page)).not.toContainText("6,000.00");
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
    "2",
  );
  await expect(
    d(page).getByLabel("الكمية الفعلية 1", { exact: true }),
  ).toHaveValue("2");
  await d(page).getByLabel("الكمية الفعلية 1", { exact: true }).fill("2.1");
  await d(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("إضافة 0.1 م للتجهيز");
  await d(page)
    .getByRole("button", { name: "تأكيد وحفظ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد إنهاء التنفيذ", exact: true })
    .click();
  const stock = await saved(page, sk);
  expect(stock.movements).toHaveLength(5);
  expect(stock.movements[4].lines[0].materialId).toBe(2);
  expect(stock.movements[4].lines[0].plannedMicro).toBe(2000000);
  expect(stock.movements[4].lines[0].deltaMicro).toBe(-2100000);
  expect(await saved(page, rk)).toEqual(r);
  expect(errors).toEqual([]);
});

test("missing families and impossible dimensions block saving without losing the draft or silently choosing a different material", async ({
  page,
}) => {
  await setup(page);
  await sizes(page);
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  expect(await saved(page, rk)).toBeNull();
  await expect(page.locator("[data-roll-result]")).toContainText(
    "اختر نوع الخامة",
  );
  await family(page);
  await sizes(page, "4", "5", "1");
  await expect(page.locator("[data-roll-result]")).toContainText("لا يوجد رول");
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  expect(await saved(page, rk)).toBeNull();
  await close(page);
  await page.reload();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    d(page).getByLabel("نوع الخامة للبند 1", { exact: true }),
  ).toHaveValue("فليكس");
  await expect(
    d(page).getByLabel("الضلع الأول بالمتر 1", { exact: true }),
  ).toHaveValue("4");
  await sizes(page);
  await expect(page.locator("[data-roll-result]")).toContainText(
    "رول فليكس عرض 3",
  );
  await family(page, "بنر");
  await expect(page.locator("[data-roll-result]")).toContainText(
    "رول بنر عرض 3",
  );
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  expect((await saved(page, rk)).orders[0].items[0].rollPlan.materialId).toBe(
    4,
  );
});

test("a multi-line order accounts for its own earlier planned consumption, and changed stock is rechecked before sending", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.movements[1].lines[0].deltaMicro = 3000000;
    localStorage.setItem(k, JSON.stringify(s));
  }, sk);
  await sizes(page);
  await family(page);
  await d(page)
    .getByRole("button", { name: "+ إضافة بند", exact: true })
    .click();
  await d(page)
    .getByLabel("اختيار خدمة أو منتج للبند 2", { exact: true })
    .selectOption("1");
  await sizes(page, "1.5", "2", "2", 2);
  await family(page, "فليكس", 2);
  await expect(page.locator("[data-roll-result]").nth(0)).toContainText(
    "رول فليكس عرض 3",
  );
  await expect(page.locator("[data-roll-result]").nth(1)).toContainText(
    "رول فليكس عرض 2",
  );
  await d(page).getByRole("button", { name: "حفظ الطلب", exact: true }).click();
  const before = await saved(page, rk);
  expect(before.orders[0].items[1].rollPlan.materialId).toBe(3);
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.movements[1].lines[0].deltaMicro = 1000000;
    localStorage.setItem(k, JSON.stringify(s));
  }, sk);
  await d(page)
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await expect(d(page).getByRole("alert")).toContainText(
    "رصيد الرول المختار لم يعد كافيًا",
  );
  expect(await saved(page, rk)).toEqual(before);
});

test("the live geometric preview and roll selection fit narrow screens and escape untrusted material family names", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await page.evaluate((k) => {
    const c = JSON.parse(localStorage.getItem(k));
    c.rollGroups[0].name = '<img src=x onerror="window.badRoll=true">';
    c.materials[0].rollFamily = '<img src=x onerror="window.badRoll=true">';
    localStorage.setItem(k, JSON.stringify(c));
  }, ck);
  await sizes(page);
  await family(page, '<img src=x onerror="window.badRoll=true">');
  await expect(page.locator("[data-roll-result]")).toContainText("<img src=x");
  await expect(page.locator("[data-roll-result] img")).toHaveCount(0);
  await expect(
    d(page).getByRole("img", { name: "شكل اللافتة: ضلع 1.5 متر وضلع 2 متر" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(await page.evaluate(() => window.badRoll)).toBeUndefined();
});

test("a material is defined once and its roll variants are managed and persisted from inside it", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await page
    .getByRole("button", { name: "تعريف خامة رول", exact: true })
    .first()
    .click();
  await d(page).getByLabel("اسم الخامة", { exact: true }).fill("فليكس");
  await d(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(d(page)).not.toBeVisible();
  await expect(page.locator("#inventory-panel")).toContainText("فليكس");
  let c = await saved(page, ck);
  expect(c.rollGroups).toHaveLength(1);
  expect(c.rollGroups[0].name).toBe("فليكس");
  expect(c.materials).toHaveLength(0);
  // Open the definition and add a roll from inside it.
  await page
    .getByRole("button", { name: "إدارة الرولات", exact: true })
    .first()
    .click();
  await d(page)
    .getByRole("button", { name: "+ إضافة عرض", exact: true })
    .click();
  await d(page).getByLabel("عرض الرول بالمتر", { exact: true }).fill("3");
  await d(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(d(page)).not.toBeVisible();
  c = await saved(page, ck);
  expect(c.materials).toHaveLength(1);
  expect(c.materials[0].rollGroupId).toBe(c.rollGroups[0].id);
  expect(c.materials[0].rollFamily).toBe("فليكس");
  expect(c.materials[0].dimensions.widthMilli).toBe(3000);
  // The roll is managed inside the definition; its size is not listed in the screen.
  await page.reload();
  await expect(page.locator("#inventory-panel")).toContainText("1 حجم");
  await expect(page.locator("#inventory-panel")).not.toContainText("3 م");
  await page
    .getByRole("button", { name: "إدارة الرولات", exact: true })
    .first()
    .click();
  await expect(d(page)).toContainText("عرض 3 م");
  await d(page)
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
});
