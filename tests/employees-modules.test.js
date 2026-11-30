import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { startServer } from "../server.js";
import { businessDate } from "../employees.js";
import { modulesForRole } from "../modules.js";

test("role-scoped modules, employee files, attendance and leave preserve access boundaries and persist without payroll", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "pm-hr-"));
  let server;
  try {
    const start = async () =>
      (server = await startServer({
        dataDir: root,
        host: "127.0.0.1",
        port: 0,
        seedDemo: false,
      }));
    await start();
    const call = async (
      cookie,
      url,
      body,
      method = body === undefined ? "GET" : "POST",
    ) => {
      const response = await fetch(server.url + "/api/" + url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: response.status,
        body: await response.json(),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
    const ok = async (
      c,
      url,
      body,
      method,
      expected = body === undefined ? 200 : 201,
    ) => {
      const r = await call(c, url, body, method);
      assert.equal(r.status, expected, JSON.stringify(r.body));
      return r.body;
    };
    const password = "Private-HR-Password-2026";
    await ok("", "auth/setup", {
      username: "hr-admin",
      name: "مدير الموظفين",
      password,
    });
    let admin = (
      await call("", "auth/login", { username: "hr-admin", password })
    ).cookie;
    const accounts = {};
    for (const role of ["paper", "banner", "reception"]) {
      const result = await ok(admin, "users", {
        username: "hr-" + role,
        name: role,
        role,
        password,
      });
      accounts[role] = {
        id: result.id,
        cookie: (
          await call("", "auth/login", { username: "hr-" + role, password })
        ).cookie,
      };
    }
    let p, b, attendanceId, leaveId;
    const today = businessDate(),
      past = businessDate(new Date(Date.now() - 7 * 86400000)),
      future = businessDate(new Date(Date.now() + 10 * 86400000));
    await t.test(
      "module registry matches session/API roles; no production crossover or access to private modules",
      async () => {
        for (const role of ["paper", "banner", "reception"]) {
          const cookie = accounts[role].cookie;
          assert.deepEqual(
            (await ok(cookie, "modules")).map((m) => m.id),
            modulesForRole(role).map((m) => m.id),
          );
          assert.deepEqual(
            (await ok(cookie, "auth/session")).user.modules,
            await ok(cookie, "modules"),
          );
          assert.ok(
            !modulesForRole(role).some((m) =>
              ["users", "employees", "settings"].includes(m.id),
            ),
          );
        }
        assert.ok(modulesForRole("paper").some((m) => m.id === "paper"));
        assert.ok(!modulesForRole("paper").some((m) => m.id === "banner"));
        assert.ok(modulesForRole("banner").some((m) => m.id === "banner"));
        assert.ok(!modulesForRole("banner").some((m) => m.id === "paper"));
        assert.equal((await call("", "modules")).status, 401);
        assert.equal((await call("", "hr")).status, 401);
        for (const url of ["data", "users", "audit", "backup"])
          assert.equal((await call(accounts.paper.cookie, url)).status, 403);
        assert.equal(
          (
            await call(accounts.paper.cookie, "hr/employees", {
              code: "X",
              name: "ممنوع",
            })
          ).status,
          403,
        );
        assert.equal(
          (await call(accounts.paper.cookie, "hr/clock", { action: "in" }))
            .status,
          409,
        );
        assert.deepEqual((await ok(accounts.paper.cookie, "hr")).employees, []);
      },
    );
    await t.test(
      "employee records are explicit, unique, linked to accounts and not automatically invented",
      async () => {
        const employee = (code, name, user_id) => ({
          code,
          name,
          user_id,
          job_title: "مشغل",
          department: "الإنتاج",
          phone: "0911111111",
          hire_date: past,
        });
        p = (
          await ok(
            admin,
            "hr/employees",
            employee("EMP-P", "عامل الورق", accounts.paper.id),
          )
        ).id;
        b = (
          await ok(
            admin,
            "hr/employees",
            employee("EMP-B", "عامل اللافتات", accounts.banner.id),
          )
        ).id;
        assert.equal(
          (
            await call(
              admin,
              "hr/employees",
              employee("EMP-P", "مكرر", accounts.reception.id),
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await call(
              admin,
              "hr/employees",
              employee("OTHER", "حساب مكرر", accounts.paper.id),
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await call(
              admin,
              "hr/employees",
              employee("NEW", "حساب غائب", 999999),
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await call(admin, "hr/employees", {
              ...employee("BAD", "تاريخ خاطئ", null),
              hire_date: "2026-02-30",
            })
          ).status,
          400,
        );
        const own = await ok(accounts.paper.cookie, "hr?employee_id=" + b);
        assert.deepEqual(
          own.employees.map((e) => e.id),
          [p],
        );
        assert.equal(own.employees[0].name, "عامل الورق");
        assert.equal(
          (
            await call(
              accounts.paper.cookie,
              `hr/employees/${p}`,
              { name: "تعديل ممنوع" },
              "PATCH",
            )
          ).status,
          403,
        );
        assert.equal((await ok(admin, "hr")).employees.length, 2);
      },
    );
    await t.test(
      "self attendance uses server time, rejects impersonation and concurrent duplicate shifts, and closes only once",
      async () => {
        const c = accounts.paper.cookie;
        assert.equal(
          (await call(c, "hr/clock", { action: "in", employee_id: b })).status,
          403,
        );
        const attempts = await Promise.all([
          call(c, "hr/clock", { action: "in", checked_in: "2000-01-01" }),
          call(c, "hr/clock", { action: "in" }),
        ]);
        assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
        const state = await ok(c, "hr");
        assert.equal(state.open.length, 1);
        assert.equal(state.open[0].employee_id, p);
        assert.equal(state.open[0].work_date, today);
        assert.ok(Date.now() - Date.parse(state.open[0].checked_in) < 60000);
        attendanceId = state.open[0].id;
        assert.equal(
          (await call(admin, `hr/employees/${p}`, { active: 0 }, "PATCH"))
            .status,
          409,
        );
        assert.equal(
          (await ok(accounts.banner.cookie, "hr")).attendance.length,
          0,
        );
        await ok(c, "hr/clock", { action: "out" }, "POST", 200);
        assert.equal(
          (await call(c, "hr/clock", { action: "out" })).status,
          409,
        );
        assert.equal((await ok(c, "hr")).open.length, 0);
        assert.equal((await call(c, "hr/clock", { action: "in" })).status, 409);
      },
    );
    await t.test(
      "manual attendance corrections require an admin, a reason, valid times, and no overlapping shifts",
      async () => {
        const body = {
          employee_id: b,
          work_date: past,
          checked_in: past + "T08:00:00+02:00",
          checked_out: past + "T16:00:00+02:00",
          reason: "إثبات الحضور من السجل الورقي",
        };
        assert.equal(
          (await call(accounts.banner.cookie, "hr/attendance", body)).status,
          403,
        );
        assert.equal(
          (await call(admin, "hr/attendance", { ...body, reason: "" })).status,
          400,
        );
        assert.equal(
          (
            await call(admin, "hr/attendance", {
              ...body,
              checked_out: past + "T07:00:00+02:00",
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await call(admin, "hr/attendance", {
              ...body,
              work_date: future,
              checked_in: future + "T08:00:00+02:00",
              checked_out: null,
            })
          ).status,
          400,
        );
        const id = (await ok(admin, "hr/attendance", body)).id;
        assert.equal((await call(admin, "hr/attendance", body)).status, 409);
        await ok(
          admin,
          `hr/attendance/${id}`,
          {
            ...body,
            checked_out: past + "T15:00:00+02:00",
            reason: "تصحيح الانصراف حسب السجل",
          },
          "PATCH",
          200,
        );
        const rows = (
          await ok(
            accounts.banner.cookie,
            `hr?start=${past}&end=${today}&employee_id=${p}`,
          )
        ).attendance;
        assert.equal(rows.length, 1);
        assert.equal(rows[0].employee_id, b);
        assert.equal(rows[0].checked_out, past + "T13:00:00.000Z");
      },
    );
    await t.test(
      "leave ownership, approval, rejection, attendance conflicts and overlapping requests are enforced",
      async () => {
        const body = {
          start_date: future,
          end_date: future,
          reason: "موعد شخصي",
        };
        assert.equal(
          (
            await call(accounts.paper.cookie, "hr/leaves", {
              ...body,
              employee_id: b,
            })
          ).status,
          403,
        );
        leaveId = (await ok(accounts.paper.cookie, "hr/leaves", body)).id;
        assert.equal(
          (
            await call(
              accounts.paper.cookie,
              `hr/leaves/${leaveId}`,
              { status: "approved" },
              "PATCH",
            )
          ).status,
          403,
        );
        assert.equal(
          (await call(accounts.paper.cookie, "hr/leaves", body)).status,
          409,
        );
        await ok(
          admin,
          `hr/leaves/${leaveId}`,
          { status: "approved" },
          "PATCH",
          200,
        );
        assert.equal(
          (
            await call(
              admin,
              `hr/leaves/${leaveId}`,
              { status: "rejected", review_note: "تغيير" },
              "PATCH",
            )
          ).status,
          409,
        );
        assert.equal(
          (await ok(accounts.banner.cookie, `hr?start=${today}&end=${future}`))
            .leaves.length,
          0,
        );
        const conflict = (
          await ok(accounts.paper.cookie, "hr/leaves", {
            start_date: today,
            end_date: today,
            reason: "طلب متعارض مع حضور",
          })
        ).id;
        assert.equal(
          (
            await call(
              admin,
              `hr/leaves/${conflict}`,
              { status: "approved" },
              "PATCH",
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await call(
              admin,
              `hr/leaves/${conflict}`,
              { status: "rejected" },
              "PATCH",
            )
          ).status,
          400,
        );
        await ok(
          admin,
          `hr/leaves/${conflict}`,
          { status: "rejected", review_note: "يوجد حضور مسجل" },
          "PATCH",
          200,
        );
        const leave = (
          await ok(accounts.banner.cookie, "hr/leaves", {
            start_date: today,
            end_date: today,
            reason: "إجازة اليوم",
          })
        ).id;
        await ok(
          admin,
          `hr/leaves/${leave}`,
          { status: "approved" },
          "PATCH",
          200,
        );
        assert.equal(
          (await call(accounts.banner.cookie, "hr/clock", { action: "in" }))
            .status,
          409,
        );
        assert.equal(
          (
            await call(admin, "hr/attendance", {
              employee_id: b,
              work_date: today,
              checked_in: today + "T00:00:00+02:00",
              checked_out: null,
              reason: "تعارض إجازة",
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "operators receive only their own material kind; sales and production data are unchanged",
      async () => {
        for (const [kind, code] of [
          ["paper", "OWN-P"],
          ["roll", "OWN-R"],
        ])
          await ok(admin, "workflow/materials", {
            code,
            name: code,
            kind,
            width_mm: kind === "paper" ? 210 : 1500,
            height_mm: 297,
            grammage: 80,
            quantity: 10,
            quantity_mode: "units",
          });
        assert.deepEqual(
          (await ok(accounts.paper.cookie, "workflow")).materials.map(
            (m) => m.kind,
          ),
          ["paper"],
        );
        assert.deepEqual(
          (await ok(accounts.banner.cookie, "workflow")).materials.map(
            (m) => m.kind,
          ),
          ["roll"],
        );
        assert.equal((await ok(admin, "data")).customers.length, 0);
        assert.equal((await ok(admin, "data")).expenses.length, 0);
      },
    );
    await t.test(
      "archive preserves history, malformed ranges fail, and audit captures corrections",
      async () => {
        await ok(admin, `hr/employees/${p}`, { active: 0 }, "PATCH", 200);
        assert.equal(
          (
            await call(accounts.paper.cookie, "hr/leaves", {
              start_date: future,
              end_date: future,
              reason: "ملف مؤرشف",
            })
          ).status,
          403,
        );
        assert.equal(
          (await ok(accounts.paper.cookie, "hr")).attendance[0].id,
          attendanceId,
        );
        const audit = await ok(admin, "audit");
        assert.ok(
          audit.some(
            (a) =>
              a.entity === "attendance" &&
              a.action === "correct" &&
              JSON.parse(a.details).before,
          ),
        );
        assert.ok(
          audit.some(
            (a) => a.entity === "employee_leaves" && a.action === "approved",
          ),
        );
        assert.equal((await call(admin, "hr?start=2026-02-30")).status, 400);
        assert.equal(
          (await call(admin, "hr?start=2020-01-01&end=2026-01-01")).status,
          400,
        );
      },
    );
    await t.test(
      "employee and audit writes roll back together if auditing fails",
      async () => {
        const db = new DatabaseSync(path.join(root, "bromedia.sqlite"));
        try {
          db.exec(
            "CREATE TRIGGER fail_employee_audit BEFORE INSERT ON audit_log WHEN NEW.entity='employees' BEGIN SELECT RAISE(ABORT,'test audit failure'); END;",
          );
          const response = await call(admin, "hr/employees", {
            code: "ROLLBACK",
            name: "لا يحفظ دون تدقيق",
            hire_date: past,
          });
          assert.notEqual(response.status, 201);
          assert.equal(
            db
              .prepare("SELECT count(*) n FROM employees WHERE code='ROLLBACK'")
              .get().n,
            0,
          );
        } finally {
          db.exec("DROP TRIGGER IF EXISTS fail_employee_audit");
          db.close();
        }
      },
    );
    await t.test(
      "restart and SQLite backup retain employees, attendance and leave without changing account roles or creating payroll",
      async () => {
        const snapshot = await fetch(server.url + "/api/backup", {
          headers: { cookie: admin },
        });
        assert.equal(snapshot.status, 200);
        const filename = path.join(root, "snapshot.sqlite");
        const { writeFile } = await import("node:fs/promises");
        await writeFile(filename, Buffer.from(await snapshot.arrayBuffer()));
        const db = new DatabaseSync(filename, { readOnly: true });
        assert.equal(db.prepare("SELECT count(*) n FROM employees").get().n, 2);
        assert.equal(
          db.prepare("SELECT count(*) n FROM attendance").get().n,
          2,
        );
        assert.ok(
          db.prepare("SELECT count(*) n FROM employee_leaves").get().n >= 3,
        );
        assert.equal(
          db
            .prepare(
              "SELECT count(*) n FROM sqlite_master WHERE name LIKE '%payroll%'",
            )
            .get().n,
          0,
        );
        db.close();
        await server.close();
        await start();
        admin = (
          await call("", "auth/login", { username: "hr-admin", password })
        ).cookie;
        const state = await ok(admin, "hr");
        assert.equal(state.employees.length, 2);
        assert.equal(state.attendance.length, 2);
        assert.equal(
          (await ok(admin, "users")).find((u) => u.id === accounts.paper.id)
            .role,
          "paper",
        );
      },
    );
  } finally {
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("attendance business day uses Khartoum midnight rather than browser or UTC day", () => {
  assert.equal(businessDate(new Date("2026-11-27T22:30:00Z")), "2026-11-28");
  assert.equal(businessDate(new Date("2026-11-27T21:59:00Z")), "2026-11-27");
});
