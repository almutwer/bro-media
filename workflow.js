// Production stock is measured in integer thousandths. A consumption and its
// ledger entry commit together; cancelling financial documents never restores it.
import { createHash } from "node:crypto";
export function setupWorkflow(
  db,
  app,
  { required, number, date, today, audit, fail },
) {
  const cols = new Set(
    db
      .prepare("PRAGMA table_info(orders)")
      .all()
      .map((c) => c.name),
  );
  for (const [name, definition] of Object.entries({
    kind: "TEXT NOT NULL DEFAULT 'legacy'",
    specs: "TEXT NOT NULL DEFAULT '{}'",
    assigned_to: "INTEGER REFERENCES users(id)",
    block_reason: "TEXT NOT NULL DEFAULT ''",
    version: "INTEGER NOT NULL DEFAULT 0",
    client_key: "TEXT",
    client_hash: "TEXT",
  }))
    if (!cols.has(name))
      db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${definition}`);
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS workflow_order_client_key ON orders(client_key) WHERE client_key IS NOT NULL",
  );
  db.exec(`CREATE TABLE IF NOT EXISTS materials(id INTEGER PRIMARY KEY,code TEXT NOT NULL UNIQUE,name TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('roll','paper')),width_mm INTEGER NOT NULL CHECK(width_mm>0),height_mm INTEGER NOT NULL DEFAULT 0,grammage INTEGER NOT NULL DEFAULT 0,stock_milli INTEGER NOT NULL CHECK(stock_milli>=0),reorder_milli INTEGER NOT NULL DEFAULT 0 CHECK(reorder_milli>=0));
  CREATE TABLE IF NOT EXISTS material_movements(id INTEGER PRIMARY KEY,material_id INTEGER NOT NULL REFERENCES materials(id),order_id INTEGER REFERENCES orders(id),user_id INTEGER NOT NULL REFERENCES users(id),delta_milli INTEGER NOT NULL CHECK(delta_milli<>0),balance_milli INTEGER NOT NULL CHECK(balance_milli>=0),waste_milli INTEGER NOT NULL DEFAULT 0,reason TEXT NOT NULL,request_id TEXT UNIQUE,payload_hash TEXT,created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS material_movements_order ON material_movements(order_id,id);
  CREATE TABLE IF NOT EXISTS order_events(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),user_id INTEGER NOT NULL REFERENCES users(id),action TEXT NOT NULL,note TEXT NOT NULL,created_at TEXT NOT NULL);`);
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const route = (fn) => (req, res, next) => {
    try {
      fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  const allow = (req, rs) => {
    if (!rs.includes(req.user.role)) fail("ليس لديك صلاحية لهذه العملية", 403);
  };
  const integer = (v, label, min = 1, max = 1000000) => {
    const n = number(v, label, min);
    if (!Number.isSafeInteger(n) || n > max) fail(`قيمة ${label} غير صحيحة`);
    return n;
  };
  const milli = (v, label, min = 0.001) => {
    const n = number(v, label, min);
    if (n > 100000000 || Math.abs(n * 1000 - Math.round(n * 1000)) > 0.00001)
      fail(`${label}: الحد الأقصى 3 منازل عشرية`);
    return Math.round(n * 1000);
  };
  const cash = (v) => Math.round(number(v, "المبلغ") * 100) / 100;
  const stockInput = (b, kind, min = 0.001) => {
    if (b.quantity_mode === "packs") {
      if (kind !== "paper") fail("الرزم متاحة للورق فقط");
      return milli(
        integer(b.packs, "عدد الرزم") * integer(b.pack_size, "أوراق الرزمة"),
        "إجمالي الأوراق",
        min,
      );
    }
    if (b.quantity_mode && b.quantity_mode !== "units")
      fail("وحدة إدخال غير صحيحة");
    return milli(b.quantity, "الكمية", min);
  };
  const material = (id) => {
    const m = db
      .prepare("SELECT * FROM materials WHERE id=?")
      .get(integer(id, "الخامة"));
    if (!m) fail("الخامة غير موجودة", 404);
    return m;
  };
  const event = (req, id, action, note = "") => {
    db.prepare(
      "INSERT INTO order_events(order_id,user_id,action,note,created_at) VALUES(?,?,?,?,?)",
    ).run(id, req.user.id, action, note, new Date().toISOString());
    audit(req, action, "orders", id, { note });
  };
  const order = (req, id) => {
    const o = db
      .prepare("SELECT * FROM orders WHERE id=?")
      .get(integer(id, "الطلب"));
    if (!o) fail("الطلب غير موجود", 404);
    if (["banner", "paper"].includes(req.user.role) && o.kind !== req.user.role)
      fail("الطلب ليس ضمن شاشة الإنتاج المخصصة لك", 403);
    return o;
  };
  const ownership = (req, o) => {
    if (req.user.role !== "admin" && o.assigned_to !== req.user.id)
      fail("هذا الطلب مسند إلى موظف آخر", 409);
  };
  const move = (
    req,
    m,
    delta,
    reason,
    orderId = null,
    waste = 0,
    key = null,
    hash = null,
  ) => {
    const balance = m.stock_milli + delta;
    if (!Number.isSafeInteger(balance) || balance > 100000000000)
      fail("تجاوز الحد الآمن لرصيد الخامة");
    if (balance < 0) fail("رصيد الخامة غير كافٍ؛ لم يتم تسجيل أي استهلاك", 409);
    db.prepare("UPDATE materials SET stock_milli=? WHERE id=?").run(
      balance,
      m.id,
    );
    const r = db
      .prepare(
        "INSERT INTO material_movements(material_id,order_id,user_id,delta_milli,balance_milli,waste_milli,reason,request_id,payload_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        m.id,
        orderId,
        req.user.id,
        delta,
        balance,
        waste,
        reason,
        key,
        hash,
        new Date().toISOString(),
      );
    audit(req, delta < 0 ? "consume" : "stock-in", "materials", m.id, {
      order_id: orderId,
      quantity: delta / 1000,
      reason,
    });
    return Number(r.lastInsertRowid);
  };
  app.get(
    "/api/workflow",
    route((req, res) => {
      const production = ["banner", "paper"].includes(req.user.role);
      let orders = db
        .prepare(
          `SELECT o.*,c.name customer_name,c.company customer_company,p.name product_name,u.name operator_name FROM orders o JOIN customers c ON c.id=o.customer_id JOIN products p ON p.id=o.product_id LEFT JOIN users u ON u.id=o.assigned_to ORDER BY o.id DESC`,
        )
        .all();
      if (production)
        orders = orders.filter(
          (o) =>
            o.kind === req.user.role &&
            !["جديد", "قيد التصميم", "ملغي", "مكتمل"].includes(o.status),
        );
      orders = orders.map((o) => {
        const specs = JSON.parse(o.specs);
        if (!production) return { ...o, specs };
        return {
          id: o.id,
          title: o.title,
          kind: o.kind,
          specs,
          status: o.status,
          due_date: o.due_date,
          notes: o.notes,
          assigned_to: o.assigned_to,
          operator_name: o.operator_name,
          block_reason: o.block_reason,
          version: o.version,
        };
      });
      res.json({
        orders,
        materials: db
          .prepare(
            `SELECT * FROM materials ${production ? "WHERE kind=?" : ""} ORDER BY id DESC`,
          )
          .all(
            ...(production
              ? [req.user.role === "banner" ? "roll" : "paper"]
              : []),
          ),
        movements: db
          .prepare(
            `SELECT m.*,r.code,r.name material_name,r.kind,u.name user_name FROM material_movements m JOIN materials r ON r.id=m.material_id JOIN users u ON u.id=m.user_id ${production ? "WHERE m.user_id=? AND r.kind=?" : ""} ORDER BY m.id DESC LIMIT 1000`,
          )
          .all(
            ...(production
              ? [req.user.id, req.user.role === "banner" ? "roll" : "paper"]
              : []),
          ),
        events: db
          .prepare(
            `SELECT e.*,u.name user_name FROM order_events e JOIN users u ON u.id=e.user_id ${production ? "WHERE e.action NOT IN ('تحديث المدفوع') AND e.order_id IN (SELECT id FROM orders WHERE kind=?)" : ""} ORDER BY e.id DESC LIMIT 1000`,
          )
          .all(...(production ? [req.user.role] : [])),
      });
    }),
  );
  app.post(
    "/api/workflow/materials",
    route((req, res) => {
      allow(req, ["admin"]);
      const b = req.body;
      if (!["roll", "paper"].includes(b.kind)) fail("نوع الخامة غير صحيح");
      const width = integer(b.width_mm, "العرض بالملليمتر"),
        height =
          b.kind === "paper"
            ? integer(b.height_mm, "طول الورقة بالملليمتر")
            : 0;
      const stock = stockInput(b, b.kind, 0),
        reorder = milli(b.reorder_level ?? 0, "حد التنبيه", 0);
      if (b.kind === "paper" && (stock % 1000 || reorder % 1000))
        fail("الورق يحسب بأوراق كاملة");
      const id = tx(() => {
        const r = db
          .prepare(
            "INSERT INTO materials(code,name,kind,width_mm,height_mm,grammage,stock_milli,reorder_milli) VALUES(?,?,?,?,?,?,0,?)",
          )
          .run(
            required(b.code, "رمز الرول / الخامة"),
            required(b.name, "اسم الخامة"),
            b.kind,
            width,
            height,
            b.kind === "paper" ? integer(b.grammage, "وزن الورق", 1, 2000) : 0,
            reorder,
          );
        const id = Number(r.lastInsertRowid);
        if (stock) move(req, material(id), stock, "رصيد افتتاحي");
        return id;
      });
      res.status(201).json({ id });
    }),
  );
  app.post(
    "/api/workflow/materials/:id/movements",
    route((req, res) => {
      allow(req, ["admin"]);
      tx(() => {
        const m = material(req.params.id),
          b = req.body;
        const q = stockInput(b, m.kind);
        if (m.kind === "paper" && q % 1000) fail("الورق يحسب بأوراق كاملة");
        if (!["in", "out"].includes(b.type)) fail("نوع حركة غير صحيح");
        const reason = required(b.reason, "سبب الحركة");
        const requestKey = b.request_id
          ? required(b.request_id, "رمز العملية")
          : null;
        const hash = createHash("sha256")
          .update(JSON.stringify(["adjust", m.id, q, b.type, reason]))
          .digest("hex");
        if (requestKey) {
          const old = db
            .prepare(
              "SELECT payload_hash FROM material_movements WHERE request_id=?",
            )
            .get(requestKey);
          if (old) {
            if (old.payload_hash !== hash)
              fail("رمز حركة مستخدم ببيانات مختلفة", 409);
            return;
          }
        }
        move(
          req,
          m,
          q * (b.type === "out" ? -1 : 1),
          reason,
          null,
          0,
          requestKey,
          hash,
        );
      });
      res.status(201).json({ ok: true });
    }),
  );
  app.post(
    "/api/workflow/orders",
    route((req, res) => {
      allow(req, ["admin", "reception"]);
      const b = req.body,
        s = b.specs || {};
      if (!["banner", "paper", "other"].includes(b.kind))
        fail("حدد قسم الإنتاج");
      const product = db
        .prepare("SELECT * FROM products WHERE id=?")
        .get(integer(b.product_id, "الخدمة"));
      if (!product || product.stock_tracked)
        fail("اختر خدمة غير مخزنية؛ الخامات تخصم عند الإنتاج فقط");
      if (
        !db
          .prepare("SELECT id FROM customers WHERE id=?")
          .get(integer(b.customer_id, "العميل"))
      )
        fail("العميل غير موجود");
      const copies = integer(s.copies ?? 1, "عدد النسخ", 1, 100000);
      let specs = {
        copies,
        file_ref: required(s.file_ref, "مرجع الملف أو تعليمات استلامه"),
        finishing: !!s.finishing,
      };
      if (b.kind === "banner")
        specs = {
          ...specs,
          width_mm: integer(s.width_mm, "عرض اللافتة بالملليمتر"),
          height_mm: integer(s.height_mm, "طول اللافتة بالملليمتر"),
        };
      if (b.kind === "paper") {
        const pages = integer(s.pages, "عدد الصفحات", 1, 100000);
        const sides = integer(s.sides, "الأوجه", 1, 2),
          up = integer(s.pages_per_side ?? 1, "الصفحات في الوجه", 1, 16);
        specs = {
          ...specs,
          pages,
          sides,
          pages_per_side: up,
          paper_description: required(
            s.paper_description,
            "مواصفات الورق والمقاس",
          ),
          expected_sheets: Math.ceil(pages / (sides * up)) * copies,
          layout: "standard",
        };
        if (s.layout && s.layout !== "standard")
          fail(
            "الكتيب المطوي يحتاج تخطيطًا خاصًا؛ لا يستخدم حساب الطباعة العادية",
          );
        if (specs.expected_sheets > 100000000)
          fail("كمية الورق المطلوبة كبيرة جدًا");
      }
      const qty = integer(b.quantity ?? copies, "كمية البيع", 1, 100000);
      const price = cash(b.unit_price ?? product.price),
        total = cash(price * qty),
        paid = cash(b.paid ?? 0);
      if (paid > total) fail("المدفوع أكبر من الإجمالي");
      const requestKey = b.request_id
        ? required(b.request_id, "رمز العملية")
        : null;
      const requestHash = createHash("sha256")
        .update(JSON.stringify(b))
        .digest("hex");
      const id = tx(() => {
        if (requestKey) {
          const old = db
            .prepare("SELECT id,client_hash FROM orders WHERE client_key=?")
            .get(requestKey);
          if (old) {
            if (old.client_hash !== requestHash)
              fail("رمز العملية مستخدم بطلب مختلف", 409);
            return old.id;
          }
        }
        const r = db
          .prepare(
            "INSERT INTO orders(customer_id,product_id,title,quantity,total,paid,status,created_at,due_date,notes,kind,specs) VALUES(?,?,?,?,?,?,'جديد',?,?,?,?,?)",
          )
          .run(
            Number(b.customer_id),
            product.id,
            required(b.title, "عنوان الطلب"),
            qty,
            total,
            paid,
            today(),
            date(b.due_date),
            b.notes ? required(b.notes, "الملاحظات") : "",
            b.kind,
            JSON.stringify(specs),
          );
        const id = Number(r.lastInsertRowid);
        if (requestKey)
          db.prepare(
            "UPDATE orders SET client_key=?,client_hash=? WHERE id=?",
          ).run(requestKey, requestHash, id);
        event(req, id, "إنشاء الطلب");
        return id;
      });
      res.status(201).json({ id });
    }),
  );
  app.post(
    "/api/workflow/orders/:id/action",
    route((req, res) => {
      tx(() => {
        const o = order(req, req.params.id),
          b = req.body,
          a = b.action;
        const reception = ["admin", "reception"];
        const production = ["admin", "banner", "paper"];
        if (b.version === undefined || Number(b.version) !== o.version)
          fail("تغير الطلب على جهاز آخر؛ حدّث الصفحة ثم أعد المحاولة", 409);
        let status = o.status,
          assigned = o.assigned_to,
          block = o.block_reason;
        const note = b.note ? required(b.note, "الملاحظة") : "";
        if (a === "send") {
          allow(req, reception);
          if (!["جديد", "قيد التصميم", "يحتاج مراجعة"].includes(status))
            fail("لا يمكن إرسال الطلب بهذه الحالة");
          status = "بانتظار الإنتاج";
          block = "";
        } else if (a === "start") {
          allow(req, production);
          if (status !== "بانتظار الإنتاج") fail("الطلب ليس بانتظار الإنتاج");
          status = "قيد التنفيذ";
          assigned = req.user.id;
          block = "";
        } else if (a === "block") {
          allow(req, production);
          if (!["قيد التنفيذ", "بانتظار التشطيب"].includes(status))
            fail("ابدأ العمل قبل تسجيل التوقف");
          ownership(req, o);
          block = required(b.note, "سبب التوقف");
          status = "متوقف";
        } else if (a === "resume") {
          allow(req, production);
          ownership(req, o);
          if (status !== "متوقف") fail("الطلب غير متوقف");
          status = "قيد التنفيذ";
          block = "";
        } else if (a === "review") {
          allow(req, production);
          ownership(req, o);
          if (status !== "قيد التنفيذ") fail("الطلب ليس قيد التنفيذ");
          status = "يحتاج مراجعة";
          block = required(b.note, "سبب المراجعة");
        } else if (a === "finish" || a === "ready") {
          allow(req, production);
          ownership(req, o);
          if (
            (a === "finish" && status !== "قيد التنفيذ") ||
            (a === "ready" && status !== "بانتظار التشطيب")
          )
            fail("انتقال حالة غير مسموح");
          if (
            ["banner", "paper"].includes(o.kind) &&
            !db
              .prepare(
                "SELECT id FROM material_movements WHERE order_id=? AND delta_milli<0",
              )
              .get(o.id)
          )
            fail("سجّل الكمية المستهلكة أولًا");
          status =
            a === "finish" && JSON.parse(o.specs).finishing
              ? "بانتظار التشطيب"
              : "جاهز للتسليم";
          block = "";
        } else if (a === "deliver") {
          allow(req, reception);
          if (status !== "جاهز للتسليم")
            fail("لا يمكن التسليم قبل اكتمال الإنتاج");
          if (o.paid < o.total && !note)
            fail("سجّل سبب الموافقة على التسليم الآجل");
          status = "مكتمل";
        } else if (a === "cancel") {
          allow(req, reception);
          if (["ملغي", "مكتمل"].includes(status)) fail("الطلب منتهٍ");
          if (o.paid > 0) fail("رد المدفوع وسجله صفرًا قبل الإلغاء");
          required(b.note, "سبب الإلغاء");
          status = "ملغي";
          db.prepare(
            "UPDATE invoices SET status='void',void_reason=?,voided_at=? WHERE order_id=? AND status='issued'",
          ).run(note, new Date().toISOString(), o.id);
        } else fail("إجراء غير معروف");
        db.prepare(
          "UPDATE orders SET status=?,assigned_to=?,block_reason=?,version=version+1 WHERE id=?",
        ).run(status, assigned, block, o.id);
        event(req, o.id, a, note);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/workflow/orders/:id/consumption",
    route((req, res) => {
      allow(req, ["admin", "banner", "paper"]);
      const b = req.body;
      const key = required(b.request_id, "رمز العملية");
      const hash = createHash("sha256")
        .update(
          JSON.stringify([
            Number(req.params.id),
            b.material_id,
            b.quantity,
            b.waste ?? 0,
            b.reason ?? "",
          ]),
        )
        .digest("hex");
      const id = tx(() => {
        const o = order(req, req.params.id);
        ownership(req, o);
        const existing = db
          .prepare("SELECT * FROM material_movements WHERE request_id=?")
          .get(key);
        if (existing) {
          if (existing.payload_hash !== hash)
            fail("رمز العملية مستخدم ببيانات مختلفة", 409);
          return existing.id;
        }
        if (o.status !== "قيد التنفيذ")
          fail("الاستهلاك مسموح أثناء التنفيذ فقط");
        const m = material(b.material_id),
          q = milli(b.quantity, "المستهلك"),
          w = milli(b.waste ?? 0, "التالف", 0);
        if (w > q) fail("التالف جزء من المستهلك ولا يمكن أن يزيد عنه");
        if (
          (o.kind === "paper" && m.kind !== "paper") ||
          (o.kind === "banner" && m.kind !== "roll")
        )
          fail("نوع الخامة لا يطابق قسم الطلب");
        if (m.kind === "paper" && (q % 1000 || w % 1000))
          fail("الورق يحسب بأوراق كاملة");
        const s = JSON.parse(o.specs);
        if (
          o.kind === "banner" &&
          Math.min(s.width_mm, s.height_mm) > m.width_mm
        )
          fail("عرض الرول لا يناسب مقاس اللافتة");
        const reason = b.reason
          ? required(b.reason, "سبب الاستهلاك")
          : "تنفيذ الطلب";
        if (w && !b.reason) fail("حدد سبب التالف");
        const id = move(req, m, -q, reason, o.id, w, key, hash);
        event(
          req,
          o.id,
          "استهلاك خامة",
          `${m.code}: ${q / 1000}؛ تالف ضمنها ${w / 1000}`,
        );
        return id;
      });
      res.status(201).json({ id });
    }),
  );
  app.patch(
    "/api/workflow/orders/:id/payment",
    route((req, res) => {
      allow(req, ["admin", "reception"]);
      tx(() => {
        const o = order(req, req.params.id);
        if (o.status === "ملغي") fail("الطلب ملغى");
        if (Number(req.body.version) !== o.version)
          fail("تغير الطلب؛ أعد تحميل البيانات", 409);
        const paid = cash(req.body.paid);
        if (paid > o.total) fail("المدفوع أكبر من قيمة الطلب");
        db.prepare("UPDATE orders SET paid=?,version=version+1 WHERE id=?").run(
          paid,
          o.id,
        );
        db.prepare(
          "UPDATE invoices SET paid=? WHERE order_id=? AND status='issued'",
        ).run(paid, o.id);
        event(req, o.id, "تحديث المدفوع", String(paid));
      });
      res.json({ ok: true });
    }),
  );
  return { tx, event };
}
