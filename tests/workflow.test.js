import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { startServer } from "../server.js";

test("authenticated reception → production → consumption → invoice → delivery, with atomic stock and role boundaries", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "promedia-workflow-"));
  let server;
  try {
    server = await startServer({
      port: 0,
      host: "127.0.0.1",
      dataDir: dir,
      seedDemo: false,
      dev: false,
    });
    const base = server.url;
    const call = async (cookie, url, body, method = "POST", headers = {}) => {
      const r = await fetch(base + "/api/" + url, {
        method: body === undefined ? "GET" : method,
        headers: {
          "Content-Type": "application/json",
          connection: "close",
          ...headers,
          ...(cookie ? { cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: r.status,
        body: await r.json(),
        cookie: r.headers.get("set-cookie")?.split(";")[0],
      };
    };
    const pass = "Workflow-Private-Test-2026";
    const admin = await call("", "auth/setup", {
      username: "owner",
      name: "المدير",
      password: pass,
    });
    assert.equal(admin.status, 201);
    const login = async (username) => {
      const r = await call("", "auth/login", { username, password: pass });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return r.cookie;
    };
    const a = await login("owner");
    let reception,
      banner,
      paper,
      paper2,
      customer,
      service,
      roll,
      roll2,
      sheets,
      book,
      bannerOrder,
      invoice;
    const ok = async (c, u, b, m = "POST", status = 201) => {
      const r = await call(c, u, b, m);
      assert.equal(r.status, status, JSON.stringify(r.body));
      return r.body;
    };
    const state = async (c) => await ok(c, "workflow", undefined, "GET", 200);
    const find = async (c, id) =>
      (await state(c)).orders.find((o) => o.id === id);
    const act = async (c, id, action, extra = {}) => {
      const o = await find(a, id);
      return call(c, `workflow/orders/${id}/action`, {
        action,
        version: o.version,
        ...extra,
      });
    };
    await t.test(
      "no anonymous access, no duplicate bootstrap, CSRF rejected, password not stored in plaintext",
      async () => {
        for (const u of [
          "data",
          "workflow",
          "backup",
          "users",
          "audit",
          "network",
        ])
          assert.equal((await call("", u)).status, 401, u);
        assert.equal(
          (
            await call("", "auth/setup", {
              username: "attacker",
              password: pass,
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await call(a, "customers", { name: "مرفوض" }, "POST", {
              origin: "https://attacker.example",
            })
          ).status,
          403,
        );
        const db = new DatabaseSync(path.join(dir, "bromedia.sqlite"));
        const row = db.prepare("SELECT * FROM users").get();
        assert.notEqual(row.password_hash, pass);
        assert.equal(row.password_hash.length, 161);
        const session = db.prepare("SELECT * FROM sessions").get();
        assert.equal(session.token_hash.length, 64);
        assert.ok(!session.token_hash.includes(a.split("=")[1]));
        db.close();
      },
    );
    await t.test(
      "separate roles cannot access finances or administer users; unknown roles rejected",
      async () => {
        for (const [username, role] of [
          ["front", "reception"],
          ["wide", "banner"],
          ["laser", "paper"],
          ["laser2", "paper"],
        ])
          await ok(a, "users", {
            username,
            role,
            password: pass,
            name: username,
          });
        reception = await login("front");
        banner = await login("wide");
        paper = await login("laser");
        paper2 = await login("laser2");
        for (const u of ["data", "users", "audit", "backup", "network"])
          assert.equal((await call(banner, u)).status, 403, u);
        assert.equal((await call(reception, "users")).status, 403);
        assert.equal(
          (await call(reception, "products", { name: "لا يسمح" })).status,
          403,
        );
        assert.equal(
          (
            await call(a, "users", {
              username: "bad-role",
              role: "root",
              password: pass,
              name: "x",
            })
          ).status,
          400,
        );
        const self = (await call(a, "auth/session")).body.user;
        assert.equal(
          (await call(a, `users/${self.id}`, { active: 0 }, "PATCH")).status,
          400,
        );
      },
    );
    await t.test(
      "create raw stock separately from sale goods and calculate 67-page books per copy",
      async () => {
        customer = (
          await ok(reception, "customers", {
            name: "عميل كتاب سري",
            phone: "0911111111",
          })
        ).id;
        service = (
          await ok(a, "products", {
            name: "خدمة طباعة",
            category: "طباعة",
            price: 100,
            unit: "نسخة",
          })
        ).id;
        sheets = (
          await ok(a, "workflow/materials", {
            code: "P80-A4",
            name: "أبيض 80 جرام",
            kind: "paper",
            width_mm: 210,
            height_mm: 297,
            grammage: 80,
            quantity_mode: "packs",
            packs: 7,
            pack_size: 50,
            quantity: 999,
          })
        ).id;
        roll = (
          await ok(a, "workflow/materials", {
            code: "R001",
            name: "بانر",
            kind: "roll",
            width_mm: 1500,
            quantity: 6,
          })
        ).id;
        roll2 = (
          await ok(a, "workflow/materials", {
            code: "R002",
            name: "بانر عريض",
            kind: "roll",
            width_mm: 2000,
            quantity: 2,
          })
        ).id;
        assert.equal(
          (
            await call(a, "workflow/materials", {
              code: "FRACTION",
              name: "ورق",
              kind: "paper",
              width_mm: 210,
              height_mm: 297,
              grammage: 80,
              quantity: 1.5,
            })
          ).status,
          400,
        );
        let lastOrderPayload;
        const make = async (kind, specs) =>
          ok(
            reception,
            "workflow/orders",
            (lastOrderPayload = {
              request_id: "create-" + kind,
              kind,
              specs,
              customer_id: customer,
              product_id: service,
              title: kind === "paper" ? "كتاب 67 صفحة" : "لافتة اختبار",
              quantity: 10,
              unit_price: 100,
              paid: 100,
              due_date: "2026-12-10",
            }),
          );
        book = (
          await make("paper", {
            pages: 67,
            copies: 10,
            sides: 2,
            pages_per_side: 1,
            paper_description: "A4 80g",
            file_ref: "shared/book.pdf",
            finishing: true,
          })
        ).id;
        assert.equal(
          (await ok(reception, "workflow/orders", lastOrderPayload)).id,
          book,
          "order retry does not duplicate the request",
        );
        assert.equal(
          (
            await call(reception, "workflow/orders", {
              ...lastOrderPayload,
              title: "طلب مختلف بنفس الرمز",
            })
          ).status,
          409,
        );
        bannerOrder = (
          await make("banner", {
            width_mm: 1000,
            height_mm: 3000,
            copies: 1,
            file_ref: "shared/banner.pdf",
          })
        ).id;
        assert.equal((await find(a, book)).specs.expected_sheets, 340);
        assert.equal((await find(a, book)).total, 1000);
        assert.equal(
          (await state(banner)).orders.length,
          0,
          "drafts not exposed to production",
        );
        assert.equal(
          (
            await call(a, "workflow/orders", {
              kind: "paper",
              customer_id: customer,
              product_id: service,
              title: "bad",
              due_date: "2026-12-10",
              specs: {
                copies: 1,
                pages: 67,
                sides: 2,
                pages_per_side: 1,
                layout: "booklet",
                file_ref: "f",
                paper_description: "p",
              },
            })
          ).status,
          400,
        );
      },
    );
    await t.test(
      "stock receipts retry safely and pack conversions are calculated on the server",
      async () => {
        const body = {
          type: "in",
          quantity_mode: "packs",
          packs: 1,
          pack_size: 2,
          quantity: 999,
          reason: "وارد اختبار",
          request_id: "receive-paper",
        };
        await ok(a, `workflow/materials/${sheets}/movements`, body);
        await ok(a, `workflow/materials/${sheets}/movements`, body);
        assert.equal(
          (await state(a)).materials.find((m) => m.id === sheets).stock_milli,
          352000,
        );
        assert.equal(
          (
            await call(a, `workflow/materials/${sheets}/movements`, {
              ...body,
              pack_size: 3,
            })
          ).status,
          409,
        );
        await ok(a, `workflow/materials/${sheets}/movements`, {
          type: "out",
          quantity: 2,
          reason: "تسوية الاختبار",
          request_id: "return-test-balance",
        });
        assert.equal(
          (await state(a)).materials.find((m) => m.id === sheets).stock_milli,
          350000,
        );
      },
    );
    await t.test(
      "handoff, queues, transition and optimistic locking enforced server-side",
      async () => {
        assert.equal((await act(reception, book, "finish")).status, 403);
        assert.equal((await act(reception, book, "deliver")).status, 400);
        assert.equal((await act(reception, book, "send")).status, 200);
        assert.equal((await act(reception, bannerOrder, "send")).status, 200);
        assert.equal((await act(banner, book, "start")).status, 403);
        const o = await find(a, book);
        const outcomes = await Promise.all([
          call(paper, `workflow/orders/${book}/action`, {
            action: "start",
            version: o.version,
          }),
          call(paper2, `workflow/orders/${book}/action`, {
            action: "start",
            version: o.version,
          }),
        ]);
        assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 409]);
        const owner = (await find(a, book)).assigned_to;
        const session = (await call(paper, "auth/session")).body.user;
        if (owner !== session.id) [paper, paper2] = [paper2, paper];
        assert.equal(
          (await act(paper2, book, "block", { note: "test" })).status,
          409,
        );
        assert.equal(
          (await act(paper, book, "finish")).status,
          400,
          "must consume before finishing",
        );
        assert.equal(
          (
            await call(
              reception,
              `orders/${book}`,
              { status: "مكتمل" },
              "PATCH",
            )
          ).status,
          403,
          "legacy endpoint cannot bypass workflow",
        );
      },
    );
    await t.test(
      "consumption validates type, whole sheets, waste, insufficient stock and idempotent retries",
      async () => {
        const consume = (body) =>
          call(paper, `workflow/orders/${book}/consumption`, body);
        const before = await state(a);
        assert.equal(
          (
            await consume({
              material_id: sheets,
              quantity: 351,
              request_id: "overspend",
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await consume({
              material_id: sheets,
              quantity: 1.5,
              request_id: "fraction",
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await consume({
              material_id: roll,
              quantity: 1,
              request_id: "wrong-kind",
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await consume({
              material_id: sheets,
              quantity: 1,
              waste: 2,
              reason: "w",
              request_id: "bad-waste",
            })
          ).status,
          400,
        );
        assert.equal(
          (await state(a)).movements.length,
          before.movements.length,
        );
        const payload = {
          material_id: sheets,
          quantity: 343,
          waste: 3,
          reason: "تجربة وتجهيز",
          request_id: "book-consumption-1",
        };
        const [x, y] = await Promise.all([consume(payload), consume(payload)]);
        assert.equal(x.status, 201);
        assert.equal(x.body.id, y.body.id);
        assert.equal(
          (await consume({ ...payload, quantity: 342 })).status,
          409,
        );
        const after = await state(a);
        assert.equal(
          after.materials.find((m) => m.id === sheets).stock_milli,
          7000,
        );
        assert.equal(
          after.movements.filter((m) => m.order_id === book).length,
          1,
        );
        assert.equal(
          (await act(paper, book, "block", { note: "انقطاع كهرباء" })).status,
          200,
        );
        assert.equal((await act(paper, book, "resume")).status, 200);
        assert.equal((await act(paper, book, "finish")).status, 200);
        assert.equal((await find(a, book)).status, "بانتظار التشطيب");
        assert.equal((await act(reception, book, "deliver")).status, 400);
        assert.equal((await act(paper, book, "ready")).status, 200);
      },
    );
    await t.test(
      "one linked invoice, synchronized payments, no stock deduction or financial duplication",
      async () => {
        const stock = (await state(a)).materials;
        invoice = (
          await ok(reception, "invoices", {
            order_id: book,
            paid: 999999,
            discount: 999999,
          })
        ).id;
        assert.equal(
          (await ok(reception, "invoices", { order_id: book })).id,
          invoice,
        );
        const d = (await call(a, "data")).body;
        const i = d.invoices.find((i) => i.id === invoice);
        assert.equal(i.total, 1000);
        assert.equal(i.paid, 100);
        assert.equal(i.items[0].name, "كتاب 67 صفحة");
        assert.deepEqual((await state(a)).materials, stock);
        await ok(
          reception,
          `invoices/${invoice}`,
          { paid: 600, order_version: (await find(a, book)).version },
          "PATCH",
          200,
        );
        assert.equal((await find(a, book)).paid, 600);
        const o = await find(a, book);
        await ok(
          reception,
          `workflow/orders/${book}/payment`,
          { paid: 800, version: o.version },
          "PATCH",
          200,
        );
        assert.equal(
          (await call(a, "data")).body.invoices.find((i) => i.id === invoice)
            .paid,
          800,
        );
        const operator = await state(paper);
        assert.equal(operator.orders[0].total, undefined);
        assert.equal(operator.orders[0].paid, undefined);
        assert.equal(operator.orders[0].customer_name, undefined);
        assert.ok(operator.events.every((e) => e.action !== "تحديث المدفوع"));
        assert.equal((await act(reception, book, "deliver")).status, 400);
        assert.equal(
          (
            await act(reception, book, "deliver", {
              note: "موافقة المدير على التسليم الآجل",
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await call(reception, `invoices/${invoice}/void`, {
              reason: "اختبار",
            })
          ).status,
          400,
        );
      },
    );
    await t.test(
      "banner consumption uses used metres; cancelling never puts printed material back",
      async () => {
        assert.equal((await act(banner, bannerOrder, "start")).status, 200);
        const payload = {
          material_id: roll,
          quantity: 3.2,
          waste: 0.2,
          reason: "تجهيز",
          request_id: "banner-use",
        };
        await ok(banner, `workflow/orders/${bannerOrder}/consumption`, payload);
        assert.equal(
          (await state(a)).materials.find((m) => m.id === roll).stock_milli,
          2800,
        );
        assert.equal(
          (await act(reception, bannerOrder, "cancel", { note: "طلب العميل" }))
            .status,
          400,
          "refund required",
        );
        const o = await find(a, bannerOrder);
        await ok(
          reception,
          `workflow/orders/${o.id}/payment`,
          { paid: 0, version: o.version },
          "PATCH",
          200,
        );
        const id = (await ok(reception, "invoices", { order_id: o.id })).id;
        assert.equal(
          (
            await act(reception, o.id, "cancel", {
              note: "طلب العميل بعد الطباعة",
            })
          ).status,
          200,
        );
        assert.equal(
          (await state(a)).materials.find((m) => m.id === roll).stock_milli,
          2800,
        );
        assert.equal(
          (await call(a, "data")).body.invoices.find((i) => i.id === id).status,
          "void",
        );
        assert.equal(
          (
            await call(banner, `workflow/orders/${o.id}/consumption`, {
              ...payload,
              request_id: "after-cancel",
            })
          ).status,
          400,
        );
      },
    );
    await t.test(
      "concurrent orders cannot overspend the same roll",
      async () => {
        const ids = [];
        for (let n = 0; n < 2; n++) {
          const b = await ok(a, "workflow/orders", {
            kind: "banner",
            customer_id: customer,
            product_id: service,
            title: "تنافس على رول",
            quantity: 1,
            unit_price: 100,
            paid: 0,
            due_date: "2026-12-10",
            specs: {
              copies: 1,
              width_mm: 1000,
              height_mm: 1000,
              file_ref: "file",
            },
          });
          ids.push(b.id);
          await act(a, b.id, "send");
          await act(banner, b.id, "start");
        }
        const results = await Promise.all(
          ids.map((id, n) =>
            call(banner, `workflow/orders/${id}/consumption`, {
              material_id: roll2,
              quantity: 1.5,
              request_id: "race-" + n,
            }),
          ),
        );
        assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
        assert.equal(
          (await state(a)).materials.find((m) => m.id === roll2).stock_milli,
          500,
        );
      },
    );
    await t.test(
      "disabling a user revokes existing sessions and audit survives restart",
      async () => {
        const users = (await call(a, "users")).body;
        const u = users.find((u) => u.username === "wide");
        await ok(a, `users/${u.id}`, { active: 0 }, "PATCH", 200);
        assert.equal((await call(banner, "workflow")).status, 401);
        const audit = (await call(a, "audit")).body;
        assert.ok(audit.some((e) => e.action === "consume"));
        assert.ok(audit.some((e) => e.action === "payment"));
        await server.close();
        server = await startServer({
          port: server.port,
          host: "127.0.0.1",
          dataDir: dir,
          seedDemo: true,
          dev: false,
        });
        assert.equal((await call(a, "data")).body.orders.length, 4);
        assert.equal(
          (await state(a)).materials.find((m) => m.id === roll).stock_milli,
          2800,
        );
      },
    );
    await t.test(
      "password changes revoke sessions; expiry and login throttling are enforced",
      async () => {
        const created = await ok(a, "users", {
          username: "password-test",
          name: "اختبار كلمة المرور",
          role: "reception",
          password: pass,
        });
        const cookie = await login("password-test");
        assert.equal(
          (
            await call(cookie, "auth/password", {
              current_password: "incorrect",
              password: "New-Private-Password-2026",
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await call(cookie, "auth/password", {
              current_password: pass,
              password: "New-Private-Password-2026",
            })
          ).status,
          200,
        );
        assert.equal((await call(cookie, "data")).status, 401);
        assert.equal(
          (
            await call("", "auth/login", {
              username: "password-test",
              password: pass,
            })
          ).status,
          401,
        );
        const renewed = await call("", "auth/login", {
          username: "password-test",
          password: "New-Private-Password-2026",
        });
        assert.equal(renewed.status, 200);
        const db = new DatabaseSync(path.join(dir, "bromedia.sqlite"));
        db.prepare("UPDATE sessions SET expires=0 WHERE user_id=?").run(
          created.id,
        );
        db.close();
        assert.equal((await call(renewed.cookie, "data")).status, 401);
        await assert.rejects(readFile(path.join(dir, "setup-token.txt")), {
          code: "ENOENT",
        });
        for (let n = 0; n < 25; n++)
          assert.equal(
            (
              await call("", "auth/login", {
                username: "unknown-user",
                password: pass,
              })
            ).status,
            401,
          );
        assert.equal(
          (
            await call("", "auth/login", {
              username: "unknown-user",
              password: pass,
            })
          ).status,
          429,
        );
      },
    );
  } finally {
    await server?.close();
    await rm(dir, { recursive: true, force: true });
  }
});
