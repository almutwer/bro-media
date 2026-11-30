import { authenticatedFetch } from "./auth-helper.js";
const authorizedFetch = authenticatedFetch();
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
let dir, server;
const base = "http://127.0.0.1:3098";
const read = () => authorizedFetch(base + "/api/data").then((r) => r.json());
async function call(url, body, method = "POST") {
  const r = await authorizedFetch(base + "/api/" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}
async function start() {
  server = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, DATA_DIR: dir, PORT: "3098", SEED_DEMO: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("startup timeout")), 10000);
    server.once("exit", (c) => {
      clearTimeout(timer);
      reject(new Error("server exited " + c));
    });
    server.stdout.on("data", (s) => {
      if (String(s).includes("Bro Media ready")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  await authorizedFetch.login(base);
}
async function stop() {
  if (server?.exitCode === null)
    await new Promise((r) => {
      server.once("exit", r);
      server.kill();
    });
}
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pro-media-commerce-"));
  // Simulate a version 1 workspace, before inventory columns or invoice tables.
  const db = new DatabaseSync(path.join(dir, "bromedia.sqlite"));
  db.exec(`CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT NOT NULL,company TEXT DEFAULT '',phone TEXT DEFAULT '',email TEXT DEFAULT '',color TEXT DEFAULT 'green');
    CREATE TABLE products(id INTEGER PRIMARY KEY,name TEXT NOT NULL,category TEXT NOT NULL,price REAL NOT NULL,unit TEXT NOT NULL DEFAULT 'قطعة',description TEXT DEFAULT '');
    CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    INSERT INTO settings VALUES('initialized','true'),('company','برو ميديا الأصلية'),('demo','false');
    INSERT INTO customers(name,company,phone) VALUES('عميل أصلي','شركة أصلية','0912345678');
    INSERT INTO products(name,category,price,unit) VALUES('صنف أصلي','طباعة',100,'متر');`);
  db.close();
  await start();
});
after(async () => {
  await stop();
  await rm(dir, { recursive: true, force: true });
});
test("sales, inventory and safe migration workflow", async (t) => {
  let second, service, invoice, payload;
  await t.test(
    "migrates old workspaces without deleting or inventing stock",
    async () => {
      const d = await read();
      assert.equal(d.products.length, 1);
      assert.equal(d.customers[0].name, "عميل أصلي");
      assert.equal(d.products[0].name, "صنف أصلي");
      assert.equal(d.products[0].stock, 0);
      assert.equal(d.products[0].stock_tracked, 0);
      assert.equal(d.invoices.length, 0);
      assert.equal(d.settings.company, "برو ميديا الأصلية");
    },
  );
  await t.test(
    "enables tracking, opening balances, new physical items and services",
    async () => {
      assert.equal(
        (
          await call("inventory/items", {
            product_id: 1,
            sku: "PM-001",
            cost: 40,
            reorder_level: 2,
            opening_stock: 10.5,
          })
        ).status,
        201,
      );
      const r = await call("inventory/items", {
        name: "صنف آخر",
        category: "طباعة",
        unit: "قطعة",
        price: 70,
        cost: 20,
        opening_stock: 5,
        reorder_level: 1,
        sku: "PM-002",
      });
      assert.equal(r.status, 201);
      second = r.body.id;
      const s = await call("products", {
        name: "خدمة تصميم",
        category: "تصميم",
        unit: "مشروع",
        price: 50,
      });
      assert.equal(s.status, 201);
      service = s.body.id;
      const d = await read();
      assert.equal(d.products[0].stock, 10.5);
      assert.equal(d.stock_movements.length, 2);
    },
  );
  await t.test(
    "rejects duplicate tracking, duplicate SKU and rolls back failed new item creation",
    async () => {
      const count = (await read()).products.length;
      assert.equal(
        (await call("inventory/items", { product_id: 1, opening_stock: 5 }))
          .status,
        400,
      );
      assert.equal(
        (
          await call("inventory/items", {
            name: "لن يحفظ",
            category: "خامات",
            unit: "قطعة",
            price: 1,
            cost: 1,
            sku: "PM-001",
            opening_stock: 2,
          })
        ).status,
        400,
      );
      assert.equal((await read()).products.length, count);
    },
  );
  await t.test(
    "records fractional incoming/outgoing quantities and rejects overspending/invalid inputs",
    async () => {
      const common = { product_id: 1, reason: "جرد", date: "2026-11-27" };
      assert.equal(
        (
          await call("inventory/movements", {
            ...common,
            type: "in",
            quantity: 2,
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await call("inventory/movements", {
            ...common,
            type: "out",
            quantity: 0.5,
          })
        ).status,
        201,
      );
      for (const invalid of [
        { quantity: 999, type: "out" },
        { quantity: -1, type: "in" },
        { quantity: 0, type: "in" },
        { quantity: 0.0001, type: "in" },
        { quantity: 1, type: "sale" },
        { quantity: 1, type: "in", reason: "" },
        { quantity: 1, type: "in", product_id: service },
        { quantity: 1, type: "in", date: "2026-02-30" },
      ])
        assert.equal(
          (await call("inventory/movements", { ...common, ...invalid })).status,
          400,
        );
      assert.equal((await read()).products[0].stock, 12);
    },
  );
  await t.test(
    "snapshots headers and customer data, computes decimal totals, and only deducts tracked goods",
    async () => {
      await call(
        "settings",
        {
          company: "برو ميديا",
          address: "الخرطوم، عنوان اختبار",
          phone: "0911111111",
          tagline: "للدعاية والإعلان",
          invoice_footer: "شكرًا لكم",
        },
        "PUT",
      );
      payload = {
        customer_id: 1,
        date: "2026-11-27",
        paid: 100,
        discount: 0.63,
        total: 1,
        request_id: "invoice-once",
        notes: "فاتورة اختبار",
        items: [
          { product_id: 1, quantity: 2.5, price: 100.25 },
          { product_id: service, quantity: 2, price: 50 },
        ],
      };
      const r = await call("invoices", payload);
      assert.equal(r.status, 201);
      invoice = r.body.id;
      const d = await read(),
        i = d.invoices[0];
      assert.equal(i.subtotal, 350.63);
      assert.equal(i.total, 350);
      assert.equal(i.paid, 100);
      assert.match(i.number, /^PM-2026-\d{6}$/);
      assert.equal(i.seller.address, "الخرطوم، عنوان اختبار");
      assert.equal(i.customer.phone, "0912345678");
      assert.equal(i.items[0].cost, 40);
      assert.equal(d.products[0].stock, 9.5);
      assert.equal(d.products.find((p) => p.id === service).stock, 0);
      assert.equal(
        d.stock_movements.filter((m) => m.invoice_id === invoice).length,
        1,
      );
    },
  );
  await t.test(
    "idempotency prevents double invoice submission and double stock deductions",
    async () => {
      const r = await call("invoices", payload);
      assert.equal(r.status, 201);
      assert.equal(r.body.id, invoice);
      const d = await read();
      assert.equal(d.invoices.length, 1);
      assert.equal(d.products[0].stock, 9.5);
    },
  );
  await t.test(
    "immutable invoice snapshots survive settings/product/customer changes",
    async () => {
      await call(
        "settings",
        { company: "اسم جديد", phone: "0999999999" },
        "PUT",
      );
      await call(
        "inventory/1",
        { sku: "PM-001", cost: 45, reorder_level: 3 },
        "PUT",
      );
      const db = new DatabaseSync(path.join(dir, "bromedia.sqlite"));
      db.prepare("UPDATE products SET name=?,price=? WHERE id=1").run(
        "اسم منتج جديد",
        999,
      );
      db.prepare("UPDATE customers SET name=? WHERE id=1").run("اسم عميل جديد");
      db.close();
      const i = (await read()).invoices[0];
      assert.equal(i.seller.company, "برو ميديا");
      assert.equal(i.customer.name, "عميل أصلي");
      assert.equal(i.items[0].name, "صنف أصلي");
      assert.equal(i.items[0].price, 100.25);
      assert.equal(i.items[0].cost, 40);
    },
  );
  await t.test(
    "rejects invalid invoices atomically without orphan items or stock changes",
    async () => {
      const before = await read(),
        valid = {
          customer_id: 1,
          date: "2026-11-27",
          paid: 0,
          discount: 0,
          items: [{ product_id: 1, quantity: 1, price: 10 }],
        };
      for (const invalid of [
        { items: [] },
        { customer_id: 999 },
        { date: "2026-02-30" },
        { paid: 11 },
        { discount: 11 },
        { items: [{ product_id: 1, quantity: 1, price: -1 }] },
        {
          items: [
            { product_id: 1, quantity: 1 },
            { product_id: 1, quantity: 1 },
          ],
        },
        {
          items: [
            { product_id: second, quantity: 1 },
            { product_id: 1, quantity: 999 },
          ],
        },
      ])
        assert.equal(
          (await call("invoices", { ...valid, ...invalid })).status,
          400,
        );
      const after = await read();
      assert.equal(after.invoices.length, before.invoices.length);
      assert.equal(after.stock_movements.length, before.stock_movements.length);
      assert.deepEqual(
        after.products.map((p) => p.stock),
        before.products.map((p) => p.stock),
      );
    },
  );
  await t.test("concurrent buyers cannot oversell the last unit", async () => {
    await call("inventory/movements", {
      product_id: second,
      type: "out",
      quantity: 4,
      date: "2026-11-27",
      reason: "تجهيز رصيد للاختبار",
    });
    const b = {
      customer_id: 1,
      date: "2026-11-27",
      items: [{ product_id: second, quantity: 1 }],
      paid: 0,
      discount: 0,
    };
    const rs = await Promise.all([
      call("invoices", { ...b, request_id: "race-a" }),
      call("invoices", { ...b, request_id: "race-b" }),
    ]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 400]);
    assert.equal((await read()).products.find((p) => p.id === second).stock, 0);
  });
  await t.test(
    "payment bounds and cancellation guard refunds, reverse stock exactly once",
    async () => {
      assert.equal(
        (await call(`invoices/${invoice}`, { paid: 351 }, "PATCH")).status,
        400,
      );
      assert.equal(
        (await call(`invoices/${invoice}/void`, { reason: "إلغاء" })).status,
        400,
      );
      assert.equal(
        (await call(`invoices/${invoice}`, { paid: 0 }, "PATCH")).status,
        200,
      );
      assert.equal(
        (await call(`invoices/${invoice}/void`, { reason: "" })).status,
        400,
      );
      assert.equal(
        (await call(`invoices/${invoice}/void`, { reason: "طلب العميل" }))
          .status,
        200,
      );
      assert.equal(
        (await call(`invoices/${invoice}/void`, { reason: "مرة ثانية" }))
          .status,
        400,
      );
      assert.equal(
        (await call(`invoices/${invoice}`, { paid: 1 }, "PATCH")).status,
        400,
      );
      const d = await read();
      assert.equal(d.products[0].stock, 12);
      assert.equal(d.invoices.find((i) => i.id === invoice).status, "void");
      assert.equal(
        d.stock_movements.filter(
          (m) => m.type === "reversal" && m.invoice_id === invoice,
        ).length,
        1,
      );
    },
  );
  await t.test(
    "backup and restarts preserve invoice snapshots and the movement ledger",
    async () => {
      const r = await authorizedFetch(base + "/api/backup");
      assert.equal(r.status, 200);
      const file = path.join(dir, "backup.sqlite");
      await writeFile(file, Buffer.from(await r.arrayBuffer()));
      const db = new DatabaseSync(file, { readOnly: true });
      assert.equal(
        db.prepare("PRAGMA integrity_check").get().integrity_check,
        "ok",
      );
      assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
      assert.equal(db.prepare("SELECT count(*) n FROM invoices").get().n, 2);
      db.close();
      const before = await read();
      await stop();
      await start();
      const d = await read();
      assert.deepEqual(d.invoices, before.invoices);
      assert.deepEqual(d.stock_movements, before.stock_movements);
      assert.equal(d.products[0].stock, 12);
    },
  );
});
