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
  ["Reception", "Inventory", "Machine"].map(extract).join("\n") +
    "\n({newMachine,startMachineJob,completeMachineJob,assertMachine,newInventory})",
);
const now = "2026-11-27T10:00:00.000Z",
  later = "2026-11-27T11:00:00.000Z";
const order = () => ({
  id: 1,
  department: "banner",
  sentAt: now,
  items: [{ unit: "متر مربع", qtyMilli: 5000 }],
});
test("machine accepts only sent banner orders and starts once without touching stock or order data", () => {
  const s = m.newMachine(),
    o = order(),
    before = JSON.stringify(o);
  assert.throws(() =>
    m.startMachineJob(s, { ...o, department: "paper" }, "أحمد", now),
  );
  assert.throws(() =>
    m.startMachineJob(s, { ...o, sentAt: null }, "أحمد", now),
  );
  assert.throws(() => m.startMachineJob(s, o, "", now));
  m.startMachineJob(s, o, "مشغل المكينة", now);
  assert.equal(s.jobs[0].completedAt, null);
  assert.equal(s.jobs[0].startedBy, "مشغل المكينة");
  assert.equal(JSON.stringify(o), before);
  assert.throws(() => m.startMachineJob(s, o, "أحمد", now), /مرة أخرى/);
  m.assertMachine(s);
});
test("completion needs a start and approved consumption and does not debit inventory a second time", () => {
  const s = m.newMachine(),
    o = order(),
    stock = m.newInventory(),
    body = { actor: "أحمد", note: "طباعة مكتملة" };
  assert.throws(() => m.completeMachineJob(s, o, stock, body, later), /أولًا/);
  m.startMachineJob(s, o, "أحمد", now);
  assert.throws(
    () => m.completeMachineJob(s, o, stock, body, later),
    /الخامات/,
  );
  stock.movements.push({
    type: "production",
    orderId: 1,
    department: "banner",
  });
  const before = JSON.stringify(stock);
  m.completeMachineJob(s, o, stock, body, later);
  assert.equal(s.jobs[0].completedAt, later);
  assert.equal(JSON.stringify(stock), before);
  assert.throws(
    () => m.completeMachineJob(s, o, stock, body, later),
    /مرة أخرى/,
  );
  m.assertMachine(s);
});
test("jobs without a recipe may finish only with an explicit no-consumption declaration and explanation", () => {
  const s = m.newMachine(),
    o = order(),
    stock = m.newInventory();
  m.startMachineJob(s, o, "أحمد", now);
  assert.throws(() =>
    m.completeMachineJob(
      s,
      o,
      stock,
      { actor: "أحمد", noMaterials: true, note: "" },
      later,
    ),
  );
  const before = JSON.stringify(s);
  o.items[0].catalog = {
    unit: "متر مربع",
    recipe: [
      {
        materialId: 1,
        name: "رول",
        code: "0001",
        unit: "متر طولي",
        qtyMilli: 1000,
        dimensions: {
          unit: "m",
          widthMilli: 3200,
          lengthMilli: 0,
          thicknessMilli: 0,
        },
      },
    ],
  };
  assert.throws(() =>
    m.completeMachineJob(
      s,
      o,
      stock,
      { actor: "أحمد", noMaterials: true, note: "محاولة" },
      later,
    ),
  );
  assert.equal(JSON.stringify(s), before);
  delete o.items[0].catalog;
  m.completeMachineJob(
    s,
    o,
    stock,
    { actor: "أحمد", noMaterials: true, note: "تصحيح ملف فقط دون طباعة" },
    later,
  );
  assert.equal(s.jobs[0].noMaterials, true);
  m.assertMachine(s);
});
test("malformed machine records, duplicate order jobs and invalid completion chronology are rejected", () => {
  const s = m.newMachine();
  m.startMachineJob(s, order(), "أحمد", now);
  for (const mutate of [
    (v) => v.jobs.push({ ...v.jobs[0] }),
    (v) => (v.jobs[0].startedBy = ""),
    (v) => (v.jobs[0].orderId = 0),
    (v) => (v.jobs[0].startedAt = "wrong"),
    (v) => (v.jobs[0].noMaterials = true),
    (v) => {
      v.jobs[0].completedAt = "2026-11-26T10:00:00Z";
      v.jobs[0].completedBy = "أحمد";
    },
  ]) {
    const bad = JSON.parse(JSON.stringify(s));
    mutate(bad);
    assert.throws(() => m.assertMachine(bad));
  }
});
