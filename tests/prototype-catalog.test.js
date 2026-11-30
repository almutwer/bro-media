import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const html = await readFile("prototype.html", "utf8");
const extract = (name) =>
  html.match(
    new RegExp(
      `/\\* ${name} model start \\*/([\\s\\S]*?)/\\* ${name} model end \\*/`,
    ),
  )[1];
const model = vm.runInNewContext(
  extract("Reception") +
    extract("Catalog") +
    "\n({newCatalog,saveCatalogMaterial,saveCatalogEntry,toggleCatalogRecord,catalogSnapshot,assertCatalog,newState,createOrder,issueInvoice,assertState})",
);
const now = "2026-11-27T10:00:00.000Z";
const material = (overrides = {}) => ({
  code: "RAW-1",
  name: "ورق كوشيه",
  unit: "ورقة",
  dimensions: { width: "70", length: "100", thickness: "", unit: "cm" },
  notes: "ورق 300 جرام",
  ...overrides,
});
const entry = (overrides = {}) => ({
  kind: "product",
  code: "P-1",
  name: "كروت شخصية",
  unit: "علبة",
  price: "150.25",
  description: "100 كرت",
  recipe: [
    {
      materialId: 1,
      quantity: "0.5",
      dimensions: { width: "35", length: "50", thickness: "", unit: "cm" },
    },
  ],
  ...overrides,
});
const create = () => {
  const s = model.newCatalog();
  model.saveCatalogMaterial(s, material(), null, now);
  model.saveCatalogEntry(s, entry(), null, now);
  return s;
};

test("catalog persists exact prices and per-sale-unit consumed material dimensions without any stock balances", () => {
  const s = create();
  model.assertCatalog(s);
  assert.equal(s.entries[0].priceMinor, 15025);
  assert.equal(s.entries[0].recipe[0].qtyMilli, 500);
  assert.equal(s.entries[0].recipe[0].dimensions.widthMilli, 35000);
  assert.equal(s.materials[0].dimensions.widthMilli, 70000);
  assert.equal(s.entries[0].unit, "علبة");
  assert.equal(s.materials[0].unit, "ورقة");
  assert.equal("stock" in s.materials[0], false);
  assert.equal("balance" in s.materials[0], false);
  model.saveCatalogEntry(
    s,
    entry({ kind: "service", code: "S-1", recipe: [], price: "0" }),
    null,
    now,
  );
  assert.equal(s.entries[1].kind, "service");
  model.assertCatalog(s);
});

test("codes, dimensions, money, references and consumed quantities are strictly validated", () => {
  const s = create();
  assert.throws(
    () => model.saveCatalogMaterial(s, material({ code: "raw-1" }), null, now),
    /مستخدم/,
  );
  assert.throws(
    () => model.saveCatalogEntry(s, entry({ code: "p-1" }), null, now),
    /مستخدم/,
  );
  for (const value of ["-1", "0", "1.0001", "oops"]) {
    assert.throws(() =>
      model.saveCatalogEntry(
        s,
        entry({
          code: "P-2",
          recipe: [{ materialId: 1, quantity: value, dimensions: {} }],
        }),
        null,
        now,
      ),
    );
  }
  for (const change of [
    { code: "bad code" },
    { kind: "other" },
    { price: "-1" },
    { price: "1000001" },
    { unit: "" },
    { name: "" },
    { recipe: [{ materialId: 999, quantity: "1" }] },
  ])
    assert.throws(() =>
      model.saveCatalogEntry(
        s,
        entry({ ...change, code: change.code || "P-2" }),
        null,
        now,
      ),
    );
  assert.throws(() =>
    model.saveCatalogMaterial(
      s,
      material({ code: "R-2", dimensions: { width: "-1" } }),
      null,
      now,
    ),
  );
  assert.throws(
    () =>
      model.saveCatalogEntry(
        s,
        entry({
          code: "P-2",
          recipe: Array(21).fill({ materialId: 1, quantity: "1" }),
        }),
        null,
        now,
      ),
    /20/,
  );
});

