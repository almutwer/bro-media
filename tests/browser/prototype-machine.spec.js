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
  machine: "promedia.prototype.machine.v1",
};
function seed() {
  const c = m.newCatalog(),
    r = m.newState(),
    i = m.newInventory(),
    now = "2026-11-27T10:00:00.000Z";
  m.saveCatalogMaterial(
    c,
    {
      name: "رول فليكس",
      unit: "متر طولي",
      dimensions: { width: "3.2", unit: "m" },
      notes: "",
    },
    null,
    now,
  );
  m.saveCatalogEntry(
    c,
    {
      kind: "product",
      name: "طباعة فليكس",
      unit: "قطعة",
      price: "500",
      description: "",
      recipe: [
        {
          materialId: 1,
          quantity: "5",
          dimensions: { width: "3.2", length: "5", unit: "m" },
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
      reason: "رول بداية العمل",
    },
    now,
    "أحمد محمد",
  );
  for (const [department, sent, title] of [
    ["banner", true, "لافتة معرض"],
    ["paper", true, "مطبوعات ورقية"],
    ["banner", false, "مسودة استقبال غير مرسلة"],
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
        specifications: "طباعة ألوان واضحة — عرض 3.2 متر",
        discount: "0",
        items: [
          {
            description: "لافتة فليكس",
            unit: "قطعة",
            quantity: "1",
            price: "500",
            catalog: m.catalogSnapshot(c, 1),
          },
        ],
      },
      now,
      "أحمد محمد",
    );
    if (sent)
      m.sendOrder(r, o.id, "راجع الألوان والملف المرفق قبل الطباعة", now);
  }
  return { [keys.catalog]: c, [keys.reception]: r, [keys.stock]: i };
}
async function setup(page) {
  const data = seed();
  await page.addInitScript((data) => {
    for (const [k, v] of Object.entries(data))
      if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v));
  }, data);
  await page.goto(file + "#machine");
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
  await d(page).getByLabel("اسم المشغّل", { exact: true }).fill("مشغل اللافتات");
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

test("offline machine shows only sent banner orders, starts production, approves actual roll consumption and finishes without a second debit", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await setup(page);
  await expect(page.locator("#machine-panel tbody tr")).toHaveCount(1);
  await expect(page.locator("#machine-panel")).toContainText("لافتة معرض");
  await expect(page.locator("#machine-panel")).not.toContainText(
    "مطبوعات ورقية",
  );
  await open(page);
  await expect(d(page)).toContainText("راجع الألوان");
  await expect(d(page)).not.toContainText("سعر الوحدة");
  await start(page);
  await expect(d(page)).toContainText("قيد التنفيذ");
  let stock = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    keys.stock,
  );
  expect(stock.movements).toHaveLength(1);
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await expect(d(page).getByRole("alert")).toContainText(
    "اعتمد استهلاك الخامات",
  );
  await approve(page);
  await expect(
    d(page).getByRole("heading", { name: "طلب المكينة ORD-0001" }),
  ).toBeVisible();
  stock = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    keys.stock,
  );
  expect(stock.movements).toHaveLength(2);
  expect(stock.movements[1].lines[0].deltaMicro).toBe(-5500000);
  expect(stock.movements[1].lines[0].plannedMicro).toBe(5000000);
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByLabel("ملاحظة الإنهاء", { exact: true })
    .fill("الطباعة مكتملة وجاهزة للتشطيب");
  await d(page)
    .getByRole("button", { name: "تأكيد إنهاء التنفيذ", exact: true })
    .click();
  await expect(d(page)).toContainText("مكتمل");
  await expect(
    d(page).getByRole("button", { name: "بدء التنفيذ", exact: true }),
  ).toHaveCount(0);
  await close(page);
  await page.reload();
  await expect(page.locator("#machine-panel")).toContainText("مكتمل");
  const job = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    keys.machine,
  );
  expect(job.jobs).toHaveLength(1);
  expect(job.jobs[0].startedBy).toBe("مشغل اللافتات");
  expect(job.jobs[0].completedAt).not.toBe(null);
  const after = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    keys.stock,
  );
  expect(after).toEqual(stock);
  const reception = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    keys.reception,
  );
  expect(reception).toEqual(seed()[keys.reception]);
  await page.getByRole("link", { name: "المخزون", exact: true }).click();
  await expect(page.locator("#inventory-panel")).toContainText("14.5");
  expect(errors).toEqual([]);
});

