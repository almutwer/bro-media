import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile("prototype.html", "utf8");
const source = html.match(
  /\/\* Reception model start \*\/([\s\S]*?)\/\* Reception model end \*\//,
)[1];
const model = vm.runInNewContext(
  source +
    "\n({newState,createOrder,editOrder,sendOrder,issueInvoice,addPayment,totals,lineTotal,paidTotal,balance,paymentStatus,assertState,decimal,dayKey})",
);
const now = "2026-11-27T10:00:00.000Z";
const orderBody = (overrides = {}) => ({
  customerName: "أحمد محمد",
  customerPhone: "0912345678",
  title: "طباعة كروت",
  department: "paper",
  priority: "normal",
  dueDate: "2026-11-28",
  specifications: "وجهين",
  items: [
    { description: "كروت", quantity: "2", unit: "قطعة", price: "150.25" },
  ],
  discount: "0",
  ...overrides,
});
const create = (state, body = orderBody()) =>
  model.createOrder(state, body, now, "أحمد محمد");
const direct = (overrides = {}) => ({
  customerName: "عميل مباشر",
  customerPhone: "",
  items: [{ description: "منتج", quantity: "2.5", unit: "قطعة", price: "20" }],
  discount: "5",
  paid: "20",
  method: "نقدي",
  ...overrides,
});

test("reception orders require exactly one supported department, real fields, valid quantities and dates", () => {
  const state = model.newState();
  assert.throws(
    () => create(state, orderBody({ department: ["paper", "banner"] })),
    /قسم/,
  );
  assert.throws(() => create(state, orderBody({ department: "other" })), /قسم/);
  assert.throws(
    () => create(state, orderBody({ customerName: " " })),
    /اسم العميل/,
  );
  assert.throws(
    () => create(state, orderBody({ dueDate: "2026-02-30" })),
    /تاريخ/,
  );
  assert.throws(
    () => create(state, orderBody({ dueDate: "2026-11-26" })),
    /يسبق/,
  );
  assert.throws(() => create(state, orderBody({ items: [] })), /بند/);
  assert.throws(
    () =>
      create(
        state,
        orderBody({
          items: [
            { description: "x", quantity: "0", unit: "قطعة", price: "20" },
          ],
        }),
      ),
    /الكمية/,
  );
  assert.equal(state.orders.length, 0);
  assert.equal(state.nextOrder, 1);
  const order = create(state);
  assert.equal(order.id, 1);
  assert.equal(order.department, "paper");
  assert.equal(model.totals(order.items, order.discountMinor).total, 30050);
  model.assertState(state);
});

test("monetary calculations use integer minor units and round each fractional line deterministically", () => {
  assert.equal(model.decimal("0.10", 2, "السعر", 100), 10);
  assert.equal(model.lineTotal({ qtyMilli: 1500, priceMinor: 1 }), 2);
  assert.equal(model.lineTotal({ qtyMilli: 333, priceMinor: 100 }), 33);
  assert.equal(
    model.lineTotal({ qtyMilli: 100000000, priceMinor: 100000000 }),
    10000000000000,
  );
  assert.throws(() => model.decimal("1.0001", 3, "الكمية", 100), /بدقة/);
  assert.throws(() => model.decimal("-1", 2, "السعر", 100), /رقمًا/);
  assert.throws(() => model.decimal("1e3", 2, "السعر", 100), /رقمًا/);
  assert.throws(
    () => model.totals([{ qtyMilli: 1000, priceMinor: 10 }], 11),
    /الخصم/,
  );
});

test("an order produces one immutable invoice snapshot and is not double-counted as a second sale", () => {
  const state = model.newState(),
    order = create(state);
  const invoice = model.issueInvoice(
    state,
    { orderId: order.id, paid: "100", method: "تحويل بنكي" },
    now,
    "أحمد محمد",
  );
  assert.equal(invoice.orderId, order.id);
  assert.equal(model.paidTotal(invoice), 10000);
  assert.equal(model.balance(invoice), 20050);
  assert.equal(model.paymentStatus(invoice), "مدفوعة جزئيًا");
  assert.notEqual(invoice.items, order.items);
  assert.throws(
    () =>
      model.issueInvoice(
        state,
        { orderId: order.id, paid: "0", method: "نقدي" },
        now,
        "أحمد محمد",
      ),
    /بالفعل/,
  );
  assert.throws(
    () => model.editOrder(state, order.id, orderBody(), now),
    /تعديل/,
  );
  assert.equal(state.invoices.length, 1);
  assert.equal(state.nextInvoice, 2);
  model.assertState(state);
});

test("routing is one-way and repeat-safe; pending orders alone can be edited", () => {
  const state = model.newState(),
    order = create(state);
  model.editOrder(
    state,
    order.id,
    orderBody({ department: "banner", title: "لافتة" }),
    now,
  );
  model.sendOrder(state, order.id, "مطابقة الألوان قبل الطباعة", now);
  assert.equal(order.department, "banner");
  assert.equal(order.sentAt, now);
  assert.throws(() => model.sendOrder(state, order.id, "", now), /بالفعل/);
  assert.throws(
    () => model.editOrder(state, order.id, orderBody(), now),
    /تعديل/,
  );
  // Invoicing after routing is allowed, but does not reset the routing state.
  model.issueInvoice(
    state,
    { orderId: order.id, paid: "0", method: "نقدي" },
    now,
    "أحمد محمد",
  );
  assert.equal(state.orders[0].sentAt, now);
  model.assertState(state);
});

