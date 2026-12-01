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
  ["Reception", "Catalog", "Inventory"].map(extract).join("\n") +
    "\n({newInventory,newCatalog,newState,saveCatalogMaterial,saveCatalogEntry,catalogSnapshot,createOrder,sendOrder,stockEstimate,stockBalances,recordStockMovement,recordProductionIssue,saveStockLimit,assertInventory})",
);
const now = "2026-11-27T10:00:00.000Z";
const setup = () => {
  const c = model.newCatalog(),
    s = model.newState(),
    stock = model.newInventory();
  model.saveCatalogMaterial(
    c,
    { name: "ورق", unit: "ورقة", dimensions: {}, notes: "" },
    null,
    now,
  );
  model.saveCatalogEntry(
    c,
    {
      kind: "product",
      name: "كروت",
      unit: "علبة",
      price: "100",
      description: "",
      recipe: [
        {
          materialId: 1,
          quantity: "0.5",
          dimensions: { width: "35", length: "50", unit: "cm" },
        },
      ],
    },
    null,
    now,
  );
  const link = model.catalogSnapshot(c, 1);
  const order = model.createOrder(
    s,
    {
      customerName: "عميل",
      customerPhone: "",
      title: "كروت شخصية",
      department: "paper",
      priority: "normal",
      dueDate: "",
      specifications: "",
      discount: "0",
      items: [
        {
          description: "طباعة",
          unit: "علبة",
          quantity: "2.5",
          price: "100",
          catalog: link,
        },
      ],
    },
    now,
    "أحمد",
  );
  return { c, s, stock, order };
};
const movement = (stock, c, type, quantity, reason = "مرجع حركة") =>
  model.recordStockMovement(
    stock,
    c,
    { materialId: 1, type, quantity, reason },
    now,
    "أحمد",
  );
const approve = (stock, c, order, quantity = "1") =>
  model.recordProductionIssue(
    stock,
    c,
    order,
    {
      actor: "مسؤول الورقية",
      reason: "الاستهلاك الفعلي بعد المراجعة",
      lines: [{ materialId: 1, quantity }],
    },
    now,
  );

test("stock movements derive balances, opening is once only, count adjustment stores the difference, and failures never mutate state", () => {
  const { c, stock } = setup();
  movement(stock, c, "opening", "10");
  movement(stock, c, "receipt", "2.5");
  movement(stock, c, "issue", "0.5");
  assert.equal(model.stockBalances(stock).get(1), 12000000);
  const before = JSON.stringify(stock);
  for (const [type, value] of [
    ["opening", "1"],
    ["issue", "13"],
    ["receipt", "0"],
    ["receipt", "-1"],
    ["receipt", "1.0000001"],
  ])
    assert.throws(() => movement(stock, c, type, value));
  assert.equal(JSON.stringify(stock), before);
  const adjustment = movement(stock, c, "adjustment", "7");
  assert.equal(adjustment.lines[0].deltaMicro, -5000000);
  assert.equal(model.stockBalances(stock).get(1), 7000000);
  movement(stock, c, "adjustment", "0");
  assert.equal(model.stockBalances(stock).get(1), 0);
  model.assertInventory(stock);
});

test("sent orders propose snapshot quantities but debit only the adjusted actual amount at confirmation, once per order", () => {
  const { c, s, stock, order } = setup();
  movement(stock, c, "opening", "10");
  assert.equal(model.stockEstimate(order).materials[0].plannedMicro, 1250000);
  assert.throws(() => approve(stock, c, order), /إرساله/);
  model.sendOrder(s, order.id, "", now);
  assert.equal(model.stockBalances(stock).get(1), 10000000);
  const issued = approve(stock, c, order, "1.1");
  assert.equal(issued.lines[0].plannedMicro, 1250000);
  assert.equal(issued.lines[0].deltaMicro, -1100000);
  assert.equal(issued.department, "paper");
  assert.equal(
    issued.estimate.materials[0].parts[0].dimensions.widthMilli,
    35000,
  );
  assert.equal(model.stockBalances(stock).get(1), 8900000);
  assert.throws(() => approve(stock, c, order), /تكراره/);
  model.assertInventory(stock);
});

test("production approval is atomic on insufficient stock, can record zero usage, and requires actor, reason and all estimated materials", () => {
  const { c, s, stock, order } = setup();
  model.sendOrder(s, order.id, "", now);
  const before = JSON.stringify(stock);
  assert.throws(() => approve(stock, c, order, "1"), /سالب/);
  assert.equal(JSON.stringify(stock), before);
  for (const body of [
    { actor: "", reason: "سبب", lines: [{ materialId: 1, quantity: "0" }] },
    { actor: "مسؤول", reason: "", lines: [{ materialId: 1, quantity: "0" }] },
    { actor: "مسؤول", reason: "سبب", lines: [] },
    {
      actor: "مسؤول",
      reason: "سبب",
      lines: [
        { materialId: 1, quantity: "0" },
        { materialId: 1, quantity: "0" },
      ],
    },
  ])
    assert.throws(() =>
      model.recordProductionIssue(stock, c, order, body, now),
    );
  approve(stock, c, order, "0");
  assert.equal(model.stockBalances(stock).get(1), 0);
  model.assertInventory(stock);
});

test("estimates aggregate repeated materials across order items, preserve micro quantities, and flag unsupported unit changes or custom lines", () => {
  const { order } = setup();
  order.items[0].catalog.recipe[0].qtyMilli = 1;
  order.items[0].qtyMilli = 1;
  assert.equal(model.stockEstimate(order).materials[0].plannedMicro, 1);
  order.items.push(JSON.parse(JSON.stringify(order.items[0])));
  assert.equal(model.stockEstimate(order).materials[0].plannedMicro, 2);
  order.items[0].unit = "قطعة";
  const estimate = model.stockEstimate(order);
  assert.equal(estimate.materials[0].plannedMicro, 1);
  assert.equal(estimate.warnings.length, 1);
  delete order.items[1].catalog;
  assert.equal(model.stockEstimate(order).materials.length, 0);
  assert.equal(model.stockEstimate(order).warnings.length, 2);
});

test("stock limits are optional and malformed movements, duplicate approvals or negative ledger balances are rejected", () => {
  const { c, s, stock, order } = setup();
  model.saveStockLimit(stock, c, 1, "0.000001");
  assert.equal(stock.limits[0].minimumMicro, 1);
  model.saveStockLimit(stock, c, 1, "");
  assert.equal(stock.limits.length, 0);
  assert.throws(() => model.saveStockLimit(stock, c, 99, "1"));
  assert.throws(() => model.saveStockLimit(stock, c, 1, "-1"));
  movement(stock, c, "opening", "10");
  model.sendOrder(s, 1, "", now);
  approve(stock, c, order);
  for (const corrupt of [
    (v) => (v.nextMovement = 1),
    (v) => (v.movements[0].lines[0].deltaMicro = -1),
    (v) => (v.movements[1].lines[0].plannedMicro = 999),
    (v) => (v.movements[1].department = "invalid"),
    (v) => {
      const copy = JSON.parse(JSON.stringify(v.movements[1]));
      copy.id = 3;
      v.movements.push(copy);
      v.nextMovement = 4;
    },
    (v) => (v.movements[1].estimate.materials[0].parts[0].quantityMicro = 8),
  ]) {
    const copy = JSON.parse(JSON.stringify(stock));
    corrupt(copy);
    assert.throws(() => model.assertInventory(copy));
  }
});
