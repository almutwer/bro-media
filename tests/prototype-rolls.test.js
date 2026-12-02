import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const html = await readFile("prototype.html", "utf8");
const extract = (n) =>
  html.match(
    new RegExp(
      `/\\* ${n} model start \\*/([\\s\\S]*?)/\\* ${n} model end \\*/`,
    ),
  )[1];
const m = vm.runInNewContext(
  ["Reception", "Catalog", "Inventory"].map(extract).join("\n") +
    "\n({chooseRoll,rollWidthMicro,rollWaste,checkedRollPlan,normalizeItems,stockEstimate,newCatalog,saveCatalogMaterial,saveRollGroup,saveRollGroupRoll,removeCatalogMaterial,migrateCatalog,rollGroupsOf,rollsOfGroup,assertCatalog,newInventory,recordStockMovement,recordProductionIssue,stockBalances})",
);
const area = (a = 1.5, b = 2, copies = 2) => ({
  widthMilli: Math.round(a * 1000),
  lengthMilli: Math.round(b * 1000),
  copies,
});
const raw = (id, width, family = "فليكس", extra = {}) => ({
  id,
  code: String(id).padStart(4, "0"),
  name: `رول ${width}`,
  rollFamily: family,
  unit: "متر طولي",
  active: true,
  dimensions: {
    widthMilli: width * 1000,
    lengthMilli: 0,
    thicknessMilli: 0,
    unit: "m",
  },
  ...extra,
});
const stock = (...rows) => new Map(rows.map((r) => [r.id, 20000000]));
test("roll choice groups identical copies, compares rotations and chooses minimum area waste only within the requested material family", () => {
  const rows = [raw(1, 1.6), raw(2, 3), raw(3, 2), raw(4, 3, "بنر")];
  const p = m.chooseRoll(area(), "فليكس", rows, stock(...rows));
  assert.equal(p.materialId, 2);
  assert.equal(p.perRow, 2);
  assert.equal(p.rows, 1);
  assert.equal(p.linearMicro, 2000000);
  assert.equal(m.rollWaste(area(), p), 0n);
  const swapped = m.chooseRoll(area(2, 1.5), "فليكس", rows, stock(...rows));
  assert.equal(swapped.materialId, p.materialId);
  assert.equal(swapped.linearMicro, p.linearMicro);
  assert.equal(swapped.rotated, true);
});
test("insufficient, inactive, ungrouped, incompatible-unit and too-narrow rolls are excluded; the planner never joins or silently substitutes families", () => {
  const rows = [
    raw(1, 3),
    raw(2, 1.6),
    raw(3, 3, "بنر"),
    raw(4, 3, "فليكس", { active: false }),
    raw(5, 3, "فليكس", { unit: "متر مربع" }),
    raw(6, 3, ""),
  ];
  const balances = stock(...rows);
  balances.set(1, 1000000);
  const p = m.chooseRoll(area(), "فليكس", rows, balances);
  assert.equal(p.materialId, 2);
  assert.equal(p.linearMicro, 4000000);
  assert.equal(m.rollWaste(area(), p), 400000000000n);
  assert.throws(() => m.chooseRoll(area(4, 5, 1), "فليكس", rows, balances));
  assert.throws(() => m.chooseRoll(area(), "ورق", rows, balances));
  balances.set(2, 3999999);
  assert.throws(() => m.chooseRoll(area(), "فليكس", rows, balances));
});
test("dimension units are converted exactly and ties are stable independently of catalog array order", () => {
  assert.equal(m.rollWidthMicro(raw(1, 3.2)), 3200000);
  assert.equal(
    m.rollWidthMicro(
      raw(1, 0, "فليكس", { dimensions: { widthMilli: 320000, unit: "cm" } }),
    ),
    3200000,
  );
  assert.equal(
    m.rollWidthMicro(
      raw(1, 0, "فليكس", { dimensions: { widthMilli: 3200000, unit: "mm" } }),
    ),
    3200000,
  );
  const rows = [raw(2, 3), raw(1, 3)];
  assert.equal(
    m.chooseRoll(area(), "فليكس", rows, stock(...rows)).materialId,
    1,
  );
  assert.equal(
    m.chooseRoll(area(), "فليكس", rows.reverse(), stock(...rows)).materialId,
    1,
  );
});
test("planner output agrees with exhaustive uniform-row layouts for all small copy counts and side permutations", () => {
  for (let a = 1; a <= 5; a++)
    for (let b = 1; b <= 5; b++)
      for (let copies = 1; copies <= 12; copies++) {
        const ar = area(a / 2, b / 2, copies),
          rows = [raw(1, 1.6), raw(2, 2.5), raw(3, 3.2)],
          balances = new Map(rows.map((r) => [r.id, 1000000000]));
        let brute = null;
        for (const r of rows)
          for (const [across, along] of [
            [ar.widthMilli, ar.lengthMilli],
            [ar.lengthMilli, ar.widthMilli],
          ])
            for (let per = 1; per <= copies; per++) {
              if (per * across * 1000 > m.rollWidthMicro(r)) continue;
              const linear = Math.ceil(copies / per) * along * 1000,
                waste =
                  BigInt(m.rollWidthMicro(r)) * BigInt(linear) -
                  BigInt(ar.widthMilli) *
                    BigInt(ar.lengthMilli) *
                    BigInt(copies) *
                    1000000n;
              if (
                !brute ||
                waste < brute.waste ||
                (waste === brute.waste && linear < brute.linear)
              )
                brute = { waste, linear };
            }
        if (!brute) {
          assert.throws(() => m.chooseRoll(ar, "فليكس", rows, balances));
          continue;
        }
        const p = m.chooseRoll(ar, "فليكس", rows, balances);
        assert.equal(m.rollWaste(ar, p), brute.waste);
        assert.equal(p.linearMicro, brute.linear);
      }
});
test("immutable order roll snapshots feed the existing stock estimate and actual approval ledger once, without using sale area as linear consumption", () => {
  const c = m.newCatalog(),
    now = "2026-11-27T10:00:00.000Z";
  m.saveCatalogMaterial(
    c,
    {
      name: "رول فليكس",
      unit: "متر طولي",
      rollFamily: "فليكس",
      dimensions: { width: "3", unit: "m" },
      notes: "",
    },
    null,
    now,
  );
  m.assertCatalog(c);
  const i = m.newInventory();
  m.recordStockMovement(
    i,
    c,
    { materialId: 1, type: "opening", quantity: "20", reason: "رصيد" },
    now,
    "أحمد",
  );
  const a = area(),
    plan = m.chooseRoll(a, "فليكس", c.materials, m.stockBalances(i));
  const item = m.normalizeItems([
    {
      description: "لافتة",
      unit: "متر مربع",
      quantity: "6",
      price: "1000",
      area: { width: "1.5", length: "2", copies: "2" },
      rollPlan: plan,
    },
  ])[0];
  const order = {
    id: 1,
    title: "طلب",
    department: "banner",
    sentAt: now,
    items: [item],
  };
  assert.equal(item.qtyMilli, 6000);
  assert.equal(m.stockEstimate(order).materials[0].plannedMicro, 2000000);
  m.recordProductionIssue(
    i,
    c,
    order,
    {
      actor: "المشغّل",
      reason: "هالك تجهيز",
      lines: [{ materialId: 1, quantity: "2.1" }],
    },
    now,
  );
  assert.equal(m.stockBalances(i).get(1), 17900000);
  assert.equal(i.movements[1].lines[0].plannedMicro, 2000000);
  assert.throws(() =>
    m.recordProductionIssue(
      i,
      c,
      order,
      {
        actor: "المشغّل",
        reason: "تكرار",
        lines: [{ materialId: 1, quantity: "2.1" }],
      },
      now,
    ),
  );
  for (const patch of [
    { linearMicro: 1 },
    { rows: 99 },
    { perRow: 0 },
    { rotated: "yes" },
    { unit: "متر مربع" },
    { rollWidthMicro: 1 },
  ])
    assert.throws(() => m.checkedRollPlan({ ...plan, ...patch }, a));
});
test("one material definition with roll variants: group save, duplicate guard, cascade rename and roll link validation", () => {
  const c = m.newCatalog(),
    now = "2026-11-27T10:00:00.000Z";
  const group = m.saveRollGroup(
    c,
    { name: "فليكس", notes: "نوع واحد" },
    null,
    now,
  );
  assert.equal(c.rollGroups.length, 1);
  assert.equal(group.id, 1);
  assert.equal(group.name, "فليكس");
  assert.throws(() => m.saveRollGroup(c, { name: "فليكس" }, null, now));
  const roll = m.saveRollGroupRoll(
    c,
    group,
    { name: "رول 1.6", width: "1.6", notes: "" },
    null,
    now,
  );
  assert.equal(roll.unit, "متر طولي");
  assert.equal(roll.rollGroupId, group.id);
  assert.equal(roll.rollFamily, "فليكس");
  assert.equal(roll.dimensions.widthMilli, 1600);
  assert.equal(m.rollsOfGroup(c, group).length, 1);
  m.assertCatalog(c);
  m.saveRollGroup(c, { name: "فليكس جديد" }, group.id, now);
  assert.equal(c.rollGroups[0].name, "فليكس جديد");
  assert.equal(roll.rollFamily, "فليكس جديد");
  assert.throws(() => {
    const bad = m.newCatalog();
    bad.rollGroups = [
      {
        id: 1,
        name: "فليكس",
        notes: "",
        active: true,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      },
    ];
    bad.materials = [
      {
        id: 1,
        code: "0001",
        name: "رول",
        unit: "متر طولي",
        active: true,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        dimensions: {
          widthMilli: 1600,
          lengthMilli: 0,
          thicknessMilli: 0,
          unit: "m",
        },
        rollGroupId: 99,
        rollFamily: "فليكس",
      },
    ];
    m.assertCatalog(bad);
  });
});
test("legacy per-roll materials are migrated into one definition and rolls keep their stock records", () => {
  const c = m.newCatalog(),
    now = "2026-11-27T10:00:00.000Z";
  for (const width of [1.6, 3, 2])
    m.saveCatalogMaterial(
      c,
      {
        name: `رول ${width}`,
        unit: "متر طولي",
        rollFamily: "فليكس",
        dimensions: { width: String(width), unit: "m" },
        notes: "",
      },
      null,
      now,
    );
  assert.equal(c.rollGroups.length, 1);
  assert.equal(c.rollGroups[0].name, "فليكس");
  assert.equal(c.materials.length, 3);
  assert.ok(c.materials.every((material) => material.rollGroupId === 1));
  m.assertCatalog(c);
  const i = m.newInventory();
  m.recordStockMovement(
    i,
    c,
    { materialId: 1, type: "opening", quantity: "20", reason: "رصيد" },
    now,
    "أحمد",
  );
  const renamed = JSON.parse(JSON.stringify(c));
  renamed.rollGroups[0].name = "فليكس محسن";
  m.migrateCatalog(renamed);
  assert.equal(renamed.materials.length, 3);
  assert.equal(renamed.materials[0].rollGroupId, 1);
  assert.equal(m.stockBalances(i).get(1), 20000000);
});
test("removing a roll definition keeps the group and rejects materials referenced by recipes", () => {
  const c = m.newCatalog(),
    now = "2026-11-27T10:00:00.000Z";
  const group = m.saveRollGroup(c, { name: "بنر" }, null, now);
  const roll = m.saveRollGroupRoll(
    c,
    group,
    { name: "رول 3", width: "3", notes: "" },
    null,
    now,
  );
  c.entries.push({
    id: 1,
    code: "0001",
    name: "خدمة",
    description: "",
    kind: "service",
    unit: "خدمة",
    priceMinor: 1000,
    active: true,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    recipe: [{ materialId: roll.id, qtyMilli: 1000, dimensions: {} }],
  });
  c.nextEntry = 2;
  assert.throws(() => m.removeCatalogMaterial(c, roll.id, now));
  c.entries[0].recipe = [];
  const removed = m.removeCatalogMaterial(c, roll.id, now);
  assert.equal(removed.id, roll.id);
  assert.equal(c.materials.length, 0);
  assert.equal(c.rollGroups.length, 1);
  m.assertCatalog(c);
});
