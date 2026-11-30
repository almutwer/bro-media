// Local sales and inventory. All stock-changing operations use a single SQLite
// write transaction: an invoice and its movements either all commit or none do.
export function setupCommerce(
  db,
  app,
  { required, number, date, today, audit },
) {
  const columns = new Set(
    db
      .prepare("PRAGMA table_info(products)")
      .all()
      .map((c) => c.name),
  );
  for (const [name, definition] of Object.entries({
    stock_tracked: "INTEGER NOT NULL DEFAULT 0 CHECK(stock_tracked IN (0,1))",
    stock: "REAL NOT NULL DEFAULT 0 CHECK(stock >= 0)",
    reorder_level: "REAL NOT NULL DEFAULT 0 CHECK(reorder_level >= 0)",
    cost: "REAL NOT NULL DEFAULT 0 CHECK(cost >= 0)",
    sku: "TEXT NOT NULL DEFAULT ''",
  })) {
    if (!columns.has(name))
      db.exec(`ALTER TABLE products ADD COLUMN ${name} ${definition}`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS product_sku_unique ON products(sku) WHERE sku <> '';
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT UNIQUE,
      customer_id INTEGER REFERENCES customers(id),
      customer_snapshot TEXT NOT NULL,
      seller_snapshot TEXT NOT NULL,
      date TEXT NOT NULL,
      subtotal REAL NOT NULL CHECK(subtotal >= 0),
      discount REAL NOT NULL DEFAULT 0 CHECK(discount >= 0),
      total REAL NOT NULL CHECK(total >= 0),
      paid REAL NOT NULL CHECK(paid >= 0 AND paid <= total),
      status TEXT NOT NULL DEFAULT 'issued' CHECK(status IN ('issued','void')),
      notes TEXT NOT NULL DEFAULT '',
      void_reason TEXT NOT NULL DEFAULT '',
      voided_at TEXT,
      request_id TEXT UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      name TEXT NOT NULL, unit TEXT NOT NULL, quantity REAL NOT NULL CHECK(quantity > 0),
      price REAL NOT NULL CHECK(price >= 0), cost REAL NOT NULL CHECK(cost >= 0),
      total REAL NOT NULL CHECK(total >= 0), stock_tracked INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id),
      invoice_id INTEGER REFERENCES invoices(id),
      quantity REAL NOT NULL CHECK(quantity <> 0), balance REAL NOT NULL CHECK(balance >= 0),
      type TEXT NOT NULL CHECK(type IN ('opening','in','out','sale','reversal')),
      reason TEXT NOT NULL, date TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS stock_movements_product ON stock_movements(product_id,id);
    CREATE INDEX IF NOT EXISTS invoice_items_invoice ON invoice_items(invoice_id);
  `);
  if (
    !db
      .prepare("PRAGMA table_info(invoices)")
      .all()
      .some((c) => c.name === "order_id")
  )
    db.exec(
      "ALTER TABLE invoices ADD COLUMN order_id INTEGER REFERENCES orders(id)",
    );
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS invoice_order_active ON invoices(order_id) WHERE order_id IS NOT NULL AND status='issued'",
  );
  const defaults = {
    tagline: "برو ميديا للدعاية والإعلان",
    address: "",
    phone: "",
    invoice_footer: "شكرًا لثقتكم في برو ميديا. نسعد دائمًا بالتعامل معكم.",
  };
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)",
  );
  for (const [key, value] of Object.entries(defaults))
    insertSetting.run(key, value);
  const settings = () =>
    Object.fromEntries(
      db
        .prepare("SELECT * FROM settings")
        .all()
        .map((s) => [s.key, s.value]),
    );
  const optional = (v) => (v == null || v === "" ? "" : required(v, "النص"));
  const cents = (v) => Math.round(number(v, "المبلغ") * 100);
  const quantity = (v) => {
    const n = number(v, "الكمية", 0.001);
    if (n > 1e8 || Math.abs(n * 1000 - Math.round(n * 1000)) > 0.00001)
      throw new Error("الكمية تقبل حتى ٣ منازل عشرية");
    return Math.round(n * 1000) / 1000;
  };
  const roundQty = (v) => Math.round(v * 1000) / 1000;
  const transaction = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const product = (id) => {
    const p = db
      .prepare("SELECT * FROM products WHERE id=?")
      .get(number(id, "الصنف", 1));
    if (!p) throw new Error("الصنف غير موجود");
    return p;
  };
  const movement = (p, delta, type, reason, day, invoiceId = null) => {
    const balance = roundQty(p.stock + delta);
    if (balance < 0)
      throw new Error(
        `الكمية المتاحة من «${p.name}» غير كافية (المتاح: ${p.stock} ${p.unit})`,
      );
    db.prepare("UPDATE products SET stock=? WHERE id=?").run(balance, p.id);
    db.prepare(
      "INSERT INTO stock_movements(product_id,invoice_id,quantity,balance,type,reason,date,created_at) VALUES(?,?,?,?,?,?,?,?)",
    ).run(
      p.id,
      invoiceId,
      delta,
      balance,
      type,
      reason,
      day,
      new Date().toISOString(),
    );
  };
  const invoices = () =>
    db
      .prepare(
        "SELECT i.*,o.version order_version FROM invoices i LEFT JOIN orders o ON o.id=i.order_id ORDER BY i.id DESC",
      )
      .all()
      .map((i) => ({
        ...i,
        customer: JSON.parse(i.customer_snapshot),
        seller: JSON.parse(i.seller_snapshot),
        items: db
          .prepare("SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY id")
          .all(i.id),
      }));
  const movements = () =>
    db
      .prepare(
        `SELECT m.*,p.name product_name,p.unit,p.sku,i.number invoice_number FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN invoices i ON i.id=m.invoice_id ORDER BY m.id DESC`,
      )
      .all();
  const route = (fn) => (req, res, next) => {
    try {
      fn(req, res);
    } catch (e) {
      if (e.message.includes("products.sku"))
        e.message = "رمز الصنف مستخدم بالفعل";
      next(e);
    }
  };

  app.post(
    "/api/inventory/items",
    route((req, res) => {
      const id = transaction(() => {
        const b = req.body;
        let p;
        if (b.product_id) p = product(b.product_id);
        else {
          const r = db
            .prepare(
              "INSERT INTO products(name,category,price,unit,description) VALUES(?,?,?,?,?)",
            )
            .run(
              required(b.name, "اسم الصنف"),
              required(b.category, "التصنيف"),
              cents(b.price) / 100,
              required(b.unit, "الوحدة"),
              optional(b.description),
            );
          p = product(Number(r.lastInsertRowid));
        }
        if (p.stock_tracked)
          throw new Error("هذا الصنف مسجّل في المخزون بالفعل");
        const opening =
          b.opening_stock === "" || b.opening_stock == null
            ? 0
            : number(b.opening_stock, "الرصيد الافتتاحي");
        if (opening) quantity(opening);
        db.prepare(
          "UPDATE products SET stock_tracked=1,sku=?,cost=?,reorder_level=? WHERE id=?",
        ).run(
          optional(b.sku),
          cents(b.cost ?? 0) / 100,
          number(b.reorder_level ?? 0, "حد التنبيه"),
          p.id,
        );
        if (opening) movement(p, opening, "opening", "رصيد افتتاحي", today());
        return p.id;
      });
      res.status(201).json({ id });
    }),
  );
  app.put(
    "/api/inventory/:id",
    route((req, res) => {
      const p = product(req.params.id);
      if (!p.stock_tracked) throw new Error("الصنف غير متتبع في المخزون");
      const b = req.body;
      db.prepare(
        "UPDATE products SET sku=?,cost=?,reorder_level=? WHERE id=?",
      ).run(
        optional(b.sku),
        cents(b.cost) / 100,
        number(b.reorder_level, "حد التنبيه"),
        p.id,
      );
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/inventory/movements",
    route((req, res) => {
      transaction(() => {
        const b = req.body,
          p = product(b.product_id);
        if (!p.stock_tracked) throw new Error("الصنف غير متتبع في المخزون");
        if (!["in", "out"].includes(b.type))
          throw new Error("نوع الحركة غير صحيح");
        movement(
          p,
          quantity(b.quantity) * (b.type === "out" ? -1 : 1),
          b.type,
          required(b.reason, "سبب الحركة"),
          date(b.date),
          null,
        );
      });
      res.status(201).json({ ok: true });
    }),
  );
  app.post(
    "/api/invoices",
    route((req, res) => {
      const id = transaction(() => {
        let b = req.body;
        let linkedOrder = null;
        if (b.order_id) {
          linkedOrder = db
            .prepare("SELECT * FROM orders WHERE id=?")
            .get(number(b.order_id, "الطلب", 1));
          if (!linkedOrder || linkedOrder.status === "ملغي")
            throw new Error("الطلب غير موجود أو ملغى");
          const existing = db
            .prepare(
              "SELECT id FROM invoices WHERE order_id=? AND status='issued'",
            )
            .get(linkedOrder.id);
          if (existing) return existing.id;
          if (product(linkedOrder.product_id).stock_tracked)
            throw new Error("لا تربط طلب خدمة بصنف مخزني؛ راجع الصنف أولًا");
          b = {
            ...b,
            customer_id: linkedOrder.customer_id,
            date: today(),
            discount: 0,
            paid: linkedOrder.paid,
            notes: `طلب تشغيل #${linkedOrder.id} — ${linkedOrder.title}`,
            items: [
              {
                product_id: linkedOrder.product_id,
                quantity: 1,
                price: linkedOrder.total,
              },
            ],
          };
        }
        const key = optional(b.request_id);
        if (key) {
          const existing = db
            .prepare("SELECT id FROM invoices WHERE request_id=?")
            .get(key);
          if (existing) return existing.id;
        }
        if (!Array.isArray(b.items) || !b.items.length || b.items.length > 100)
          throw new Error("أضف صنفًا واحدًا على الأقل وبحد أقصى ١٠٠ صنف");
        const customer = db
          .prepare("SELECT * FROM customers WHERE id=?")
          .get(number(b.customer_id, "العميل", 1));
        if (!customer) throw new Error("اختر عميلًا موجودًا");
        const seen = new Set();
        const items = b.items.map((item) => {
          const p = product(item.product_id);
          if (seen.has(p.id))
            throw new Error("الصنف مكرر؛ عدّل كميته في السطر نفسه");
          seen.add(p.id);
          const qty = quantity(item.quantity);
          const price = cents(item.price ?? p.price);
          const total = Math.round(price * qty);
          number(total / 100, "إجمالي الصنف");
          if (p.stock_tracked && qty > p.stock)
            throw new Error(
              `الكمية المتاحة من «${p.name}» غير كافية (المتاح: ${p.stock} ${p.unit})`,
            );
          return { p, qty, price, total };
        });
        const subtotal = items.reduce((s, i) => s + i.total, 0),
          discount = cents(b.discount ?? 0),
          paid = cents(b.paid ?? 0);
        if (discount > subtotal) throw new Error("الخصم أكبر من قيمة الفاتورة");
        const total = subtotal - discount;
        number(total / 100, "إجمالي الفاتورة");
        if (paid > total) throw new Error("المدفوع أكبر من إجمالي الفاتورة");
        const day = date(b.date),
          s = settings();
        const seller = {
          company: s.company,
          tagline: s.tagline,
          address: s.address,
          phone: s.phone,
          footer: s.invoice_footer,
        };
        const r = db
          .prepare(
            "INSERT INTO invoices(customer_id,customer_snapshot,seller_snapshot,date,subtotal,discount,total,paid,notes,request_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
          )
          .run(
            customer.id,
            JSON.stringify({
              name: customer.name,
              company: customer.company,
              phone: customer.phone,
              email: customer.email,
            }),
            JSON.stringify(seller),
            day,
            subtotal / 100,
            discount / 100,
            total / 100,
            paid / 100,
            optional(b.notes),
            key || null,
            new Date().toISOString(),
          );
        const id = Number(r.lastInsertRowid),
          invoiceNumber = `PM-${day.slice(0, 4)}-${String(id).padStart(6, "0")}`;
        db.prepare("UPDATE invoices SET number=? WHERE id=?").run(
          invoiceNumber,
          id,
        );
        if (linkedOrder)
          db.prepare("UPDATE invoices SET order_id=? WHERE id=?").run(
            linkedOrder.id,
            id,
          );
        const insert = db.prepare(
          "INSERT INTO invoice_items(invoice_id,product_id,name,unit,quantity,price,cost,total,stock_tracked) VALUES(?,?,?,?,?,?,?,?,?)",
        );
        for (const item of items) {
          const { p, qty, price, total } = item;
          insert.run(
            id,
            p.id,
            linkedOrder ? linkedOrder.title : p.name,
            linkedOrder ? "طلب" : p.unit,
            qty,
            price / 100,
            p.cost,
            total / 100,
            p.stock_tracked,
          );
          if (p.stock_tracked)
            movement(p, -qty, "sale", `فاتورة بيع ${invoiceNumber}`, day, id);
        }
        audit?.(req, "invoice", "invoices", id, {
          order_id: linkedOrder?.id ?? null,
        });
        return id;
      });
      res.status(201).json({ id });
    }),
  );
  app.patch(
    "/api/invoices/:id",
    route((req, res) => {
      transaction(() => {
        const i = db
          .prepare("SELECT * FROM invoices WHERE id=?")
          .get(number(req.params.id, "الفاتورة", 1));
        if (!i) throw new Error("الفاتورة غير موجودة");
        if (i.status === "void")
          throw new Error("الفاتورة ملغاة ولا يمكن تعديلها");
        if (i.order_id) {
          const order = db
            .prepare("SELECT * FROM orders WHERE id=?")
            .get(i.order_id);
          if (
            Number(req.body.order_version) !== order.version ||
            req.body.order_version === undefined
          )
            throw Object.assign(
              new Error("تغير الطلب المرتبط؛ حدّث الصفحة قبل تعديل المدفوع"),
              { status: 409 },
            );
          if (order.status === "ملغي") throw new Error("الطلب ملغى");
        }
        const paid = cents(req.body.paid) / 100;
        if (paid > i.total) throw new Error("المدفوع أكبر من إجمالي الفاتورة");
        db.prepare("UPDATE invoices SET paid=? WHERE id=?").run(paid, i.id);
        if (i.order_id)
          db.prepare(
            "UPDATE orders SET paid=?,version=version+1 WHERE id=?",
          ).run(paid, i.order_id);
        audit?.(req, "payment", "invoices", i.id, { paid });
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/invoices/:id/void",
    route((req, res) => {
      transaction(() => {
        const i = db
          .prepare("SELECT * FROM invoices WHERE id=?")
          .get(number(req.params.id, "الفاتورة", 1));
        if (!i) throw new Error("الفاتورة غير موجودة");
        if (i.order_id)
          throw new Error(
            "ألغِ الطلب المرتبط من الاستقبال؛ استهلاك الخامات لا يُعكس تلقائيًا",
          );
        if (i.status === "void") throw new Error("الفاتورة ملغاة بالفعل");
        if (i.paid > 0)
          throw new Error(
            "سجّل إجمالي المدفوع بصفر بعد رد المبلغ للعميل قبل إلغاء الفاتورة",
          );
        const reason = required(req.body.reason, "سبب الإلغاء");
        const items = db
          .prepare("SELECT * FROM invoice_items WHERE invoice_id=?")
          .all(i.id);
        for (const item of items)
          if (item.stock_tracked)
            movement(
              product(item.product_id),
              item.quantity,
              "reversal",
              `إلغاء ${i.number}: ${reason}`,
              today(),
              i.id,
            );
        db.prepare(
          "UPDATE invoices SET status='void',void_reason=?,voided_at=? WHERE id=?",
        ).run(reason, new Date().toISOString(), i.id);
      });
      res.json({ ok: true });
    }),
  );
  return { invoices, movements };
}
