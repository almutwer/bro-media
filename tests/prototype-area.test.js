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
const m = vm.runInNewContext(
  ["Reception", "Catalog", "Inventory"].map(extract).join("\n") +
    "\n({newCatalog,saveCatalogEntry,catalogSnapshot,assertCatalog,normalizeItems,lineTotal,newState,createOrder,assertState,sendOrder,issueInvoice,stockEstimate})",
);
const now = "2026-11-27T10:00:00.000Z";
function catalog() {
  const c = m.newCatalog();
  m.saveCatalogEntry(
    c,
    {
      kind: "service",
      pricing: "area",
      name: "طباعة فليكس",
      unit: "قطعة",
      price: "1000",
      description: "",
      recipe: [],
    },
    null,
    now,
  );
  return c;
}
function input(c, area = { width: "3.2", length: "4.7", copies: "2" }) {
  return {
    description: "لافتة جديدة",
    unit: "متر مربع",
    quantity: "999",
    price: "1000",
    catalog: m.catalogSnapshot(c, 1),
    area,
  };
}
test("one square-metre service supports arbitrary sizes without creating dimension-specific catalog entries", () => {
  const c = catalog(),
    link = m.catalogSnapshot(c, 1);
  assert.equal(link.pricing, "area");
  assert.equal(link.unit, "متر مربع");
  m.assertCatalog(c);
  const a = m.normalizeItems([input(c)])[0];
  assert.equal(a.qtyMilli, 30080);
  assert.equal(m.lineTotal(a), 3008000);
  assert.equal(a.area.copies, 2);
  const b = m.normalizeItems([
    input(c, { width: "2", length: "6.25", copies: "1" }),
  ])[0];
  assert.equal(b.qtyMilli, 12500);
  assert.equal(m.lineTotal(b), 1250000);
  assert.equal(c.entries.length, 1);
  assert.equal(m.stockEstimate({ items: [a] }).materials.length, 0);
  assert.match(m.stockEstimate({ items: [a] }).warnings[0], /طول الرول/);
});
test("area prices use exact dimensional micro-area, round currency only once and keep existing quantity pricing", () => {
  const c = catalog(),
    a = m.normalizeItems([
      {
        ...input(c, { width: "1.111", length: "1.111", copies: "3" }),
        price: "999.99",
      },
    ])[0];
  assert.equal(a.qtyMilli, 3703);
  assert.equal(m.lineTotal(a), 370293); // 3.702963 * 999.99 -> 3702.93 SDG
  const fixed = m.normalizeItems([
    { description: "قديم", unit: "قطعة", quantity: "3", price: "10.5" },
  ])[0];
  assert.equal(m.lineTotal(fixed), 3150);
  assert.equal(fixed.area, undefined);
});
test("invalid dimensions, fractional copies, mismatched square-metre units and excessive totals cannot be saved", () => {
  const c = catalog();
  for (const area of [
    { width: "", length: "4", copies: "1" },
    { width: "-1", length: "4", copies: "1" },
    { width: "3", length: "4", copies: "1.5" },
    { width: "1001", length: "1", copies: "1" },
    { width: "1000", length: "1000", copies: "1" },
    { width: ".001", length: ".001", copies: "1" },
  ])
    assert.throws(() => m.normalizeItems([input(c, area)]));
  const a = input(c);
  delete a.area;
  assert.throws(() => m.normalizeItems([a]));
  assert.throws(() => m.normalizeItems([{ ...input(c), unit: "قطعة" }]));
  assert.throws(() =>
    m.saveCatalogEntry(
      c,
      {
        kind: "service",
        pricing: "area",
        name: "فليكس",
        price: "1",
        recipe: [{}],
      },
      1,
      now,
    ),
  );
});
test("order, routing and linked invoice preserve size snapshots; changed catalog prices never rewrite existing orders", () => {
  const c = catalog(),
    r = m.newState();
  const o = m.createOrder(
    r,
    {
      customerName: "معرض النور",
      customerPhone: "",
      title: "لافتة",
      department: "banner",
      priority: "normal",
      dueDate: "",
      specifications: "",
      discount: "0",
      items: [input(c)],
    },
    now,
    "أحمد",
  );
  m.sendOrder(r, o.id, "راجع المقاس", now);
  const invoice = m.issueInvoice(
    r,
    { orderId: o.id, paid: "0", method: "نقدي", notes: "" },
    now,
    "أحمد",
  );
  assert.equal(JSON.stringify(invoice.items), JSON.stringify(o.items));
  assert.equal(m.lineTotal(invoice.items[0]), 3008000);
  m.assertState(r);
  m.saveCatalogEntry(
    c,
    {
      kind: "service",
      pricing: "area",
      name: "طباعة فليكس",
      unit: "متر مربع",
      price: "2000",
      description: "",
      recipe: [],
    },
    1,
    now,
  );
  assert.equal(o.items[0].priceMinor, 100000);
  assert.equal(o.items[0].catalog.priceMinor, 100000);
  o.items[0].area.lengthMilli = 4000;
  assert.throws(() => m.assertState(r));
});