test("direct invoices are independent of orders; payments cannot exceed remaining balance", () => {
  const state = model.newState();
  assert.throws(
    () => model.issueInvoice(state, direct({ paid: "46" }), now, "أحمد محمد"),
    /يتجاوز/,
  );
  assert.equal(state.invoices.length, 0);
  const invoice = model.issueInvoice(state, direct(), now, "أحمد محمد");
  assert.equal(state.orders.length, 0);
  assert.equal(invoice.orderId, null);
  assert.equal(model.totals(invoice.items, invoice.discountMinor).total, 4500);
  assert.equal(model.balance(invoice), 2500);
  assert.throws(
    () =>
      model.addPayment(
        state,
        invoice.id,
        { amount: "25.01", method: "نقدي" },
        now,
      ),
    /يتجاوز/,
  );
  assert.equal(invoice.payments.length, 1);
  model.addPayment(state, invoice.id, { amount: "25", method: "نقدي" }, now);
  assert.equal(model.balance(invoice), 0);
  assert.equal(model.paymentStatus(invoice), "مدفوعة");
  assert.throws(
    () =>
      model.addPayment(state, invoice.id, { amount: "0", method: "نقدي" }, now),
    /النطاق/,
  );
  model.assertState(state);
});

test("stored reception state rejects malformed counters, duplicates and altered linked invoice totals", () => {
  const state = model.newState(),
    order = create(state);
  model.issueInvoice(
    state,
    { orderId: order.id, paid: "0", method: "نقدي" },
    now,
    "أحمد محمد",
  );
  const copy = () => JSON.parse(JSON.stringify(state));
  const badCounter = copy();
  badCounter.nextOrder = 1;
  assert.throws(() => model.assertState(badCounter), /صيغة/);
  const duplicate = copy();
  duplicate.orders.push(duplicate.orders[0]);
  assert.throws(() => model.assertState(duplicate), /صيغة/);
  const changed = copy();
  changed.invoices[0].items[0].priceMinor++;
  assert.throws(() => model.assertState(changed), /صيغة/);
  const unsafe = copy();
  unsafe.orders[0].items[0].qtyMilli = Number.NaN;
  assert.throws(() => model.assertState(unsafe), /صيغة/);
  model.assertState(copy());
});

test("order attachments preserve immutable references, validate metadata and limits, and remain linked through invoicing", () => {
  const file = {
    id: "file-1",
    name: "design.pdf",
    size: 1024,
    type: "application/pdf",
    createdAt: now,
  };
  const body = (attachments) =>
    orderBody({
      items: [
        {
          description: "تصميم",
          unit: "قطعة",
          quantity: "1",
          price: "20",
          attachments,
        },
      ],
    });
  const state = model.newState();
  const order = create(state, body([file]));
  assert.equal(order.items[0].attachments[0].id, "file-1");
  file.name = "changed.pdf";
  assert.equal(order.items[0].attachments[0].name, "design.pdf");
  const invoice = model.issueInvoice(
    state,
    { orderId: order.id, paid: "0", method: "نقدي", notes: "" },
    now,
    "أحمد محمد",
  );
  assert.equal(JSON.stringify(invoice.items), JSON.stringify(order.items));
  model.assertState(state);
  const valid = order.items[0].attachments[0];
  for (const invalid of [
    { ...valid, id: '"><script>' },
    { ...valid, type: "text/html" },
    { ...valid, name: "evil.svg", type: "image/svg+xml" },
    { ...valid, name: "wrong.png" },
    { ...valid, size: 0 },
    { ...valid, size: 20 * 1024 * 1024 + 1 },
    { ...valid, createdAt: "not a date" },
  ])
    assert.throws(() => create(model.newState(), body([invalid])));
  assert.throws(() => create(model.newState(), body([valid, valid])));
  assert.throws(() =>
    create(
      model.newState(),
      body(
        Array.from({ length: 6 }, (_, i) => ({ ...valid, id: `file-${i}` })),
      ),
    ),
  );
  const five = Array.from({ length: 5 }, (_, i) => ({
    ...valid,
    id: `file-${i}`,
    size: 20 * 1024 * 1024,
  }));
  create(model.newState(), body(five));
  const tooLarge = body(five);
  tooLarge.items.push({
    ...tooLarge.items[0],
    attachments: [{ ...valid, id: "file-6" }],
  });
  assert.throws(() => create(model.newState(), tooLarge), /100/);
  const corrupt = JSON.parse(JSON.stringify(state));
  corrupt.orders[0].items[0].attachments[0].size = -1;
  assert.throws(() => model.assertState(corrupt));
});
