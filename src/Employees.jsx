import React, { useState, useEffect, useCallback, useRef } from "react";
import { api } from "./api.js";
import { Field, Empty, FormModal } from "./WorkspaceUI.jsx";
import { roleNames } from "../modules.js";
const day = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Khartoum",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const instant = (value) =>
  value
    ? new Intl.DateTimeFormat("ar-SD", {
        timeZone: "Africa/Khartoum",
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "لم يُسجّل";
const leaveNames = {
  pending: "بانتظار المراجعة",
  approved: "معتمدة",
  rejected: "مرفوضة",
};
const localInput = (value) =>
  value
    ? new Date(Date.parse(value) + 2 * 3600000).toISOString().slice(0, 16)
    : "";
// Inputs explicitly use Khartoum time, regardless of the workstation timezone.
const iso = (value) =>
  value ? new Date(value + ":00+02:00").toISOString() : null;
export default function EmployeesModule({ user, view, request, notify }) {
  const admin = user.role === "admin";
  const [state, setState] = useState(null),
    [users, setUsers] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [modal, setModal] = useState(null),
    [filter, setFilter] = useState("");
  const [range, setRange] = useState(() => ({
    start: day().slice(0, 8) + "01",
    end: day(),
  }));
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    try {
      const [data, accounts] = await Promise.all([
        api(`hr?start=${range.start}&end=${range.end}`),
        admin ? api("users") : Promise.resolve([]),
      ]);
      if (current !== generation.current) return;
      setState(data);
      setUsers(accounts);
      setError("");
    } catch (e) {
      if (current === generation.current) setError(e.message);
    }
  }, [admin, range.start, range.end]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => {
      ++generation.current;
      clearInterval(timer);
    };
  }, [load]);
  useEffect(() => {
    setModal(null);
  }, [view]);
  const perform = async (url, body, method = "POST") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request(url, body, method);
      await load();
      notify("تم حفظ سجل الموظف");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!state)
    return (
      <>
        {error ? (
          <p role="alert" className="ops-error">
            {error}
            <button className="outline" onClick={load}>
              إعادة المحاولة
            </button>
          </p>
        ) : (
          <Empty>جارٍ تحميل ملفات الموظفين…</Empty>
        )}
      </>
    );
  const self = state.employees.find((e) => e.user_id === user.id),
    open = state.open.find((a) => a.employee_id === self?.id);
  const employees = state.employees.filter((e) =>
    `${e.code} ${e.name} ${e.department}`.includes(filter),
  );
  return (
    <>
      {error && (
        <p role="alert" className="ops-error">
          {error}
        </p>
      )}
      <p className="ops-note">
        {view === "employees"
          ? "ملف الموظف مستقل عن حساب الدخول. اربط الحساب بالموظف لتفعيل الحضور والإجازات الذاتية. الأرشفة تحفظ التاريخ ولا تعطل حساب الدخول؛ لتعطيله استخدم المستخدمين والصلاحيات."
          : "التواريخ والأوقات بتوقيت الخرطوم. الحضور الذاتي يُختم بوقت الخادم، والتصحيح اليدوي للمدير فقط مع سبب وسجل تدقيق. لا تُحتسب رواتب هنا."}
      </p>
      {view === "employees" && admin && (
        <>
          <div className="ops-toolbar">
            <Field
              label="بحث الموظفين"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <button
              className="primary"
              onClick={() => setModal({ type: "employee" })}
            >
              إضافة موظف
            </button>
          </div>
          <section className="card">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>الموظف</th>
                    <th>القسم والوظيفة</th>
                    <th>حساب الدخول</th>
                    <th>الحالة</th>
                    <th>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => {
                    const account = users.find((u) => u.id === e.user_id);
                    return (
                      <tr key={e.id}>
                        <td>
                          <strong>{e.name}</strong>
                          <small className="ops-block">
                            {e.code} · {e.phone || "دون هاتف"}
                          </small>
                        </td>
                        <td>
                          {e.department || "غير محدد"}
                          <small className="ops-block">
                            {e.job_title || "غير محدد"}
                          </small>
                        </td>
                        <td>
                          {account ? (
                            <>
                              {account.username}
                              <small className="ops-block">
                                {roleNames[account.role]} ·{" "}
                                {account.active ? "حساب نشط" : "حساب معطل"}
                              </small>
                            </>
                          ) : (
                            "دون حساب مرتبط"
                          )}
                        </td>
                        <td>{e.active ? "على رأس العمل" : "مؤرشف"}</td>
                        <td>
                          <button
                            className="outline"
                            onClick={() =>
                              setModal({ type: "employee", record: e })
                            }
                          >
                            تعديل ملف {e.name}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!employees.length && (
              <Empty>
                أضف ملف الموظف واربطه بحساب الدخول إن وجد؛ لم تُنشأ ملفات
                افتراضية من بيانات غير معروفة.
              </Empty>
            )}
          </section>
        </>
      )}
      {view === "attendance" && (
        <>
          <section className="card attendance-self">
            <div>
              <h2>حضوري اليوم</h2>
              <p>
                {self
                  ? `${self.name} — ${self.active ? "ملف نشط" : "ملف مؤرشف"}`
                  : "لم يربط المدير حسابك بملف موظف بعد."}
              </p>
              {open && <p>وردية مفتوحة منذ {instant(open.checked_in)}</p>}
            </div>
            <div className="ops-toolbar">
              <button
                className="primary"
                disabled={busy || !self?.active || !!open}
                onClick={() => perform("hr/clock", { action: "in" })}
              >
                تسجيل حضوري
              </button>
              <button
                className="outline"
                disabled={busy || !self?.active || !open}
                onClick={() => perform("hr/clock", { action: "out" })}
              >
                تسجيل انصرافي
              </button>
            </div>
          </section>
        </>
      )}
      <div className="ops-toolbar hr-range">
        <Field
          label="من تاريخ"
          type="date"
          value={range.start}
          onChange={(e) => setRange({ ...range, start: e.target.value })}
        />
        <Field
          label="إلى تاريخ"
          type="date"
          value={range.end}
          onChange={(e) => setRange({ ...range, end: e.target.value })}
        />
        <button className="outline" onClick={load}>
          تحديث السجلات
        </button>
        {view === "attendance" && admin && (
          <button
            className="outline"
            onClick={() => setModal({ type: "attendance" })}
          >
            تسجيل حضور يدوي
          </button>
        )}
        <button
          className="primary"
          disabled={!admin && !self?.active}
          onClick={() => setModal({ type: "leave" })}
        >
          {admin ? "إضافة طلب إجازة" : "طلب إجازة"}
        </button>
      </div>
      {state.truncated && (
        <p className="ops-note">
          النتائج محدودة بآخر 2000 سجل؛ ضيّق الفترة لعرض بقية السجلات.
        </p>
      )}
      {view === "attendance" && (
        <section className="card">
          <div className="card-header">
            <h2>{admin ? "سجل حضور الموظفين" : "سجل حضوري"}</h2>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>الموظف / اليوم</th>
                  <th>الحضور</th>
                  <th>الانصراف</th>
                  <th>المدة المسجلة</th>
                  {admin && <th>التصحيح</th>}
                </tr>
              </thead>
              <tbody>
                {state.attendance.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.employee_name}
                      <small className="ops-block">{row.work_date}</small>
                    </td>
                    <td>{instant(row.checked_in)}</td>
                    <td>{instant(row.checked_out)}</td>
                    <td>
                      {row.checked_out
                        ? `${((Date.parse(row.checked_out) - Date.parse(row.checked_in)) / 3600000).toFixed(2)} ساعة`
                        : "وردية مفتوحة"}
                      <small className="ops-block">{row.reason}</small>
                    </td>
                    {admin && (
                      <td>
                        <button
                          className="outline"
                          onClick={() =>
                            setModal({ type: "attendance", record: row })
                          }
                        >
                          تصحيح حضور {row.employee_name}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!state.attendance.length && (
            <Empty>لا توجد سجلات حضور في الفترة المحددة</Empty>
          )}
        </section>
      )}
      <section className="card">
        <div className="card-header">
          <h2>{admin ? "طلبات إجازات الموظفين" : "إجازاتي"}</h2>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>الموظف</th>
                <th>الفترة</th>
                <th>السبب</th>
                <th>الحالة</th>
                {admin && <th>المراجعة</th>}
              </tr>
            </thead>
            <tbody>
              {state.leaves.map((row) => (
                <tr key={row.id}>
                  <td>{row.employee_name}</td>
                  <td>
                    {row.start_date}
                    <small className="ops-block">إلى {row.end_date}</small>
                  </td>
                  <td>{row.reason}</td>
                  <td>
                    {leaveNames[row.status]}
                    <small className="ops-block">{row.review_note}</small>
                  </td>
                  {admin && (
                    <td>
                      {row.status === "pending" ? (
                        <button
                          className="outline"
                          onClick={() =>
                            setModal({ type: "review", record: row })
                          }
                        >
                          مراجعة إجازة {row.employee_name}
                        </button>
                      ) : (
                        "تمت المراجعة"
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!state.leaves.length && (
          <Empty>لا توجد إجازات في الفترة المحددة</Empty>
        )}
      </section>
      {modal && (
        <FormModal
          title={
            {
              employee: modal.record ? "تعديل ملف موظف" : "إضافة موظف",
              attendance: modal.record ? "تصحيح الحضور" : "تسجيل حضور يدوي",
              leave: "طلب إجازة",
              review: "مراجعة طلب إجازة",
            }[modal.type]
          }
          close={() => setModal(null)}
          save={async (body) => {
            if (modal.type === "employee")
              await request(
                modal.record
                  ? `hr/employees/${modal.record.id}`
                  : "hr/employees",
                body,
                modal.record ? "PATCH" : "POST",
              );
            if (modal.type === "attendance")
              await request(
                modal.record
                  ? `hr/attendance/${modal.record.id}`
                  : "hr/attendance",
                {
                  ...body,
                  checked_in: iso(body.checked_in),
                  checked_out: iso(body.checked_out),
                },
                modal.record ? "PATCH" : "POST",
              );
            if (modal.type === "leave") await request("hr/leaves", body);
            if (modal.type === "review")
              await request(`hr/leaves/${modal.record.id}`, body, "PATCH");
            await load();
            notify("تم حفظ البيانات");
          }}
        >
          {modal.type === "employee" && (
            <>
              <Field
                label="رمز الموظف"
                name="code"
                maxLength={40}
                defaultValue={modal.record?.code}
                required
              />
              <Field
                label="اسم الموظف"
                name="name"
                maxLength={100}
                defaultValue={modal.record?.name}
                required
              />
              <Field
                label="المسمى الوظيفي"
                name="job_title"
                maxLength={100}
                defaultValue={modal.record?.job_title}
              />
              <Field
                label="قسم الموظف"
                name="department"
                maxLength={100}
                defaultValue={modal.record?.department}
              />
              <Field
                label="هاتف الموظف"
                name="phone"
                maxLength={40}
                defaultValue={modal.record?.phone}
              />
              <Field
                label="تاريخ التعيين"
                name="hire_date"
                type="date"
                defaultValue={modal.record?.hire_date || state.today}
                required
              />
              <Field label="حساب الدخول المرتبط">
                <select
                  name="user_id"
                  defaultValue={modal.record?.user_id || ""}
                >
                  <option value="">دون حساب</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} — {u.username} — {roleNames[u.role]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="حالة ملف الموظف">
                <select name="active" defaultValue={modal.record?.active ?? 1}>
                  <option value="1">على رأس العمل</option>
                  <option value="0">مؤرشف</option>
                </select>
              </Field>
              <Field label="ملاحظات الموظف">
                <textarea
                  name="notes"
                  maxLength={1000}
                  defaultValue={modal.record?.notes}
                />
              </Field>
            </>
          )}
          {((modal.type === "leave" && admin) ||
            modal.type === "attendance") && (
            <Field label="الموظف">
              <select
                name="employee_id"
                defaultValue={modal.record?.employee_id || ""}
                required
                disabled={!!modal.record}
              >
                <option value="" disabled>
                  اختر الموظف
                </option>
                {state.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} — {e.code}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {modal.type === "attendance" && (
            <>
              <p className="ops-note">
                أدخل الأوقات بتوقيت الخرطوم، حتى لو كانت ساعة الجهاز بمنطقة
                أخرى. السبب مطلوب وسيُحفظ سجل التصحيح.
              </p>
              <Field
                label="تاريخ العمل"
                name="work_date"
                type="date"
                defaultValue={modal.record?.work_date || state.today}
                required
              />
              <Field
                label="وقت الحضور (الخرطوم)"
                name="checked_in"
                type="datetime-local"
                defaultValue={localInput(modal.record?.checked_in)}
                required
              />
              <Field
                label="وقت الانصراف (الخرطوم)"
                name="checked_out"
                type="datetime-local"
                defaultValue={localInput(modal.record?.checked_out)}
              />
              <Field label="سبب التسجيل أو التصحيح">
                <textarea
                  name="reason"
                  maxLength={500}
                  required
                  defaultValue=""
                />
              </Field>
            </>
          )}
          {modal.type === "leave" && (
            <>
              <Field
                label="بداية الإجازة"
                name="start_date"
                type="date"
                defaultValue={state.today}
                required
              />
              <Field
                label="نهاية الإجازة"
                name="end_date"
                type="date"
                defaultValue={state.today}
                required
              />
              <Field label="سبب الإجازة">
                <textarea name="reason" maxLength={500} required />
              </Field>
            </>
          )}
          {modal.type === "review" && (
            <>
              <p>
                {modal.record.employee_name} — {modal.record.start_date} إلى{" "}
                {modal.record.end_date}
              </p>
              <Field label="قرار الإجازة">
                <select name="status">
                  <option value="approved">اعتماد الإجازة</option>
                  <option value="rejected">رفض الإجازة (مع سبب)</option>
                </select>
              </Field>
              <Field label="ملاحظة مراجعة الإجازة">
                <textarea name="review_note" maxLength={500} />
              </Field>
            </>
          )}
        </FormModal>
      )}
    </>
  );
}
