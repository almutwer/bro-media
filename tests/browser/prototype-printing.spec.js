import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
const file = pathToFileURL(path.resolve("prototype.html")).href;
const html = await readFile("prototype.html", "utf8"),
  extract = (name) =>
    html.match(
      new RegExp(
        `/\\* ${name} model start \\*/([\\s\\S]*?)/\\* ${name} model end \\*/`,
      ),
    )[1];
const m = vm.runInNewContext(
  ["Reception", "Catalog", "Inventory"].map(extract).join("\n") +
    "\n({newCatalog,newState,newInventory,saveCatalogMaterial,saveCatalogEntry,catalogSnapshot,createOrder,sendOrder,recordStockMovement})",
);
const keys = {
  catalog: "promedia.prototype.catalog.v1",
  reception: "promedia.prototype.reception.v1",
  stock: "promedia.prototype.inventory.v1",
  printing: "promedia.prototype.printing.v1",
};
function seed() {
  const c = m.newCatalog(),
    r = m.newState(),
    i = m.newInventory(),
    now = "2026-11-27T10:00:00.000Z";
  m.saveCatalogMaterial(
    c,
    {
      name: "ورق مقوى",
      unit: "جرام",
      dimensions: { width: "1", length: "1", thickness: "300", unit: "mm" },
      notes: "",
    },
    null,
    now,
  );
  m.saveCatalogEntry(
    c,
    {
      kind: "product",
      name: "طباعة كروت",
      unit: "قطعة",
      price: "250",
      description: "",
      recipe: [
        {
          materialId: 1,
          quantity: "5",
          dimensions: { width: "1", length: "1", unit: "m" },
        },
      ],
    },
    null,
    now,
  );
  m.recordStockMovement(
    i,
    c,
    {
      materialId: 1,
      type: "opening",
      quantity: "20",
      reason: "رصيد ورق بداية العمل",
    },
    now,
    "أحمد محمد",
  );
  for (const [department, sent, title] of [
    ["paper", true, "مطبوعات ورقية"],
    ["banner", true, "لافتة معرض"],
    ["paper", false, "مسودة طباعة غير مرسلة"],
  ]) {
    const o = m.createOrder(
      r,
      {
        customerName: "محمد أحمد",
        customerPhone: "0912345678",
        title,
        department,
        priority: "urgent",
        dueDate: "",
        specifications: "طباعة ألوان واضحة",
        discount: "0",
        items: [
          {
            description: "كروت ملونة",
            unit: "قطعة",
            quantity: "1",
            price: "250",
            catalog: m.catalogSnapshot(c, 1),
          },
        ],
      },
      now,
      "أحمد محمد",
    );
    if (sent) m.sendOrder(r, o.id, "راجع الألوان والكمية قبل الطباعة", now);
  }
  return { [keys.catalog]: c, [keys.reception]: r, [keys.stock]: i };
}
async function setup(page) {
  const data = seed();
  await page.addInitScript((data) => {
    for (const [k, v] of Object.entries(data))
      if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v));
  }, data);
  await page.goto(file + "#printing");
}
const d = (p) => p.getByRole("dialog");
const close = (p) =>
  d(p).getByRole("button", { name: "إغلاق النافذة", exact: true }).click();
async function open(page) {
  await page.getByRole("button", { name: "فتح الطلب", exact: true }).click();
}
async function start(page) {
  await d(page)
    .getByRole("button", { name: "بدء التنفيذ", exact: true })
    .click();
  await d(page).getByLabel("اسم المشغّل", { exact: true }).fill("مشغل الطباعة");
  await d(page)
    .getByRole("button", { name: "تأكيد بدء التنفيذ", exact: true })
    .click();
}
async function approve(page, quantity = "5.5") {
  await d(page)
    .getByRole("button", { name: "مراجعة الخامات واعتماد الفعلي", exact: true })
    .click();
  await expect(
    d(page).getByLabel("الكمية الفعلية 1", { exact: true }),
  ).toHaveValue("5");
  await d(page).getByLabel("الكمية الفعلية 1", { exact: true }).fill(quantity);
  await d(page)
    .getByLabel("ملاحظة اعتماد الصرف", { exact: true })
    .fill("اختبار الألوان أضاف نصف متر");
  await d(page)
    .getByRole("button", { name: "تأكيد وحفظ", exact: true })
    .click();
}
const saved = (p, key) =>
  p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

