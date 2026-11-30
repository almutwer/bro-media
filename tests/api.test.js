import { authenticatedFetch } from "./auth-helper.js";
const authorizedFetch = authenticatedFetch();
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let child, directory;
const base = "http://127.0.0.1:3099";
async function start(seed = "false") {
  child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: "3099", DATA_DIR: directory, SEED_DEMO: seed },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Server startup timeout")),
      10000,
    );
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited ${code}`));
    });
    child.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Bro Media ready")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  await authorizedFetch.login(base);
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}
async function call(url, body, method = "POST") {
  const response = await authorizedFetch(base + "/api/" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
const data = () => authorizedFetch(base + "/api/data").then((r) => r.json());
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "bromedia-test-"));
  await start();
});
after(async () => {
  await stop();
  await rm(directory, { recursive: true, force: true });
});

test("complete local workflow, validation, backups and persistence", async (t) => {
  let customer, product, order;
  await t.test(
    "initializes a truly empty workspace without demo data",
    async () => {
      const d = await data();
      assert.equal(d.orders.length, 0);
      assert.equal(d.customers.length, 0);
      assert.equal(d.products.length, 0);
      assert.equal(d.settings.demo, "false");
    },
  );
  await t.test("creates a customer and a product", async () => {
    const c = await call("customers", {
      name: "عميل اختبار",
      company: "شركة اختبار",
      phone: "0912345678",
    });
    assert.equal(c.status, 201);
    customer = c.body.id;
    const p = await call("products", {
      name: "بنر اختبار",
      category: "طباعة",
      price: 1250.5,
      unit: "متر",
    });
    assert.equal(p.status, 201);
    product = p.body.id;
  });
  await t.test(
    "calculates order value on the server, ignoring a forged total",
    async () => {
      const r = await call("orders", {
        customer_id: customer,
        product_id: product,
        title: "طلب اختبار",
        quantity: 3,
        total: 1,
        paid: 1000,
        due_date: "2026-12-01",
      });
      assert.equal(r.status, 201);
      order = r.body.id;
      const o = (await data()).orders[0];
      assert.equal(o.total, 3751.5);
      assert.equal(o.status, "جديد");
      assert.equal(o.customer_name, "عميل اختبار");
    },
  );
  await t.test("rejects invalid inputs and impossible dates", async () => {
    assert.equal((await call("customers", { name: "  " })).status, 400);
    assert.equal(
      (
        await call("products", {
          name: "منتج",
          category: "طباعة",
          price: -1,
          unit: "متر",
        })
      ).status,
      400,
    );
    const valid = {
      customer_id: customer,
      product_id: product,
      title: "اختبار",
      quantity: 1,
      paid: 0,
      due_date: "2026-12-01",
    };
    for (const invalid of [
      { paid: 999999 },
      { quantity: 0 },
      { quantity: 1.5 },
      { customer_id: 999999 },
      { due_date: "2026-02-30" },
      { due_date: "bad" },
    ]) {
      assert.equal(
        (await call("orders", { ...valid, ...invalid })).status,
        400,
      );
    }
  });
  await t.test(
    "updates lifecycle and cumulative payments with bounds checks",
    async () => {
      assert.equal(
        (
          await call(
            "orders/" + order,
            { status: "قيد التنفيذ", paid: 2000 },
            "PATCH",
          )
        ).status,
        200,
      );
      assert.equal(
        (await call("orders/" + order, { paid: 9999 }, "PATCH")).status,
        400,
      );
      assert.equal(
        (await call("orders/" + order, { status: "unknown" }, "PATCH")).status,
        400,
      );
      assert.equal(
        (await call("orders/999999", { status: "مكتمل" }, "PATCH")).status,
        404,
      );
      assert.equal((await data()).orders[0].paid, 2000);
    },
  );
  await t.test("records expenses and company settings", async () => {
    assert.equal(
      (
        await call("expenses", {
          title: "خامات",
          amount: 300.5,
          date: "2026-11-27",
          category: "خامات",
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await call("expenses", {
          title: "خطأ",
          amount: 0,
          date: "2026-11-27",
          category: "خامات",
        })
      ).status,
      400,
    );
    assert.equal(
      (await call("settings", { company: "برو ميديا للاختبار" }, "PUT")).status,
      200,
    );
    const d = await data();
    assert.equal(d.expenses.length, 1);
    assert.equal(d.settings.company, "برو ميديا للاختبار");
  });
  await t.test(
    "serves a consistent and restorable SQLite snapshot",
    async () => {
      const r = await authorizedFetch(base + "/api/backup");
      assert.equal(r.status, 200);
      assert.match(r.headers.get("content-disposition"), /bromedia-backup/);
      const backup = path.join(directory, "test-backup.sqlite");
      await writeFile(backup, Buffer.from(await r.arrayBuffer()));
      const db = new DatabaseSync(backup, { readOnly: true });
      assert.equal(
        db.prepare("PRAGMA integrity_check").get().integrity_check,
        "ok",
      );
      assert.equal(
        db.prepare("SELECT count(*) AS count FROM orders").get().count,
        1,
      );
      db.close();
    },
  );
  await t.test("provides LAN discovery and JSON API errors", async () => {
    const n = await authorizedFetch(base + "/api/network").then((r) =>
      r.json(),
    );
    assert.equal(n.port, 3099);
    assert.ok(Array.isArray(n.addresses));
    const r = await authorizedFetch(base + "/api/missing");
    assert.equal(r.status, 404);
    assert.ok((await r.json()).error);
  });
  await t.test(
    "retains all records after restart and never re-seeds an initialized database",
    async () => {
      await stop();
      await start("true");
      const d = await data();
      assert.equal(d.orders.length, 1);
      assert.equal(d.customers.length, 1);
      assert.equal(d.expenses.length, 1);
      assert.equal(d.orders[0].paid, 2000);
    },
  );
  await t.test(
    "new workspace has coherent demo records when explicitly enabled",
    async () => {
      await stop();
      const original = directory;
      directory = await mkdtemp(path.join(tmpdir(), "bromedia-demo-test-"));
      try {
        await start("true");
        const d = await data();
        assert.equal(d.orders.length, 35);
        assert.equal(d.products.length, 6);
        assert.equal(d.customers.length, 6);
        assert.equal(d.settings.demo, "true");
        assert.ok(
          d.orders.every((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.due_date)),
        );
      } finally {
        await stop();
        await rm(directory, { recursive: true, force: true });
        directory = original;
      }
    },
  );
});