test("archiving blocks new selections without removing references and material dependencies cannot change units silently", () => {
  const s = create();
  assert.throws(
    () => model.toggleCatalogRecord(s, "material", 1, now),
    /مرتبطة/,
  );
  assert.throws(
    () => model.saveCatalogMaterial(s, material({ unit: "كيلوجرام" }), 1, now),
    /وحدة/,
  );
  model.toggleCatalogRecord(s, "entry", 1, now);
  assert.throws(() => model.catalogSnapshot(s, 1), /متاح/);
  model.toggleCatalogRecord(s, "material", 1, now);
  model.assertCatalog(s);
  assert.throws(() => model.toggleCatalogRecord(s, "entry", 1, now), /فعّل/);
  model.toggleCatalogRecord(s, "material", 1, now);
  model.toggleCatalogRecord(s, "entry", 1, now);
  model.assertCatalog(s);
});

test("reception stores an immutable catalogue recipe snapshot through later price and material changes and invoice issue", () => {
  const c = create(),
    snapshot = model.catalogSnapshot(c, 1),
    s = model.newState();
  const order = model.createOrder(
    s,
    {
      customerName: "عميل",
      customerPhone: "",
      title: "طلب كروت",
      department: "paper",
      priority: "normal",
      dueDate: "",
      specifications: "",
      discount: "0",
      items: [
        {
          description: snapshot.name,
          unit: snapshot.unit,
          quantity: "2.5",
          price: "140",
          catalog: snapshot,
        },
      ],
    },
    now,
    "أحمد محمد",
  );
  model.saveCatalogEntry(
    c,
    entry({
      price: "200",
      recipe: [{ materialId: 1, quantity: "2", dimensions: {} }],
    }),
    1,
    now,
  );
  model.saveCatalogMaterial(c, material({ name: "اسم خامة محدث" }), 1, now);
  assert.equal(order.items[0].catalog.priceMinor, 15025);
  assert.equal(order.items[0].priceMinor, 14000);
  assert.equal(order.items[0].catalog.recipe[0].qtyMilli, 500);
  assert.equal(order.items[0].catalog.recipe[0].name, "ورق كوشيه");
  const invoice = model.issueInvoice(
    s,
    { orderId: 1, paid: "0", method: "نقدي", notes: "" },
    now,
    "أحمد محمد",
  );
  assert.equal(JSON.stringify(invoice.items), JSON.stringify(order.items));
  model.assertState(s);
  assert.equal(c.materials[0].dimensions.widthMilli, 70000);
});

test("malformed stored catalogs and malformed document snapshots are rejected without a migration of old records", () => {
  const source = create();
  for (const mutate of [
    (s) => (s.nextEntry = 1),
    (s) => s.entries.push({ ...s.entries[0] }),
    (s) => (s.materials[0].dimensions.unit = "inch"),
    (s) => (s.entries[0].recipe[0].materialId = 8),
    (s) => (s.entries[0].recipe[0].qtyMilli = -1),
    (s) => (s.materials[0].active = false),
    (s) => (s.entries[0].priceMinor = 0.5),
  ]) {
    const s = JSON.parse(JSON.stringify(source));
    mutate(s);
    assert.throws(() => model.assertCatalog(s));
  }
  const snapshot = model.catalogSnapshot(source, 1);
  snapshot.recipe[0].dimensions.widthMilli = -1;
  assert.throws(() =>
    model.createOrder(
      model.newState(),
      {
        customerName: "عميل",
        customerPhone: "",
        title: "طلب",
        department: "paper",
        priority: "normal",
        dueDate: "",
        specifications: "",
        discount: "0",
        items: [
          {
            description: "بند",
            unit: "قطعة",
            quantity: "1",
            price: "1",
            catalog: snapshot,
          },
        ],
      },
      now,
      "أحمد محمد",
    ),
  );
  model.assertState(model.newState());
});
