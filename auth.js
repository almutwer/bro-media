import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
const scrypt = promisify(scryptCallback);
const digest = (value) => createHash("sha256").update(value).digest("hex");
export const roles = ["admin", "reception", "banner", "paper"];
export function setupAuth(db, app, dataDir) {
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','reception','banner','paper')), password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),action TEXT NOT NULL,entity TEXT NOT NULL,entity_id INTEGER,details TEXT NOT NULL,created_at TEXT NOT NULL);`);
  const setupFile = path.join(dataDir, "setup-token.txt");
  if (
    !db.prepare("SELECT id FROM users LIMIT 1").get() &&
    !existsSync(setupFile)
  )
    writeFileSync(setupFile, randomBytes(24).toString("hex"), { mode: 0o600 });
  const publicUser = (u) => ({
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    active: u.active,
  });
  const audit = (req, action, entity, id, details = {}) =>
    db
      .prepare(
        "INSERT INTO audit_log(user_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?)",
      )
      .run(
        req.user?.id ?? null,
        action,
        entity,
        id ?? null,
        JSON.stringify(details),
        new Date().toISOString(),
      );
  const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status });
  };
  const credentials = (b) => {
    const username = String(b.username || "")
      .trim()
      .toLowerCase();
    if (!/^[a-z0-9_.-]{3,40}$/.test(username))
      fail("اسم الدخول من 3 إلى 40 حرفًا إنجليزيًا أو رقمًا");
    if (
      typeof b.password !== "string" ||
      b.password.length < 10 ||
      b.password.length > 128
    )
      fail("كلمة المرور من 10 إلى 128 حرفًا");
    return username;
  };
  const hashPassword = async (password) => {
    const salt = randomBytes(16).toString("hex");
    return salt + ":" + (await scrypt(password, salt, 64)).toString("hex");
  };
  const verify = async (password, hash) => {
    const [salt, key] = hash.split(":");
    return timingSafeEqual(
      Buffer.from(key, "hex"),
      await scrypt(password, salt, 64),
    );
  };
  const route = (fn) => (req, res, next) =>
    Promise.resolve()
      .then(() => fn(req, res))
      .catch(next);
  const cookie = (req, res, token, maxAge = 43200) =>
    res.setHeader(
      "Set-Cookie",
      `pm_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.secure || req.get("x-forwarded-proto") === "https" ? "; Secure" : ""}`,
    );
  app.use("/api", (req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      if (
        origin &&
        origin !== `${req.protocol}://${req.get("host")}` &&
        (() => {
          try {
            return new URL(origin).host !== req.get("host");
          } catch {
            return true;
          }
        })()
      )
        return res.status(403).json({ error: "مصدر الطلب غير مسموح" });
      if (!req.is("application/json"))
        return res.status(415).json({ error: "يرجى إرسال JSON" });
    }
    const token = /(?:^|;\s*)pm_session=([a-f0-9]{64})(?:;|$)/.exec(
      req.headers.cookie || "",
    )?.[1];
    if (token)
      req.user = db
        .prepare(
          "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1",
        )
        .get(digest(token), Date.now());
    next();
  });
  app.get("/api/auth/session", (req, res) =>
    res.json({
      user: req.user ? publicUser(req.user) : null,
      setup: !db.prepare("SELECT id FROM users LIMIT 1").get(),
    }),
  );
  const attempts = new Map();
  const rate = (req) => {
    const key = req.socket.remoteAddress;
    const now = Date.now();
    for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
    let entry = attempts.get(key);
    if (!entry) {
      entry = { count: 0, until: now + 15 * 60000 };
      attempts.set(key, entry);
    }
    if (++entry.count > 25)
      fail("محاولات كثيرة. أعد المحاولة بعد 15 دقيقة", 429);
  };
  app.post(
    "/api/auth/setup",
    route(async (req, res) => {
      rate(req);
      if (db.prepare("SELECT id FROM users LIMIT 1").get())
        fail("تم إعداد حساب المدير بالفعل", 409);
      const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      );
      if (
        !local &&
        (!existsSync(setupFile) ||
          typeof req.body.setup_token !== "string" ||
          digest(req.body.setup_token.trim()) !==
            digest(readFileSync(setupFile, "utf8").trim()))
      )
        fail(
          "الإعداد الأول من جهاز الخادم أو باستخدام رمز ملف setup-token.txt",
          403,
        );
      const username = credentials(req.body);
      const hash = await hashPassword(req.body.password);
      // Recheck after asynchronous password hashing; only one first administrator may win.
      if (db.prepare("SELECT id FROM users LIMIT 1").get())
        fail("تم إعداد حساب المدير بالفعل", 409);
      const name =
        String(req.body.name || "مدير النظام")
          .trim()
          .slice(0, 100) || "مدير النظام";
      db.prepare(
        "INSERT INTO users(username,name,role,password_hash,created_at) VALUES(?,?,?,?,?)",
      ).run(username, name, "admin", hash, new Date().toISOString());
      if (existsSync(setupFile)) unlinkSync(setupFile);
      res.status(201).json({ ok: true });
    }),
  );
  app.post(
    "/api/auth/login",
    route(async (req, res) => {
      rate(req);
      const username = credentials(req.body);
      const u = db
        .prepare("SELECT * FROM users WHERE username=? AND active=1")
        .get(username);
      const dummy = "00000000000000000000000000000000:" + "00".repeat(64);
      if (!(await verify(req.body.password, u?.password_hash || dummy)) || !u)
        fail("اسم الدخول أو كلمة المرور غير صحيحة", 401);
      const current = db
        .prepare(
          "SELECT * FROM users WHERE id=? AND active=1 AND password_hash=?",
        )
        .get(u.id, u.password_hash);
      if (!current) fail("تغير الحساب؛ أعد تسجيل الدخول", 401);
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      const token = randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        digest(token),
        u.id,
        Date.now() + 12 * 60 * 60 * 1000,
      );
      attempts.delete(req.socket.remoteAddress);
      cookie(req, res, token);
      req.user = current;
      audit(req, "login", "users", u.id);
      res.json({ user: publicUser(current) });
    }),
  );
  app.use("/api", (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "يرجى تسجيل الدخول" });
    next();
  });
  app.post("/api/auth/logout", (req, res) => {
    const token = /(?:^|;\s*)pm_session=([a-f0-9]{64})/.exec(
      req.headers.cookie || "",
    )?.[1];
    if (token)
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
    cookie(req, res, "", 0);
    res.json({ ok: true });
  });
  app.post(
    "/api/auth/password",
    route(async (req, res) => {
      rate(req);
      if (
        typeof req.body.current_password !== "string" ||
        req.body.current_password.length > 128 ||
        !(await verify(req.body.current_password, req.user.password_hash))
      )
        fail("كلمة المرور الحالية غير صحيحة");
      credentials({ username: req.user.username, password: req.body.password });
      const hash = await hashPassword(req.body.password);
      const updated = db
        .prepare(
          "UPDATE users SET password_hash=? WHERE id=? AND password_hash=? AND active=1",
        )
        .run(hash, req.user.id, req.user.password_hash);
      if (!updated.changes)
        fail("تغير الحساب أثناء العملية؛ أعد تسجيل الدخول", 409);
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(req.user.id);
      audit(req, "password", "users", req.user.id);
      cookie(req, res, "", 0);
      res.json({ ok: true });
    }),
  );
  return { audit, fail };
}
