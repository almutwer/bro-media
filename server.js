import express from "express";
import { setupEmployees } from "./employees.js";
import { setupCommerce } from "./commerce.js";
import { setupAuth } from "./auth.js";
import { setupWorkflow } from "./workflow.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, unlink } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export async function startServer(options = {}) {
  const app = express();
  let port = Number(options.port ?? process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("Invalid server port");
  const host = options.host ?? process.env.HOST ?? "0.0.0.0";
  const seedDemo = options.seedDemo ?? process.env.SEED_DEMO === "true";
  let vite;
  const dataDir = path.resolve(
    options.dataDir ?? process.env.DATA_DIR ?? "data",
  );
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "bromedia.sqlite"));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', color TEXT DEFAULT 'green');
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL CHECK(price >= 0), unit TEXT NOT NULL DEFAULT 'قطعة', description TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), product_id INTEGER NOT NULL REFERENCES products(id), title TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity > 0), total REAL NOT NULL CHECK(total >= 0), paid REAL NOT NULL DEFAULT 0 CHECK(paid >= 0 AND paid <= total), status TEXT NOT NULL DEFAULT 'جديد', created_at TEXT NOT NULL, due_date TEXT NOT NULL, notes TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY, title TEXT NOT NULL, amount REAL NOT NULL CHECK(amount > 0), date TEXT NOT NULL, category TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);
  const today = (offset = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  if (!db.prepare("SELECT value FROM settings WHERE key='initialized'").get()) {
    db.exec("BEGIN");
    try {
      if (seedDemo) {
        const customers = [
          [
            "أحمد محمد",
            "شركة الأفق للتجارة",
            "0912345678",
            "ahmed@example.com",
            "green",
          ],
          [
            "سارة عبدالله",
            "كافيه بُن",
            "0912345679",
            "sara@example.com",
            "orange",
          ],
          [
            "محمد الفاتح",
            "عيادات الحياة",
            "0912345680",
            "mohamed@example.com",
            "blue",
          ],
          [
            "نور الهدى",
            "متجر لمسة",
            "0912345681",
            "nour@example.com",
            "purple",
          ],
          ["خالد عثمان", "مطعم دارنا", "0912345682", "", "pink"],
          ["ريم حسن", "أكاديمية المستقبل", "0912345683", "", "blue"],
        ];
        const cs = db.prepare(
          "INSERT INTO customers(name,company,phone,email,color) VALUES(?,?,?,?,?)",
        );
        customers.forEach((x) => cs.run(...x));
        const products = [
          ["طباعة بنرات", "طباعة", 12000, "متر", "طباعة خارجية عالية الجودة"],
          [
            "هوية بصرية متكاملة",
            "تصميم",
            180000,
            "مشروع",
            "شعار وألوان ومطبوعات العلامة",
          ],
          [
            "إدارة محتوى السوشيال ميديا",
            "تسويق",
            95000,
            "باقة",
            "باقة شهرية لإدارة المحتوى",
          ],
          [
            "كروت شخصية",
            "طباعة",
            35000,
            "ألف كرت",
            "طباعة وجهين مع تغليف مطفي",
          ],
          ["لوحات إعلانية", "إعلانات", 85000, "قطعة", "تصميم وتنفيذ اللوحات"],
          ["تصوير منتجات", "تصوير", 15000, "جلسة", "تصوير احترافي للمنتجات"],
        ];
        const ps = db.prepare(
          "INSERT INTO products(name,category,price,unit,description) VALUES(?,?,?,?,?)",
        );
        products.forEach((x) => ps.run(...x));
        const order = db.prepare(
          "INSERT INTO orders(customer_id,product_id,title,quantity,total,paid,status,created_at,due_date,notes) VALUES(?,?,?,?,?,?,?,?,?,?)",
        );
        const statuses = [
          "مكتمل",
          "مكتمل",
          "مكتمل",
          "ملغي",
          "مكتمل",
          "قيد التنفيذ",
          "مكتمل",
          "جديد",
        ];
        for (let i = 0; i < 30; i++) {
          const p = i % 6;
          const total = products[p][2] * (p === 0 ? 4 : 1);
          order.run(
            (i % 6) + 1,
            p + 1,
            products[p][0],
            p === 0 ? 4 : 1,
            total,
            i % 4 === 0 ? total / 2 : total,
            statuses[i % 8],
            today(-35 + i),
            today(-30 + i),
            "",
          );
        }
        const recent = [
          [1, 1, "بنرات المعرض السنوي", 8, 96000, 48000, "قيد التنفيذ", -2, 2],
          [
            2,
            2,
            "هوية بصرية لكافيه بُن",
            1,
            180000,
            90000,
            "قيد التصميم",
            -1,
            4,
          ],
          [3, 4, "كروت شخصية للعيادة", 2, 70000, 70000, "جاهز للتسليم", 0, 1],
          [4, 3, "باقة محتوى شهرية", 1, 95000, 0, "جديد", 0, 7],
          [5, 5, "لوحة واجهة مطعم دارنا", 1, 85000, 85000, "مكتمل", 0, 0],
        ];
        recent.forEach((x) =>
          order.run(...x.slice(0, 7), today(x[7]), today(x[8]), ""),
        );
        const ex = db.prepare(
          "INSERT INTO expenses(title,amount,date,category) VALUES(?,?,?,?)",
        );
        ex.run("خامات وأحبار طباعة", 140000, today(-2), "خامات");
        ex.run("إيجار المكتب", 180000, today(-12), "تشغيل");
        ex.run("اشتراكات برامج التصميم", 45000, today(-6), "برامج");
      }
      db.prepare("INSERT INTO settings VALUES(?,?)").run(
        "demo",
        String(seedDemo),
      );
      db.prepare("INSERT INTO settings VALUES(?,?)").run(
        "company",
        "برو ميديا",
      );
      db.prepare("INSERT INTO settings VALUES(?,?)").run("initialized", "true");
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  // A public, data-free protocol marker for desktop clients. This is not an
  // authentication bypass: all business endpoints still pass through setupAuth.
  app.get("/api/desktop-health", (_req, res) =>
    res.json({ ok: true, appId: "sd.promedia.office", protocol: 1 }),
  );
  const auth = setupAuth(db, app, dataDir);
  const allOrders = () =>
    db
      .prepare(
        `SELECT o.*, c.name customer_name, c.company customer_company, c.color customer_color, p.name product_name, p.category FROM orders o JOIN customers c ON c.id=o.customer_id JOIN products p ON p.id=o.product_id ORDER BY o.id DESC`,
      )
      .all();
  app.get("/api/data", (req, res) =>
    res.json({
      customers: db.prepare("SELECT * FROM customers ORDER BY id DESC").all(),
      products: db.prepare("SELECT * FROM products ORDER BY id").all(),
      orders: allOrders(),
      invoices: commerce.invoices(),
      stock_movements: commerce.movements(),
      expenses: db
        .prepare("SELECT * FROM expenses ORDER BY date DESC,id DESC")
        .all(),
      settings: Object.fromEntries(
        db
          .prepare("SELECT * FROM settings")
          .all()
          .map((x) => [x.key, x.value]),
      ),
    }),
  );
  const required = (v, label) => {
    if (typeof v !== "string" || !v.trim() || v.length > 1000)
      throw new Error(`يرجى إدخال ${label} بشكل صحيح`);
    return v.trim();
  };
  const number = (v, label, min = 0) => {
    if (
      !["string", "number"].includes(typeof v) ||
      String(v).trim() === "" ||
      !Number.isFinite(Number(v)) ||
      Number(v) < min ||
      Number(v) > 1e12
    )
      throw new Error(`قيمة ${label} غير صحيحة`);
    return Number(v);
  };
  const date = (v) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(v || "") ||
      Number.isNaN(Date.parse(v)) ||
      new Date(v).toISOString().slice(0, 10) !== v
    )
      throw new Error("التاريخ غير صحيح");
    return v;
  };
  const statuses = [
    "جديد",
    "قيد التصميم",
    "قيد التنفيذ",
    "جاهز للتسليم",
    "مكتمل",
    "ملغي",
  ];
  const commerce = setupCommerce(db, app, {
    required,
    number,
    date,
    today,
    audit: auth.audit,
  });
  setupWorkflow(db, app, { required, number, date, today, ...auth });
  setupEmployees(db, app, auth);

  app.post("/api/customers", (req, res, next) => {
    try {
      const b = req.body;
      const r = db
        .prepare(
          "INSERT INTO customers(name,company,phone,email,color) VALUES(?,?,?,?,?)",
        )
        .run(
          required(b.name, "اسم العميل"),
          b.company || "",
          b.phone || "",
          b.email || "",
          "green",
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/products", (req, res, next) => {
    try {
      const b = req.body;
      const r = db
        .prepare(
          "INSERT INTO products(name,category,price,unit,description) VALUES(?,?,?,?,?)",
        )
        .run(
          required(b.name, "اسم المنتج"),
          required(b.category, "التصنيف"),
          number(b.price, "السعر"),
          required(b.unit, "الوحدة"),
          b.description || "",
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/orders", (req, res, next) => {
    try {
      const b = req.body;
      const p = db
        .prepare("SELECT * FROM products WHERE id=?")
        .get(Number(b.product_id));
      if (
        !p ||
        !db
          .prepare("SELECT id FROM customers WHERE id=?")
          .get(Number(b.customer_id))
      )
        throw new Error("اختر عميلًا ومنتجًا موجودين");
      const qty = number(b.quantity, "الكمية", 1);
      if (!Number.isInteger(qty))
        throw new Error("الكمية يجب أن تكون عددًا صحيحًا");
      const total = number(
        Math.round(p.price * qty * 100) / 100,
        "إجمالي الطلب",
      );
      const paid = number(b.paid || 0, "الدفعة");
      if (paid > total) throw new Error("الدفعة أكبر من قيمة الطلب");
      const r = db
        .prepare(
          "INSERT INTO orders(customer_id,product_id,title,quantity,total,paid,status,created_at,due_date,notes) VALUES(?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          Number(b.customer_id),
          p.id,
          required(b.title, "عنوان الطلب"),
          qty,
          total,
          paid,
          "جديد",
          today(),
          date(b.due_date),
          b.notes || "",
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch (e) {
      next(e);
    }
  });
  app.patch("/api/orders/:id", (req, res, next) => {
    try {
      const o = db
        .prepare("SELECT * FROM orders WHERE id=?")
        .get(Number(req.params.id));
      if (!o) return res.status(404).json({ error: "الطلب غير موجود" });
      if (
        o.kind !== "legacy" ||
        db
          .prepare("SELECT id FROM order_events WHERE order_id=? LIMIT 1")
          .get(o.id) ||
        db.prepare("SELECT id FROM invoices WHERE order_id=? LIMIT 1").get(o.id)
      )
        throw new Error("استخدم إجراءات أمر التشغيل والتحصيل المرتبطة به");
      if (req.user.role !== "admin" && req.body.status !== undefined)
        return res
          .status(403)
          .json({ error: "تغيير حالة الطلب القديم للمدير فقط" });
      const status = req.body.status ?? o.status;
      if (!statuses.includes(status)) throw new Error("حالة الطلب غير صحيحة");
      const paid =
        req.body.paid === undefined ? o.paid : number(req.body.paid, "المدفوع");
      if (paid > o.total) throw new Error("المدفوع أكبر من إجمالي الطلب");
      db.prepare("UPDATE orders SET status=?,paid=? WHERE id=?").run(
        status,
        paid,
        o.id,
      );
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/expenses", (req, res, next) => {
    try {
      const b = req.body;
      const r = db
        .prepare(
          "INSERT INTO expenses(title,amount,date,category) VALUES(?,?,?,?)",
        )
        .run(
          required(b.title, "وصف المصروف"),
          number(b.amount, "المبلغ", 0.01),
          date(b.date),
          required(b.category, "التصنيف"),
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch (e) {
      next(e);
    }
  });
  app.put("/api/settings", (req, res, next) => {
    try {
      const values = { company: required(req.body.company, "اسم الشركة") };
      for (const key of ["tagline", "address", "phone", "invoice_footer"]) {
        if (req.body[key] !== undefined)
          values[key] =
            req.body[key] === ""
              ? ""
              : required(req.body[key], "بيانات الترويسة");
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const [key, value] of Object.entries(values))
          db.prepare(
            "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
          ).run(key, value);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });
  app.get("/api/network", (req, res) => {
    const addresses = Object.values(os.networkInterfaces())
      .flat()
      .filter((x) => x.family === "IPv4" && !x.internal)
      .map((x) => `http://${x.address}:${port}`);
    res.json({ addresses, port });
  });
  app.get("/api/backup", (req, res, next) => {
    const snapshot = path.resolve(dataDir, `backup-${randomUUID()}.sqlite`);
    try {
      db.prepare("VACUUM INTO ?").run(snapshot);
      res.download(snapshot, `bromedia-backup-${today()}.sqlite`, (err) => {
        unlink(snapshot, () => {});
        if (err && !res.headersSent) next(err);
      });
    } catch (e) {
      unlink(snapshot, () => {});
      next(e);
    }
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "المسار غير موجود" }),
  );
  app.use((err, req, res, next) => {
    console.error(err.message);
    res.status(err.status || 400).json({
      error: err.message.includes("UNIQUE constraint")
        ? "الرمز أو اسم الدخول مستخدم بالفعل"
        : err.message.startsWith("FOREIGN")
          ? "هذا السجل مرتبط ببيانات أخرى"
          : err.message,
    });
  });
  // Development middleware must never expose the live SQLite DB or setup secret.
  app.use((req, res, next) => {
    let pathname;
    try {
      pathname = decodeURIComponent(req.path);
    } catch {
      return res.sendStatus(400);
    }
    if (
      /\.sqlite(?:-(?:wal|shm))?(?:$|[/?])|(?:^|\/)setup-token\.txt$/i.test(
        pathname,
      )
    )
      return res.sendStatus(403);
    next();
  });
  if (options.dev ?? process.argv.includes("--dev")) {
    const { createServer } = await import("vite");
    vite = await createServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        fs: {
          deny: [
            ".env",
            ".env.*",
            "**/*.{crt,pem}",
            "**/.git/**",
            "**/*.sqlite*",
            "**/setup-token.txt",
            "**/.arena/**",
          ],
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(rootDir, "dist")));
    app.get("*", (req, res) =>
      res.sendFile(path.join(rootDir, "dist/index.html")),
    );
  }
  const server = app.listen(port, host);
  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
  } catch (error) {
    if (vite) await vite.close();
    db.close();
    throw error;
  }
  const actualPort = server.address().port;
  port = actualPort;
  console.log(`Bro Media ready on http://${host}:${actualPort}`);
  let closing;
  return {
    port: actualPort,
    host,
    dataDir,
    url: `http://127.0.0.1:${actualPort}`,
    close() {
      if (!closing)
        closing = (async () => {
          if (vite) await vite.close();
          const timeout = setTimeout(() => server.closeAllConnections(), 5000);
          timeout.unref();
          try {
            await new Promise((resolve, reject) =>
              server.close((error) => (error ? reject(error) : resolve())),
            );
          } finally {
            clearTimeout(timeout);
            db.close();
          }
        })();
      return closing;
    },
  };
}

// Importing from Electron must not open a second server or use the install folder
// for writable data. The normal web CLI still works exactly as before.
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startServer()
    .then((instance) => {
      const stop = () =>
        instance.close().then(
          () => process.exit(0),
          (error) => {
            console.error(error);
            process.exit(1);
          },
        );
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    })
    .catch((error) => {
      console.error(
        error.code === "EADDRINUSE"
          ? "Port is already in use. Stop the other server or change PORT."
          : error,
      );
      process.exitCode = 1;
    });
}
