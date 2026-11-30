import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { startServer } from "../server.js";
import { authenticatedFetch, testAdmin } from "./auth-helper.js";

async function fixture(run) {
  const root = await mkdtemp(path.join(tmpdir(), "pm-foundation-"));
  let server;
  try {
    server = await startServer({
      host: "127.0.0.1",
      port: 0,
      dataDir: root,
      dev: false,
      seedDemo: true,
    });
    await run({ root, server, request: authenticatedFetch() });
  } finally {
    if (server) await server.close();
    await rm(root, { recursive: true, force: true });
  }
}
const post = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const snapshot = (db) =>
  Object.fromEntries(
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map(({ name }) => [
        name,
        db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all(),
      ]),
  );

test("fresh foundation creates only authentication tables, never old business tables or demo data", async () =>
  fixture(async ({ root, server, request }) => {
    assert.equal((await fetch(server.url + "/api/dashboard")).status, 401);
    await request.login(server.url);
    const response = await request(server.url + "/api/dashboard");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {
      stage: "foundation",
      widgets: [],
    });
    const db = new DatabaseSync(path.join(root, "bromedia.sqlite"));
    try {
      assert.deepEqual(Object.keys(snapshot(db)), [
        "audit_log",
        "sessions",
        "users",
      ]);
    } finally {
      db.close();
    }
  }));

test("removed sections have no read or write APIs even for the administrator", async () =>
  fixture(async ({ server, request }) => {
    await request.login(server.url);
    for (const endpoint of [
      "data",
      "customers",
      "products",
      "orders",
      "expenses",
      "invoices",
      "stock-movements",
      "workflow",
      "workflow/orders",
      "workflow/materials",
      "hr/employees",
      "hr/attendance",
      "hr/leaves",
      "users",
      "users/1",
      "modules",
      "audit",
      "settings",
      "backup",
    ]) {
      for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
        const response = await request(
          server.url + "/api/" + endpoint,
          method === "GET" ? {} : { ...post({}), method },
        );
        assert.equal(response.status, 404, method + " " + endpoint);
        assert.deepEqual(await response.json(), { error: "المسار غير موجود" });
      }
    }
  }));

test("existing accounts and every legacy table/row remain unchanged on restart", async () =>
  fixture(async ({ root, server, request }) => {
    await request.login(server.url);
    await server.close();
    const filename = path.join(root, "bromedia.sqlite");
    const db = new DatabaseSync(filename);
    db.exec(
      "CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO customers VALUES(7,'عميل محفوظ'); CREATE TABLE orders(id INTEGER PRIMARY KEY,total REAL); INSERT INTO orders VALUES(19,1250.5); CREATE TABLE hr_attendance(id INTEGER PRIMARY KEY,note TEXT); INSERT INTO hr_attendance VALUES(3,'سجل سابق');",
    );
    const before = snapshot(db);
    db.close();
    const restarted = await startServer({
      host: "127.0.0.1",
      port: 0,
      dataDir: root,
      dev: false,
    });
    try {
      const session = await request(restarted.url + "/api/auth/session").then(
        (r) => r.json(),
      );
      assert.equal(session.user.username, testAdmin.username);
      assert.equal(session.setup, false);
      assert.equal((await request(restarted.url + "/api/orders")).status, 404);
      const check = new DatabaseSync(filename);
      try {
        assert.deepEqual(snapshot(check), before);
      } finally {
        check.close();
      }
    } finally {
      await restarted.close();
    }
  }));

test("all existing role accounts reach only the same empty dashboard; no private account fields leak", async () =>
  fixture(async ({ root, server, request }) => {
    await request.login(server.url);
    const db = new DatabaseSync(path.join(root, "bromedia.sqlite"));
    const admin = db.prepare("SELECT * FROM users LIMIT 1").get();
    for (const role of ["reception", "paper", "banner"])
      db.prepare(
        "INSERT INTO users(username,name,role,password_hash,created_at) VALUES(?,?,?,?,?)",
      ).run(role, role, role, admin.password_hash, admin.created_at);
    db.close();
    for (const username of ["reception", "paper", "banner"]) {
      const login = await fetch(
        server.url + "/api/auth/login",
        post({ username, password: testAdmin.password }),
      );
      assert.equal(login.status, 200);
      const user = (await login.json()).user;
      assert.deepEqual(Object.keys(user).sort(), [
        "active",
        "id",
        "name",
        "role",
        "username",
      ]);
      const headers = { cookie: login.headers.get("set-cookie").split(";")[0] };
      assert.equal(
        (await fetch(server.url + "/api/dashboard", { headers })).status,
        200,
      );
      assert.equal(
        (await fetch(server.url + "/api/users", { headers })).status,
        404,
      );
    }
  }));

test("login cookies are HttpOnly; logout and password changes revoke sessions", async () =>
  fixture(async ({ root, server, request }) => {
    await request.login(server.url);
    const login = await fetch(server.url + "/api/auth/login", post(testAdmin));
    assert.match(login.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
    const headers = { cookie: login.headers.get("set-cookie").split(";")[0] };
    const changed = await request(
      server.url + "/api/auth/password",
      post({
        current_password: testAdmin.password,
        password: "Updated-Password-For-Foundation-2026",
      }),
    );
    assert.equal(changed.status, 200);
    assert.equal(
      (await fetch(server.url + "/api/dashboard", { headers })).status,
      401,
    );
    assert.equal((await request(server.url + "/api/dashboard")).status, 401);
    assert.equal(
      (await fetch(server.url + "/api/auth/login", post(testAdmin))).status,
      401,
    );
    const newLogin = await fetch(
      server.url + "/api/auth/login",
      post({ ...testAdmin, password: "Updated-Password-For-Foundation-2026" }),
    );
    assert.equal(newLogin.status, 200);
    const cookie = newLogin.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (
        await fetch(server.url + "/api/auth/logout", {
          ...post({}),
          headers: { ...post({}).headers, cookie },
        })
      ).status,
      200,
    );
    assert.equal(
      (await fetch(server.url + "/api/dashboard", { headers: { cookie } }))
        .status,
      401,
    );
  }));

test("setup is single-use and API writes reject cross-origin/non-JSON requests", async () =>
  fixture(async ({ server, request }) => {
    const results = await Promise.all([
      fetch(server.url + "/api/auth/setup", post(testAdmin)),
      fetch(server.url + "/api/auth/setup", post(testAdmin)),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    await request.login(server.url);
    assert.equal(
      (
        await request(server.url + "/api/auth/logout", {
          ...post({}),
          headers: { ...post({}).headers, Origin: "https://other.example" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(server.url + "/api/auth/logout", {
          method: "POST",
          body: "{}",
        })
      ).status,
      415,
    );
    assert.equal((await request(server.url + "/api/dashboard")).status, 200);
  }));

test("authentication throttles repeated failed logins and expires stored sessions", async () =>
  fixture(async ({ root, server, request }) => {
    await request.login(server.url);
    const db = new DatabaseSync(path.join(root, "bromedia.sqlite"));
    db.prepare("UPDATE sessions SET expires=0").run();
    db.close();
    assert.equal((await request(server.url + "/api/dashboard")).status, 401);
    for (let i = 0; i < 25; i++)
      assert.equal(
        (
          await fetch(
            server.url + "/api/auth/login",
            post({ ...testAdmin, password: "Incorrect-Password-2026" }),
          )
        ).status,
        401,
      );
    assert.equal(
      (await fetch(server.url + "/api/auth/login", post(testAdmin))).status,
      429,
    );
  }));