test("offline printing shows only sent paper orders, starts production, approves actual consumption and finishes without a second debit", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(1);
  await expect(page.locator("#printing-panel")).toContainText("مطبوعات ورقية");
  await expect(page.locator("#printing-panel")).not.toContainText("لافتة معرض");
  await open(page);
  await expect(
    d(page).getByRole("heading", { name: "طلب الطباعة ORD-0001" }),
  ).toBeVisible();
  await start(page);
  await expect(d(page)).toContainText("قيد التنفيذ");
  await approve(page);
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await d(page).getByLabel("اسم المشغّل", { exact: true }).fill("مشغل الطباعة");
  await d(page)
    .getByRole("button", { name: "تأكيد إنهاء التنفيذ", exact: true })
    .click();
  await expect(page.locator("#printing-panel")).toContainText("مكتمل");
  const printing = await saved(page, keys.printing);
  expect(printing.jobs).toHaveLength(1);
  expect(printing.jobs[0].completedAt).toBeTruthy();
  const stock = await saved(page, keys.stock);
  const issue = stock.movements.find(
    (item) => item.type === "production" && item.department === "paper",
  );
  expect(issue).toBeTruthy();
  expect(issue.lines[0].deltaMicro).toBe(-5500000);
  // Only one production debit; finishing does not debit again.
  expect(
    stock.movements.filter(
      (item) => item.type === "production" && item.orderId === 1,
    ),
  ).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("the printing screen lists, searches and filters only paper orders independently of the machine", async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(1);
  await page.locator("#printing-search").fill("لافتة");
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(0);
  await page.locator("#printing-search").fill("مطبوعات");
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(1);
  await page.locator("#printing-filter").selectOption("running");
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(0);
  await page.locator("#printing-filter").selectOption("waiting");
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(1);
  // The machine screen is unaffected and shows the banner order.
  await page.goto(file + "#machine");
  await expect(page.locator("#machine-panel tbody tr")).toHaveCount(1);
});

test("corrupt printing storage is preserved and stops saving without overwriting it", async ({
  page,
}) => {
  const data = seed();
  await page.addInitScript((data) => {
    for (const [k, v] of Object.entries(data))
      if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v));
  }, data);
  await page.goto(file + "#printing");
  await page.evaluate(
    (k) => localStorage.setItem(k, "{ not valid json"),
    keys.printing,
  );
  await page.reload();
  await expect(page.locator("#printing-warning")).toContainText("الحفظ متوقف");
  const before = await page.evaluate(
    (k) => localStorage.getItem(k),
    keys.printing,
  );
  expect(before).toBe("{ not valid json");
  // Saving is stopped, but the sent order is still listed for review.
  await expect(page.locator("#printing-panel tbody tr")).toHaveCount(1);
});

test("finishing without approving material consumption is blocked", async ({
  page,
}) => {
  await setup(page);
  await open(page);
  await start(page);
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await expect(d(page).getByRole("alert")).toContainText(
    "اعتمد استهلاك الخامات",
  );
  await close(page);
});

test("a no-recipe paper order finishes only after explicit no-material confirmation", async ({
  page,
}) => {
  const c = m.newCatalog(),
    r = m.newState(),
    i = m.newInventory(),
    now = "2026-11-27T10:00:00.000Z";
  // A product with no recipe: the order has no estimated materials.
  m.saveCatalogEntry(
    c,
    {
      kind: "product",
      name: "طباعة بلا تركيبة",
      unit: "قطعة",
      price: "100",
      description: "",
      recipe: [],
    },
    null,
    now,
  );
  const o = m.createOrder(
    r,
    {
      customerName: "محمد أحمد",
      customerPhone: "0912345678",
      title: "مطبوعات بلا تركيبة",
      department: "paper",
      priority: "normal",
      dueDate: "",
      specifications: "",
      discount: "0",
      items: [
        {
          description: "خدمة طباعة",
          unit: "قطعة",
          quantity: "1",
          price: "100",
          catalog: m.catalogSnapshot(c, 1),
        },
      ],
    },
    now,
    "أحمد محمد",
  );
  m.sendOrder(r, o.id, "راجع قبل الطباعة", now);
  await page.addInitScript(
    (data) => {
      for (const [k, v] of Object.entries(data))
        if (!localStorage.getItem(k))
          localStorage.setItem(k, JSON.stringify(v));
    },
    { [keys.catalog]: c, [keys.reception]: r, [keys.stock]: i },
  );
  await page.goto(file + "#printing");
  await open(page);
  await start(page);
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByRole("checkbox", { name: /أؤكد أن الطلب لم يستهلك/ })
    .check();
  await d(page)
    .getByLabel("ملاحظة الإنهاء", { exact: true })
    .fill("طلب بلا تركيبة مقدرة");
  await d(page)
    .getByRole("button", { name: "تأكيد إنهاء التنفيذ", exact: true })
    .click();
  await expect(page.locator("#printing-panel")).toContainText("مكتمل");
  const printing = await saved(page, keys.printing);
  expect(printing.jobs[0].noMaterials).toBe(true);
});