test("the machine downloads actual attached files without opening reception billing or editing controls", async ({
  page,
}) => {
  await setup(page);
  const bytes = "%PDF-1.4\n%%EOF";
  await page.evaluate(
    async ({ key, bytes }) => {
      const state = JSON.parse(localStorage.getItem(key));
      state.orders[0].items[0].attachments = [
        {
          id: "machine-file",
          name: "design.pdf",
          type: "application/pdf",
          size: bytes.length,
          createdAt: new Date().toISOString(),
        },
      ];
      localStorage.setItem(key, JSON.stringify(state));
      await new Promise((resolve, reject) => {
        const req = indexedDB.open("promedia.prototype.order-files.v1", 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore("files", { keyPath: "id" });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction("files", "readwrite");
          tx.objectStore("files").put({
            id: "machine-file",
            blob: new Blob([bytes], { type: "application/pdf" }),
            createdAt: new Date().toISOString(),
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      });
    },
    { key: keys.reception, bytes },
  );
  await page.reload();
  await open(page);
  await expect(
    d(page).getByRole("button", { name: "إصدار فاتورة", exact: true }),
  ).toHaveCount(0);
  await expect(
    d(page).getByRole("button", { name: "تعديل الطلب", exact: true }),
  ).toHaveCount(0);
  const downloaded = page.waitForEvent("download");
  await d(page)
    .getByRole("button", { name: "تنزيل design.pdf", exact: true })
    .click();
  const saved = await downloaded;
  expect(saved.suggestedFilename()).toBe("design.pdf");
  expect(await readFile(await saved.path(), "utf8")).toBe(bytes);
});

test("insufficient stock leaves the consumption form open and does not record a second movement or a completion", async ({
  page,
}) => {
  await setup(page);
  await open(page);
  await start(page);
  await approve(page, "21");
  await expect(d(page).getByRole("alert")).toContainText("الرصيد غير كافٍ");
  await expect(
    d(page).getByLabel("الكمية الفعلية 1", { exact: true }),
  ).toHaveValue("21");
  expect(
    (
      await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)),
        keys.stock,
      )
    ).movements,
  ).toHaveLength(1);
  expect(
    (
      await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)),
        keys.machine,
      )
    ).jobs[0].completedAt,
  ).toBe(null);
});

test("jobs without estimated raw materials require an explicit explained no-consumption declaration instead of a silent finish", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    delete s.orders[0].items[0].catalog;
    localStorage.setItem(k, JSON.stringify(s));
  }, keys.reception);
  await page.reload();
  await open(page);
  await start(page);
  await d(page)
    .getByRole("button", { name: "إنهاء التنفيذ", exact: true })
    .click();
  await expect(d(page).getByRole("checkbox")).not.toBeChecked();
  await d(page)
    .getByLabel("ملاحظة الإنهاء", { exact: true })
    .fill("مراجعة تصميم فقط ولم تُستهلك خامة");
  await d(page).getByRole("checkbox").check();
  await d(page)
    .getByRole("button", { name: "تأكيد إنهاء التنفيذ", exact: true })
    .click();
  await close(page);
  const job = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    keys.machine,
  );
  expect(job.jobs[0].noMaterials).toBe(true);
  expect(
    (
      await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)),
        keys.stock,
      )
    ).movements,
  ).toHaveLength(1);
  await page.getByRole("link", { name: "المخزون", exact: true }).click();
  await page.getByRole("tab", { name: "صرف الطلبات", exact: true }).click();
  await expect(page.locator("#inventory-panel")).toContainText(
    "بلا استهلاك خامات",
  );
});

test("corrupt machine storage is not overwritten when an operator tries to start a job", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(
    (k) => localStorage.setItem(k, '{"broken":true}'),
    keys.machine,
  );
  await page.reload();
  await expect(page.locator("#machine-warning")).toContainText("الحفظ متوقف");
  await open(page);
  await d(page)
    .getByRole("button", { name: "بدء التنفيذ", exact: true })
    .click();
  await d(page)
    .getByRole("button", { name: "تأكيد بدء التنفيذ", exact: true })
    .click();
  await expect(d(page).getByRole("alert")).toContainText("الحفظ متوقف");
  expect(
    await page.evaluate((k) => localStorage.getItem(k), keys.machine),
  ).toBe('{"broken":true}');
});

test("failed and stale operator saves do not falsely start a job", async ({
  page,
}) => {
  await setup(page);
  await open(page);
  await d(page)
    .getByRole("button", { name: "بدء التنفيذ", exact: true })
    .click();
  await page.evaluate((k) => {
    const set = Storage.prototype.setItem;
    window.restoreSet = () => (Storage.prototype.setItem = set);
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException("Quota", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, keys.machine);
  await d(page)
    .getByRole("button", { name: "تأكيد بدء التنفيذ", exact: true })
    .click();
  await expect(d(page).getByRole("alert")).toContainText("لم تُسجل العملية");
  expect(
    await page.evaluate((k) => localStorage.getItem(k), keys.machine),
  ).toBe(null);
  await page.evaluate((k) => {
    window.restoreSet();
    localStorage.setItem(
      k,
      JSON.stringify({ version: 1, revision: 1, jobs: [] }),
    );
  }, keys.machine);
  await d(page)
    .getByRole("button", { name: "تأكيد بدء التنفيذ", exact: true })
    .click();
  await expect(d(page).getByRole("alert")).toContainText(
    "تغيّر الطلب أو سجل المكينة",
  );
});

test("mobile machine search, status filters and navigation work without overflow and untrusted job names remain text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.orders[0].title = '<img src=x onerror="window.badMachine=true">';
    localStorage.setItem(k, JSON.stringify(s));
  }, keys.reception);
  await page.reload();
  await expect(page.locator("#machine-panel")).toContainText("<img src=x");
  expect(await page.evaluate(() => window.badMachine)).toBeUndefined();
  await page
    .getByLabel("حالة طلب المكينة", { exact: true })
    .selectOption("completed");
  await expect(page.locator("#machine-panel")).toContainText(
    "لا توجد نتائج مطابقة",
  );
  await page
    .getByLabel("حالة طلب المكينة", { exact: true })
    .selectOption("waiting");
  await page
    .getByLabel("بحث في طلبات المكينة", { exact: true })
    .fill("ORD-0001");
  await expect(page.locator("#machine-panel tbody tr")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "فتح القائمة الرئيسية", exact: true })
    .click();
  await page.getByRole("link", { name: "لوحة المعلومات", exact: true }).click();
  await expect(page.locator("#dashboard-machine")).toBeVisible();
});
