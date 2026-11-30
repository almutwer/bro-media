// Employee records stay separate from login accounts. No payroll or financial
// postings are created here; records are archived, never deleted.
export const businessDate = (instant = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Khartoum",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
export function setupEmployees(db, app, { audit, fail }) {
  db.exec(`CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    job_title TEXT NOT NULL DEFAULT '', department TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '', hire_date TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    user_id INTEGER UNIQUE REFERENCES users(id), notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id), work_date TEXT NOT NULL,
    checked_in TEXT NOT NULL, checked_out TEXT, reason TEXT NOT NULL DEFAULT '',
    updated_by INTEGER NOT NULL REFERENCES users(id), UNIQUE(employee_id,work_date),
    CHECK(checked_out IS NULL OR checked_out > checked_in));
  CREATE UNIQUE INDEX IF NOT EXISTS one_open_shift ON attendance(employee_id) WHERE checked_out IS NULL;
  CREATE TABLE IF NOT EXISTS employee_leaves (
    id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id), start_date TEXT NOT NULL,
    end_date TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    requested_by INTEGER NOT NULL REFERENCES users(id), reviewed_by INTEGER REFERENCES users(id), review_note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    CHECK(end_date >= start_date));`);
  const route = (fn) => (req, res, next) => {
    // All handlers below are synchronous. Buffer the response until commit so
    // record changes and their audit entries either both persist or neither do.
    const writing = req.method !== "GET";
    let transaction = false,
      code = 200,
      payload;
    const response = {
      status(value) {
        code = value;
        return response;
      },
      json(value) {
        payload = value;
        return response;
      },
    };
    try {
      if (writing) {
        db.exec("BEGIN IMMEDIATE");
        transaction = true;
      }
      fn(req, response);
      if (transaction) {
        db.exec("COMMIT");
        transaction = false;
      }
      res.status(code).json(payload);
    } catch (error) {
      if (transaction) db.exec("ROLLBACK");
      next(error);
    }
  };
  const admin = (req) => {
    if (req.user.role !== "admin") fail("إدارة الموظفين للمدير فقط", 403);
  };
  const text = (value, label, max = 200, required = false) => {
    if (
      typeof value !== "string" ||
      value.length > max ||
      (required && !value.trim())
    )
      fail(`قيمة ${label} غير صحيحة`);
    return value.trim();
  };
  const date = (value) => {
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value
    )
      fail("التاريخ غير صحيح");
    return value;
  };
  const id = (value) => {
    if (
      !/^[1-9]\d*$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value))
    )
      fail("المعرف غير صحيح");
    return Number(value);
  };
  const employee = (value) => {
    const row = db.prepare("SELECT * FROM employees WHERE id=?").get(id(value));
    if (!row) fail("الموظف غير موجود", 404);
    return row;
  };
  const own = (req) => {
    const e = db
      .prepare("SELECT * FROM employees WHERE user_id=?")
      .get(req.user.id);
    if (!e) fail("اربط حسابك بملف موظف من خلال المدير أولًا", 409);
    if (!e.active) fail("ملف الموظف مؤرشف", 403);
    return e;
  };
  const target = (req, value) =>
    req.user.role === "admin" && value ? employee(value) : own(req);
  const deniedForeign = (req, value) => {
    if (req.user.role !== "admin" && value && Number(value) !== own(req).id)
      fail("لا يمكنك تسجيل حضور أو إجازة لموظف آخر", 403);
  };
  const overlapLeave = (e, start, end, exclude = 0) =>
    db
      .prepare(
        "SELECT id FROM employee_leaves WHERE employee_id=? AND status IN ('pending','approved') AND start_date<=? AND end_date>=? AND id<>?",
      )
      .get(e, end, start, exclude);
  const approvedOn = (e, day) =>
    db
      .prepare(
        "SELECT id FROM employee_leaves WHERE employee_id=? AND status='approved' AND start_date<=? AND end_date>=?",
      )
      .get(e, day, day);
  const employeeValues = (b, old = {}) => {
    const v = { ...old, ...b };
    const code = text(v.code, "رمز الموظف", 40, true),
      name = text(v.name, "اسم الموظف", 100, true);
    const active = Number(v.active ?? 1);
    if (![0, 1].includes(active)) fail("حالة الموظف غير صحيحة");
    const user_id =
      v.user_id === "" || v.user_id === null || v.user_id === undefined
        ? null
        : id(v.user_id);
    if (user_id && !db.prepare("SELECT id FROM users WHERE id=?").get(user_id))
      fail("حساب الدخول غير موجود");
    if (
      db
        .prepare(
          "SELECT id FROM employees WHERE (code=? OR (user_id IS NOT NULL AND user_id=?)) AND id<>?",
        )
        .get(code, user_id, old.id ?? 0)
    )
      fail("رمز الموظف أو حسابه مرتبط بملف آخر", 409);
    if (
      !active &&
      old.id &&
      db
        .prepare(
          "SELECT id FROM attendance WHERE employee_id=? AND checked_out IS NULL",
        )
        .get(old.id)
    )
      fail("سجّل انصراف الموظف قبل أرشفة ملفه", 409);
    return [
      code,
      name,
      text(v.job_title ?? "", "المسمى الوظيفي", 100),
      text(v.department ?? "", "القسم", 100),
      text(v.phone ?? "", "الهاتف", 40),
      date(v.hire_date ?? businessDate()),
      active,
      user_id,
      text(v.notes ?? "", "الملاحظات", 1000),
    ];
  };
  app.get(
    "/api/hr",
    route((req, res) => {
      const isAdmin = req.user.role === "admin";
      const e = isAdmin
        ? null
        : db
            .prepare("SELECT * FROM employees WHERE user_id=?")
            .get(req.user.id);
      const start = date(
          req.query.start || businessDate(new Date(Date.now() - 31 * 86400000)),
        ),
        end = date(req.query.end || businessDate());
      if (end < start || Date.parse(end) - Date.parse(start) > 366 * 86400000)
        fail("اختر فترة صحيحة لا تتجاوز سنة");
      const employees = isAdmin
        ? db
            .prepare("SELECT * FROM employees ORDER BY active DESC,name,id")
            .all()
        : e
          ? [e]
          : [];
      const condition = isAdmin ? "" : " AND a.employee_id=?";
      const attendance = db
        .prepare(
          `SELECT a.*,e.name employee_name,e.code employee_code FROM attendance a JOIN employees e ON e.id=a.employee_id WHERE a.work_date BETWEEN ? AND ?${condition} ORDER BY a.work_date DESC,a.id DESC LIMIT 2001`,
        )
        .all(start, end, ...(isAdmin ? [] : [e?.id ?? 0]));
      const leaves = db
        .prepare(
          `SELECT l.*,e.name employee_name FROM employee_leaves l JOIN employees e ON e.id=l.employee_id WHERE ((l.start_date<=? AND l.end_date>=?) OR l.status='pending')${isAdmin ? "" : " AND l.employee_id=?"} ORDER BY l.id DESC LIMIT 2001`,
        )
        .all(end, start, ...(isAdmin ? [] : [e?.id ?? 0]));
      const open = db
        .prepare(
          `SELECT a.*,e.name employee_name FROM attendance a JOIN employees e ON e.id=a.employee_id WHERE a.checked_out IS NULL${isAdmin ? "" : " AND a.employee_id=?"} ORDER BY a.id DESC`,
        )
        .all(...(isAdmin ? [] : [e?.id ?? 0]));
      res.json({
        employees,
        attendance: attendance.slice(0, 2000),
        leaves: leaves.slice(0, 2000),
        open,
        start,
        end,
        today: businessDate(),
        timeZone: "Africa/Khartoum",
        truncated: attendance.length > 2000 || leaves.length > 2000,
      });
    }),
  );
  app.post(
    "/api/hr/employees",
    route((req, res) => {
      admin(req);
      const values = employeeValues(req.body);
      const row = db
        .prepare(
          "INSERT INTO employees(code,name,job_title,department,phone,hire_date,active,user_id,notes,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
        )
        .run(...values, new Date().toISOString());
      const value = Number(row.lastInsertRowid);
      audit(req, "create", "employees", value);
      res.status(201).json({ id: value });
    }),
  );
  app.patch(
    "/api/hr/employees/:id",
    route((req, res) => {
      admin(req);
      const e = employee(req.params.id),
        values = employeeValues(req.body, e);
      db.prepare(
        "UPDATE employees SET code=?,name=?,job_title=?,department=?,phone=?,hire_date=?,active=?,user_id=?,notes=? WHERE id=?",
      ).run(...values, e.id);
      audit(req, "update", "employees", e.id, {
        active: values[6],
        user_id: values[7],
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/hr/clock",
    route((req, res) => {
      // No employee_id is trusted from a self-service caller.
      deniedForeign(req, req.body.employee_id);
      const e = own(req),
        now = new Date().toISOString(),
        day = businessDate(new Date(now));
      if (req.body.action === "in") {
        if (approvedOn(e.id, day)) fail("لديك إجازة معتمدة لهذا اليوم", 409);
        if (
          db
            .prepare(
              "SELECT id FROM attendance WHERE employee_id=? AND (work_date=? OR checked_out IS NULL)",
            )
            .get(e.id, day)
        )
          fail(
            "يوجد حضور لهذا اليوم أو وردية لم تُغلق؛ اطلب تصحيح المدير عند الحاجة",
            409,
          );
        const r = db
          .prepare(
            "INSERT INTO attendance(employee_id,work_date,checked_in,updated_by) VALUES(?,?,?,?)",
          )
          .run(e.id, day, now, req.user.id);
        audit(req, "clock-in", "attendance", Number(r.lastInsertRowid));
        res.status(201).json({ ok: true });
      } else if (req.body.action === "out") {
        const row = db
          .prepare(
            "SELECT * FROM attendance WHERE employee_id=? AND checked_out IS NULL",
          )
          .get(e.id);
        if (!row) fail("لا يوجد حضور مفتوح لتسجيل الانصراف", 409);
        if (now <= row.checked_in) fail("أعد المحاولة بعد لحظة", 409);
        db.prepare(
          "UPDATE attendance SET checked_out=?,updated_by=? WHERE id=? AND checked_out IS NULL",
        ).run(now, req.user.id, row.id);
        audit(req, "clock-out", "attendance", row.id);
        res.json({ ok: true });
      } else fail("إجراء حضور غير صحيح");
    }),
  );
  const manual = (req, res, editing) => {
    admin(req);
    let old;
    if (editing) {
      old = db
        .prepare("SELECT * FROM attendance WHERE id=?")
        .get(id(req.params.id));
      if (!old) fail("سجل الحضور غير موجود", 404);
    }
    const b = req.body,
      e = employee(old?.employee_id ?? b.employee_id),
      day = date(b.work_date ?? old?.work_date);
    const stamp = (value) => {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
        !Number.isFinite(Date.parse(value))
      )
        fail("وقت الحضور يجب أن يتضمن المنطقة الزمنية");
      date(value.slice(0, 10));
      return new Date(value).toISOString();
    };
    const entered = stamp(b.checked_in),
      left = b.checked_out ? stamp(b.checked_out) : null,
      reason = text(b.reason, "سبب التسجيل أو التصحيح", 500, true);
    if (
      entered > new Date().toISOString() ||
      (left && left > new Date().toISOString()) ||
      businessDate(new Date(entered)) !== day ||
      (left &&
        (left <= entered || Date.parse(left) - Date.parse(entered) > 86400000))
    )
      fail("الوقت لا يطابق تاريخ العمل أو مدة الوردية غير صحيحة");
    if (approvedOn(e.id, day)) fail("توجد إجازة معتمدة في هذا التاريخ", 409);
    if (
      db
        .prepare(
          "SELECT id FROM attendance WHERE employee_id=? AND id<>? AND (work_date=? OR (checked_in<COALESCE(?, '9999') AND COALESCE(checked_out,'9999')>?))",
        )
        .get(e.id, old?.id ?? 0, day, left, entered)
    )
      fail("يوجد حضور متكرر أو متداخل للموظف", 409);
    let rowid = old?.id;
    if (old)
      db.prepare(
        "UPDATE attendance SET work_date=?,checked_in=?,checked_out=?,reason=?,updated_by=? WHERE id=?",
      ).run(day, entered, left, reason, req.user.id, old.id);
    else
      rowid = Number(
        db
          .prepare(
            "INSERT INTO attendance(employee_id,work_date,checked_in,checked_out,reason,updated_by) VALUES(?,?,?,?,?,?)",
          )
          .run(e.id, day, entered, left, reason, req.user.id).lastInsertRowid,
      );
    audit(req, old ? "correct" : "manual", "attendance", rowid, {
      reason,
      before: old
        ? {
            checked_in: old.checked_in,
            checked_out: old.checked_out,
            work_date: old.work_date,
          }
        : null,
      after: { checked_in: entered, checked_out: left, work_date: day },
    });
    res.status(old ? 200 : 201).json({ id: rowid });
  };
  app.post(
    "/api/hr/attendance",
    route((req, res) => manual(req, res, false)),
  );
  app.patch(
    "/api/hr/attendance/:id",
    route((req, res) => manual(req, res, true)),
  );
  app.post(
    "/api/hr/leaves",
    route((req, res) => {
      deniedForeign(req, req.body.employee_id);
      const e = target(req, req.body.employee_id);
      if (!e.active) fail("ملف الموظف مؤرشف");
      const start = date(req.body.start_date),
        end = date(req.body.end_date),
        reason = text(req.body.reason, "سبب الإجازة", 500, true);
      if (end < start || Date.parse(end) - Date.parse(start) > 366 * 86400000)
        fail("فترة الإجازة غير صحيحة");
      if (overlapLeave(e.id, start, end))
        fail("توجد إجازة قيد المراجعة أو معتمدة تتداخل مع الفترة", 409);
      const r = db
        .prepare(
          "INSERT INTO employee_leaves(employee_id,start_date,end_date,reason,requested_by,created_at) VALUES(?,?,?,?,?,?)",
        )
        .run(e.id, start, end, reason, req.user.id, new Date().toISOString());
      audit(req, "request", "employee_leaves", Number(r.lastInsertRowid));
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    }),
  );
  app.patch(
    "/api/hr/leaves/:id",
    route((req, res) => {
      admin(req);
      const row = db
        .prepare("SELECT * FROM employee_leaves WHERE id=?")
        .get(id(req.params.id));
      if (!row) fail("الإجازة غير موجودة", 404);
      if (row.status !== "pending") fail("تمت مراجعة الطلب بالفعل", 409);
      const status = req.body.status;
      if (!["approved", "rejected"].includes(status))
        fail("قرار الإجازة غير صحيح");
      const note = text(
        req.body.review_note ?? "",
        "ملاحظة المراجعة",
        500,
        status === "rejected",
      );
      if (status === "approved") {
        if (!employee(row.employee_id).active) fail("ملف الموظف مؤرشف");
        if (
          db
            .prepare(
              "SELECT id FROM attendance WHERE employee_id=? AND work_date BETWEEN ? AND ?",
            )
            .get(row.employee_id, row.start_date, row.end_date)
        )
          fail("يوجد حضور مسجل خلال الإجازة؛ صحح الفترة أو ارفض الطلب", 409);
        if (overlapLeave(row.employee_id, row.start_date, row.end_date, row.id))
          fail("توجد إجازة متداخلة", 409);
      }
      db.prepare(
        "UPDATE employee_leaves SET status=?,reviewed_by=?,review_note=? WHERE id=?",
      ).run(status, req.user.id, note, row.id);
      audit(req, status, "employee_leaves", row.id, { note });
      res.json({ ok: true });
    }),
  );
}
