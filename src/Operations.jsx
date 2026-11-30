import { api } from "./api.js";
import { Field, Empty, Submit, FormModal } from "./WorkspaceUI.jsx";
import { roleNames, modulesForRole } from "../modules.js";
import { Dashboard, ModuleGrid, moduleIcons } from "./ModuleHome.jsx";
import EmployeesModule from "./Employees.jsx";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { Menu, LayoutGrid, LogOut, RefreshCw, Plus } from "lucide-react";
import { Dialog, SalesPage, InventoryPage } from "./Commerce.jsx";
import { toCSV } from "./csv.js";
const today = () => new Date().toISOString().slice(0, 10);
const money = (n) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n || 0);
const eventNames = {
  send: "إرسال للإنتاج",
  start: "بدء التنفيذ",
  block: "إيقاف الطلب",
  resume: "استئناف التنفيذ",
  review: "إعادة للمراجعة",
  finish: "انتهاء الطباعة",
  ready: "اكتمال التشطيب",
  deliver: "تسليم للعميل",
  cancel: "إلغاء الطلب",
};
const kindNames = {
  banner: "لافتات",
  paper: "طباعة ورقية",
  other: "أعمال أخرى",
  legacy: "طلب سابق",
};
const unit = (m) => (m.kind === "paper" ? "ورقة" : "متر طولي");
const key = () =>
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(20)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
const Status = ({ value }) => (
  <span
    className={`badge ${value === "جاهز للتسليم" || value === "مكتمل" ? "teal" : value === "متوقف" || value === "يحتاج مراجعة" ? "orange" : "blue"}`}
  >
    {value}
  </span>
);
export default function OperationsApp() {
  const [session, setSession] = useState(undefined),
    [error, setError] = useState("");
  const check = useCallback(
    () =>
      api("auth/session")
        .then(setSession)
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    check();
  }, [check]);
  if (error)
    return (
      <div className="auth-card">
        <p role="alert">{error}</p>
        <button
          className="primary"
          onClick={() => {
            setError("");
            check();
          }}
        >
          إعادة المحاولة
        </button>
      </div>
    );
  if (!session)
    return <div className="loading-screen">جارٍ الاتصال بالخادم المحلي…</div>;
  if (!session.user) return <Login setup={session.setup} done={check} />;
  return (
    <Workspace key={session.user.id} user={session.user} expired={check} />
  );
}
function Login({ setup: initialSetup, done }) {
  const [setup, setSetup] = useState(initialSetup);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <main className="auth-page">
      <section className="auth-card">
        <img src="/pro-media-logo.png" alt="برو ميديا" />
        <h1>{setup ? "إعداد مدير النظام" : "تسجيل الدخول"}</h1>
        <p>
          {setup
            ? "أنشئ حساب المدير أولًا، ثم أضف حسابًا لكل موظف من إدارة المستخدمين. لا توجد كلمات مرور افتراضية."
            : "استخدم حسابك لعرض شاشة العمل المخصصة لك."}
        </p>
        <form
          className="ops-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const b = Object.fromEntries(new FormData(e.currentTarget));
            setError("");
            setBusy(true);
            try {
              if (setup) {
                await api("auth/setup", b);
                setSetup(false);
              }
              await api("auth/login", b);
              await done();
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {setup && (
            <Field label="اسم المدير" name="name" required maxLength={100} />
          )}
          <Field
            label="اسم الدخول"
            name="username"
            dir="ltr"
            autoComplete="username"
            pattern="[A-Za-z0-9_.\-]{3,40}"
            minLength={3}
            maxLength={40}
            required
          />
          <Field
            label="كلمة المرور"
            name="password"
            type="password"
            autoComplete={setup ? "new-password" : "current-password"}
            minLength={10}
            maxLength={128}
            required
          />
          {setup && (
            <>
              <Field
                label="رمز الإعداد (عند الاتصال من جهاز آخر)"
                name="setup_token"
                autoComplete="off"
              />
              <p className="field-hint">
                الإعداد الأول من جهاز الخادم. للتهيئة عن بعد، استخدم الرمز
                الموجود في ملف data/setup-token.txt على الخادم. كلمة المرور 10
                أحرف على الأقل.
              </p>
            </>
          )}
          {error && (
            <p className="ops-error" role="alert">
              {error}
            </p>
          )}
          <Submit busy={busy} label={setup ? "إنشاء الحساب والدخول" : "دخول"} />
        </form>
      </section>
    </main>
  );
}
function Workspace({ user, expired }) {
  const production = ["banner", "paper"].includes(user.role),
    admin = user.role === "admin";
  const modules = user.modules || modulesForRole(user.role);
  const navigation = modules.map((m) => [m.id, m.title, moduleIcons[m.icon]]);
  const queue = (page) => ["paper", "banner"].includes(page);
  const [page, setPage] = useState("dashboard"),
    [drawer, setDrawer] = useState(false),
    [data, setData] = useState(null),
    [work, setWork] = useState(null),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [modal, setModal] = useState(null),
    [selected, setSelected] = useState(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const load = useCallback(async () => {
    try {
      const [w, d] = await Promise.all([
        api("workflow"),
        production ? Promise.resolve(null) : api("data"),
      ]);
      if (mounted.current) {
        setWork(w);
        setData(d);
        setError("");
      }
    } catch (e) {
      if (e.status === 401) expired();
      else if (mounted.current) setError(e.message);
    }
  }, [production, expired]);
  useEffect(() => {
    load();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const request = async (url, body, method = "POST") => {
    try {
      const r = await api(url, body, method);
      await load();
      return r;
    } catch (e) {
      if (e.status === 401) expired();
      throw e;
    }
  };
  const notify = setToast;
  const navigate = (id) => {
    if (
      id !== "apps" &&
      id !== "account" &&
      !modules.some((module) => module.id === id)
    )
      return;
    setPage(id);
    setDrawer(false);
    setSelected(null);
  };
  const exportCSV = (rows, name) => {
    const blob = new Blob([toCSV(rows)], { type: "text/csv;charset=utf-8" }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const logout = async () => {
    try {
      await api("auth/logout", {});
      expired();
    } catch (e) {
      setError(e.message);
    }
  };
  const title =
    page === "apps"
      ? "التطبيقات"
      : navigation.find((n) => n[0] === page)?.[1] || "حسابي";
  const current = work?.orders.find((o) => o.id === selected);
  return (
    <div className="app-shell ops-shell">
      {drawer && (
        <button
          className="sidebar-scrim"
          aria-label="إغلاق القائمة"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside className={`sidebar ${drawer ? "open" : ""}`}>
        <div className="brand">
          <img
            className="official-logo"
            src="/pro-media-logo.png"
            alt="برو ميديا"
          />
        </div>
        <p className="ops-role">{roleNames[user.role]}</p>
        <nav>
          <button
            className={`nav-item ${page === "apps" ? "active" : ""}`}
            onClick={() => navigate("apps")}
          >
            <LayoutGrid size={20} />
            <span>التطبيقات</span>
          </button>
          {navigation.map(([id, label, Icon]) => (
            <button
              key={id}
              className={`nav-item ${page === id ? "active" : ""}`}
              onClick={() => navigate(id)}
            >
              <Icon size={20} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="ops-user">
          <strong>{user.name}</strong>
          <button className="outline" onClick={() => navigate("account")}>
            حسابي
          </button>
          <button className="outline" onClick={logout}>
            <LogOut size={17} />
            خروج
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="فتح القائمة"
              onClick={() => setDrawer(!drawer)}
            >
              <Menu />
            </button>
            <button
              className="icon-button module-switcher"
              aria-label="فتح التطبيقات"
              onClick={() => navigate("apps")}
            >
              <LayoutGrid size={22} />
            </button>
            <strong>{title}</strong>
          </div>
          <button className="outline" onClick={load}>
            <RefreshCw size={16} />
            تحديث
          </button>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <h1>{title}</h1>
              <p>
                {page === "apps"
                  ? "مساحات عمل مستقلة وفق صلاحيات حسابك"
                  : modules.find((module) => module.id === page)?.description ||
                    "إدارة بيانات حسابك وكلمة المرور"}
              </p>
            </div>
          </div>
          {error && (
            <div className="ops-error" role="alert">
              {error}
              <button className="outline" onClick={load}>
                إعادة المحاولة
              </button>
            </div>
          )}
          {!work ? (
            <Empty>جارٍ تحميل البيانات…</Empty>
          ) : (
            <>
              {page === "dashboard" && (
                <Dashboard
                  user={user}
                  work={work}
                  data={data}
                  modules={modules}
                  navigate={navigate}
                />
              )}
              {page === "apps" && (
                <>
                  <p className="ops-note">
                    اختر موديولًا لفتح مساحة العمل الخاصة به. لا تظهر الموديولات
                    غير المسموحة لحسابك.
                  </p>
                  <ModuleGrid modules={modules} navigate={navigate} />
                </>
              )}
              {(page === "orders" || queue(page)) && (
                <>
                  {page === "orders" && (
                    <div className="ops-toolbar">
                      <button
                        className="primary"
                        onClick={() => setModal({ type: "order" })}
                      >
                        <Plus size={18} />
                        طلب جديد
                      </button>
                      <button
                        className="outline"
                        onClick={() => setModal({ type: "customer" })}
                      >
                        إضافة عميل
                      </button>
                    </div>
                  )}
                  <OrderList
                    key={page}
                    orders={
                      queue(page)
                        ? work.orders.filter((o) => o.kind === page)
                        : work.orders
                    }
                    production={queue(page)}
                    user={user}
                    select={setSelected}
                  />
                </>
              )}
              {page === "inventory" && (
                <RawInventory
                  work={work}
                  admin={admin}
                  data={data}
                  request={request}
                  notify={notify}
                  exportCSV={exportCSV}
                  open={setModal}
                />
              )}
              {page === "sales" && data && (
                <>
                  <p className="ops-note">
                    فواتير أوامر التشغيل تُصدر من تفاصيل الطلب. الفاتورة الجديدة
                    هنا للبيع المباشر فقط؛ لا تستخدمها لإعادة فوترة طلب موجود.
                    أصناف البيع الجاهزة تخصم عند البيع، وخامات الإنتاج تخصم في
                    شاشة الإنتاج.
                  </p>
                  <SalesPage
                    data={data}
                    request={request}
                    notify={notify}
                    exportCSV={exportCSV}
                  />
                </>
              )}
              {(page === "catalog" || page === "customers") && data && (
                <Catalog
                  key={page}
                  mode={page}
                  data={data}
                  admin={admin}
                  open={setModal}
                  request={request}
                  notify={notify}
                  exportCSV={exportCSV}
                />
              )}
              {((page === "employees" && admin) || page === "attendance") && (
                <EmployeesModule
                  key={page}
                  user={user}
                  view={page}
                  request={request}
                  notify={notify}
                />
              )}
              {page === "finance" && data && (
                <Finance data={data} open={setModal} />
              )}
              {page === "users" && admin && (
                <UsersPanel user={user} request={request} />
              )}
              {page === "settings" && admin && data && (
                <SettingsPanel data={data} request={request} />
              )}
              {page === "account" && (
                <Account request={request} expired={expired} user={user} />
              )}
            </>
          )}
          <footer className="main-footer">
            برو ميديا · يعمل عبر الخادم المحلي · تحديث تلقائي كل 8 ثوانٍ
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {modal && (
        <Editor
          modal={modal}
          close={() => setModal(null)}
          data={data}
          work={work}
          request={request}
          notify={notify}
        />
      )}
      {current && (
        <OrderDetails
          order={current}
          work={work}
          data={data}
          user={user}
          request={request}
          close={() => setSelected(null)}
          notify={notify}
          invoice={() => navigate("sales")}
        />
      )}
    </div>
  );
}
function OrderList({ orders, production, user, select }) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("active");
  const rows = orders.filter(
    (o) =>
      (!production ||
        !["جديد", "قيد التصميم", "مكتمل", "ملغي"].includes(o.status)) &&
      (status === "all" || !["مكتمل", "ملغي"].includes(o.status)) &&
      `${o.id} ${o.title} ${o.customer_name || ""}`.includes(query),
  );
  return (
    <section className="card">
      <div className="ops-toolbar">
        <Field
          label="بحث في الطلبات"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="رقم الطلب أو العنوان أو العميل"
        />
        <Field label="عرض الطلبات">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">غير المنتهية</option>
            <option value="all">كل الطلبات المتاحة</option>
          </select>
        </Field>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>الطلب</th>
              {!["banner", "paper"].includes(user.role) && <th>العميل</th>}
              <th>القسم</th>
              <th>الحالة</th>
              <th>الموعد</th>
              <th>المشغّل</th>
              <th>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td>
                  #{o.id}
                  <strong className="ops-block">{o.title}</strong>
                </td>
                {!["banner", "paper"].includes(user.role) && (
                  <td>{o.customer_name}</td>
                )}
                <td>{kindNames[o.kind]}</td>
                <td>
                  <Status value={o.status} />
                  {o.block_reason && (
                    <small className="ops-block">{o.block_reason}</small>
                  )}
                </td>
                <td>{o.due_date}</td>
                <td>{o.operator_name || "لم يُستلم"}</td>
                <td>
                  <button className="outline" onClick={() => select(o.id)}>
                    فتح الطلب #{o.id}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <Empty>لا توجد طلبات مطابقة</Empty>}
    </section>
  );
}
function OrderDetails({
  order: o,
  work,
  data,
  user,
  request,
  close,
  notify,
  invoice,
}) {
  const [form, setForm] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const production = ["admin", "banner", "paper"].includes(user.role),
    reception = ["admin", "reception"].includes(user.role),
    mine = user.role === "admin" || o.assigned_to === user.id;
  const perform = async (body) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request(`workflow/orders/${o.id}/action`, {
        ...body,
        version: o.version,
      });
      setForm(null);
      notify("تم تحديث أمر التشغيل");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const s = o.specs || {},
    movements = work.movements.filter((m) => m.order_id === o.id),
    events = work.events.filter((e) => e.order_id === o.id),
    linked = data?.invoices.find(
      (i) => i.order_id === o.id && i.status !== "void",
    );
  const action = (name, label, needNote = false) => (
    <button
      className="outline"
      disabled={busy}
      onClick={() =>
        needNote
          ? setForm({ type: "action", action: name, title: label })
          : perform({ action: name })
      }
    >
      {label}
    </button>
  );
  return (
    <Dialog
      title={`أمر تشغيل #${o.id} — ${o.title}`}
      close={close}
      wide
      busy={busy}
    >
      <div className="modal-body ops-detail">
        <div className="ops-toolbar">
          <Status value={o.status} />
          <span>
            {kindNames[o.kind]} · التسليم {o.due_date}
          </span>
        </div>
        {o.kind === "legacy" && (
          <p className="ops-note">
            طلب من النسخة السابقة. بياناته محفوظة؛ راجع مواصفاته من الملاحظات
            قبل إرساله. يتولى المدير تنفيذ الأعمال القديمة غير المصنفة.
          </p>
        )}
        {reception && (
          <p>
            <strong>العميل:</strong> {o.customer_name} · الإجمالي{" "}
            {money(o.total)} · المدفوع {money(o.paid)} · المتبقي{" "}
            {money(o.total - o.paid)} ج.س
          </p>
        )}
        <div className="ops-specs">
          <p>
            <strong>الملف:</strong> {s.file_ref || "راجع الملاحظات"}
          </p>
          {o.kind === "banner" && (
            <p>
              المقاس: {s.width_mm} × {s.height_mm} مم · النسخ: {s.copies} ·
              المساحة الصافية:{" "}
              {money((s.width_mm * s.height_mm * s.copies) / 1e6)} م² (ليست طول
              الاستهلاك)
            </p>
          )}
          {o.kind === "paper" && (
            <>
              <p>
                {s.pages} صفحة × {s.copies} نسخة ·{" "}
                {s.sides === 2 ? "وجهان" : "وجه واحد"} · {s.pages_per_side} صفحة
                في الوجه · {s.paper_description}
              </p>
              <p>
                <strong>
                  الاحتياج النظري: {money(s.expected_sheets)} ورقة داخلية
                </strong>{" "}
                — دون الغلاف والتالف. حساب طباعة عادية غير مطوية.
              </p>
            </>
          )}
          <p>التشطيب: {s.finishing ? "مطلوب قبل التسليم" : "غير مطلوب"}</p>
          {o.notes && <p>ملاحظات الاستقبال: {o.notes}</p>}
          {o.block_reason && (
            <p className="ops-error">
              سبب التوقف أو المراجعة: {o.block_reason}
            </p>
          )}
        </div>
        <div className="ops-toolbar">
          {reception &&
            ["جديد", "قيد التصميم", "يحتاج مراجعة"].includes(o.status) &&
            action("send", "إرسال إلى الإنتاج")}
          {production &&
            o.status === "بانتظار الإنتاج" &&
            action("start", "استلام وبدء التنفيذ")}
          {production && mine && o.status === "قيد التنفيذ" && (
            <>
              <button
                className="primary"
                onClick={() => setForm({ type: "consume" })}
              >
                تسجيل الكمية المستهلكة
              </button>
              {action("finish", "إنهاء الطباعة")}
              {action("block", "إيقاف الطلب", true)}
              {action("review", "إعادة للاستقبال للمراجعة", true)}
            </>
          )}
          {production &&
            mine &&
            o.status === "متوقف" &&
            action("resume", "استئناف التنفيذ")}
          {production && mine && o.status === "بانتظار التشطيب" && (
            <>
              {action("ready", "اكتمل التشطيب — جاهز للتسليم")}
              {action("block", "إيقاف الطلب", true)}
            </>
          )}
          {reception && !["ملغي"].includes(o.status) && (
            <>
              <button
                className="outline"
                onClick={() => setForm({ type: "payment" })}
              >
                تحديث المدفوع
              </button>
              <button
                className="outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await request("invoices", { order_id: o.id });
                    notify("الفاتورة مرتبطة بالطلب ولا تخصم خامات مرة أخرى");
                    invoice();
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {linked
                  ? `عرض الفاتورة ${linked.number}`
                  : "إصدار فاتورة الطلب"}
              </button>
            </>
          )}
          {reception &&
            o.status === "جاهز للتسليم" &&
            action("deliver", "تأكيد التسليم للعميل", o.paid < o.total)}
          {reception &&
            !["مكتمل", "ملغي"].includes(o.status) &&
            action("cancel", "إلغاء الطلب", true)}
        </div>
        {error && (
          <p role="alert" className="ops-error">
            {error}
          </p>
        )}
        <h3>استهلاك الخامات الفعلي</h3>
        <p className="field-hint">
          المستهلك يشمل التالف المسجل ضمنه. إلغاء الطلب لا يعيد الخامة
          المستهلكة.
        </p>
        {movements.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>الخامة</th>
                  <th>المستهلك</th>
                  <th>التالف ضمنه</th>
                  <th>الموظف / السبب</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td>
                      {m.code} — {m.material_name}
                    </td>
                    <td>
                      {money(-m.delta_milli / 1000)}{" "}
                      {m.kind === "paper" ? "ورقة" : "متر طولي"}
                    </td>
                    <td>{money(m.waste_milli / 1000)}</td>
                    <td>
                      {m.user_name} · {m.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>لم يسجّل استهلاك بعد</Empty>
        )}
        <h3>سجل الطلب</h3>
        <ul className="ops-events">
          {events.map((e) => (
            <li key={e.id}>
              {e.created_at.replace("T", " ").slice(0, 19)} · {e.user_name} ·{" "}
              {eventNames[e.action] || e.action} {e.note}
            </li>
          ))}
        </ul>
      </div>
      <div className="modal-footer">
        <button className="outline" onClick={close}>
          إغلاق
        </button>
      </div>
      {form?.type === "consume" && (
        <Consumption
          order={o}
          materials={work.materials}
          request={request}
          close={() => setForm(null)}
          notify={notify}
        />
      )}
      {form?.type === "action" && (
        <FormModal
          title={form.title}
          close={() => setForm(null)}
          save={async (b) => {
            await request(`workflow/orders/${o.id}/action`, {
              ...b,
              action: form.action,
              version: o.version,
            });
            notify("تم تحديث أمر التشغيل");
          }}
        >
          <Field
            label={
              form.action === "deliver"
                ? "سبب الموافقة على التسليم الآجل"
                : "السبب / الملاحظة"
            }
            name="note"
            required
            maxLength={1000}
          />
          <p className="ops-note">
            الإلغاء لا يعيد الخامات. إذا تغيرت مواصفات الملف أضف ملاحظة
            للمراجعة؛ ألغِ الطلب وأنشئ بديله عند تغيير السعر أو المقاسات.
          </p>
        </FormModal>
      )}
      {form?.type === "payment" && (
        <FormModal
          title="تحديث إجمالي المدفوع"
          close={() => setForm(null)}
          save={(b) =>
            request(
              `workflow/orders/${o.id}/payment`,
              { ...b, version: o.version },
              "PATCH",
            )
          }
        >
          <Field
            label="إجمالي المدفوع بعد التحصيل أو الرد"
            name="paid"
            type="number"
            min="0"
            max={o.total}
            step="0.01"
            defaultValue={o.paid}
            required
          />
          <p>
            هذا إجمالي تراكمي، وليس قيمة الدفعة الجديدة. يتزامن مع فاتورة الطلب
            إن وجدت.
          </p>
        </FormModal>
      )}
    </Dialog>
  );
}
function Consumption({ order: o, materials, request, close, notify }) {
  const [id] = useState(key),
    [materialId, setMaterialId] = useState("");
  const choices = materials.filter((m) =>
      o.kind === "paper"
        ? m.kind === "paper"
        : o.kind === "banner"
          ? m.kind === "roll"
          : true,
    ),
    m = choices.find((m) => m.id === Number(materialId));
  return (
    <FormModal
      title="تسجيل الكمية المستهلكة"
      close={close}
      save={async (b) => {
        await request(`workflow/orders/${o.id}/consumption`, {
          ...b,
          request_id: id,
        });
        notify("تم خصم المستهلك وتسجيل حركة الخامة");
      }}
    >
      <Field label="الخامة المستخدمة">
        <select
          name="material_id"
          value={materialId}
          onChange={(e) => setMaterialId(e.target.value)}
          required
        >
          <option value="">اختر الرول أو الورق</option>
          {choices.map((m) => (
            <option key={m.id} value={m.id}>
              {m.code} — {m.name} — عرض {m.width_mm} مم — المتاح{" "}
              {money(m.stock_milli / 1000)} {unit(m)}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label={`إجمالي ما تم استهلاكه ${m ? `(${unit(m)})` : ""}`}
        name="quantity"
        type="number"
        min={m?.kind === "paper" ? 1 : 0.001}
        step={m?.kind === "paper" ? 1 : 0.001}
        required
      />
      <Field
        label="التالف ضمن المستهلك (ليس كمية إضافية)"
        name="waste"
        type="number"
        min="0"
        step={m?.kind === "paper" ? 1 : 0.001}
        defaultValue="0"
      />
      <Field
        label="سبب التالف أو ملاحظة إعادة الطباعة"
        name="reason"
        maxLength={1000}
      />
      <p className="ops-note">
        اكتب ما استهلكته فقط، وليس المتبقي. الغلاف إن كان بخامة مختلفة يسجّل
        بحركة استهلاك أخرى. لا تضغط إنهاء الطباعة إلا بعد تسجيل جميع الخامات.
      </p>
    </FormModal>
  );
}
function RawInventory({ work, admin, data, request, notify, exportCSV, open }) {
  const [tab, setTab] = useState("raw");
  return (
    <>
      <div className="pill-tabs ops-toolbar">
        <button
          className={tab === "raw" ? "active" : ""}
          onClick={() => setTab("raw")}
        >
          خامات الإنتاج
        </button>
        {admin && (
          <button
            className={tab === "goods" ? "active" : ""}
            onClick={() => setTab("goods")}
          >
            أصناف البيع الجاهزة
          </button>
        )}
        <button
          className={tab === "ledger" ? "active" : ""}
          onClick={() => setTab("ledger")}
        >
          حركات الخامات
        </button>
      </div>
      {tab === "goods" && admin && (
        <>
          <p className="ops-note">
            هذه أصناف جاهزة تخصم بالفاتورة، وليست ورقًا أو رولات مستخدمة في
            الإنتاج. المخزون القديم محفوظ هنا دون تحويل تلقائي.
          </p>
          <InventoryPage
            data={data}
            request={request}
            notify={notify}
            exportCSV={exportCSV}
          />
        </>
      )}
      {tab === "raw" && (
        <section className="card">
          <div className="ops-toolbar">
            <h2>الورق والرولات</h2>
            {admin && (
              <button
                className="primary"
                onClick={() => open({ type: "material" })}
              >
                إضافة خامة / رول
              </button>
            )}
          </div>
          <p className="ops-note">
            كل رول برمز مستقل وعرض وطول متبقٍ. الورق رصيد أوراق لكل نوع ومقاس
            ووزن. لا يحتاج إرجاع نفس الرول لحركة مخزون جديدة.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>الرمز والخامة</th>
                  <th>النوع والمقاس</th>
                  <th>الرصيد المتاح</th>
                  <th>تنبيه</th>
                  {admin && <th>الإجراء</th>}
                </tr>
              </thead>
              <tbody>
                {work.materials.map((m) => (
                  <tr key={m.id}>
                    <td>
                      {m.code}
                      <strong className="ops-block">{m.name}</strong>
                    </td>
                    <td>
                      {m.kind === "roll"
                        ? `رول — عرض ${m.width_mm} مم`
                        : `ورق ${m.width_mm}×${m.height_mm} مم — ${m.grammage} جرام`}
                    </td>
                    <td>
                      {money(m.stock_milli / 1000)} {unit(m)}
                    </td>
                    <td>
                      {m.stock_milli <= m.reorder_milli ? "رصيد منخفض" : "—"}
                    </td>
                    {admin && (
                      <td>
                        <button
                          className="outline"
                          onClick={() =>
                            open({ type: "materialMove", material: m })
                          }
                        >
                          وارد / تسوية
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!work.materials.length && (
            <Empty>
              أضف الورق والرولات الفعلية بعد الجرد. لم ننقل أصناف البيع إلى
              خامات تلقائيًا لتجنب ازدواج الرصيد.
            </Empty>
          )}
        </section>
      )}
      {tab === "ledger" && (
        <section className="card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الخامة</th>
                  <th>الحركة</th>
                  <th>الرصيد بعدها</th>
                  <th>الطلب / الموظف / السبب</th>
                </tr>
              </thead>
              <tbody>
                {work.movements.map((m) => (
                  <tr key={m.id}>
                    <td>{m.created_at.slice(0, 16).replace("T", " ")}</td>
                    <td>
                      {m.code} — {m.material_name}
                    </td>
                    <td dir="ltr">{money(m.delta_milli / 1000)}</td>
                    <td>{money(m.balance_milli / 1000)}</td>
                    <td>
                      {m.order_id ? `#${m.order_id} · ` : ""}
                      {m.user_name} · {m.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!work.movements.length && <Empty />}
        </section>
      )}
    </>
  );
}
function Catalog({ data, admin, open, mode, request, notify, exportCSV }) {
  const tab = mode === "customers" ? "customers" : "products";
  const [goods, setGoods] = useState(false);
  if (goods && admin)
    return (
      <>
        <button className="outline" onClick={() => setGoods(false)}>
          العودة إلى دليل الخدمات والمنتجات
        </button>
        <InventoryPage
          data={data}
          request={request}
          notify={notify}
          exportCSV={exportCSV}
        />
      </>
    );
  return (
    <>
      <div className="ops-toolbar">
        {tab === "customers" && (
          <button
            className="primary"
            onClick={() => open({ type: "customer" })}
          >
            إضافة عميل
          </button>
        )}
        {tab === "products" && admin && (
          <button className="outline" onClick={() => setGoods(true)}>
            إدارة المنتجات الجاهزة
          </button>
        )}
        {tab === "products" && admin && (
          <button className="primary" onClick={() => open({ type: "product" })}>
            إضافة خدمة
          </button>
        )}
      </div>
      <section className="card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>{tab === "customers" ? "الشركة" : "التصنيف"}</th>
                <th>{tab === "customers" ? "الهاتف" : "السعر / الوحدة"}</th>
              </tr>
            </thead>
            <tbody>
              {(tab === "customers" ? data.customers : data.products).map(
                (x) => (
                  <tr key={x.id}>
                    <td>{x.name}</td>
                    <td>{tab === "customers" ? x.company : x.category}</td>
                    <td>
                      {tab === "customers"
                        ? x.phone
                        : `${money(x.price)} ج.س / ${x.unit}${x.stock_tracked ? " — صنف بيع جاهز" : ""}`}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
function Finance({ data, open }) {
  const records = [
    ...data.orders
      .filter((o) => o.status !== "ملغي")
      .map((o) => ({ ...o, ref: `طلب #${o.id}` })),
    ...data.invoices
      .filter((i) => i.status !== "void" && !i.order_id)
      .map((i) => ({ ...i, ref: i.number, customer_name: i.customer.name })),
  ];
  const total = records.reduce((s, x) => s + x.total, 0),
    paid = records.reduce((s, x) => s + x.paid, 0),
    expense = data.expenses.reduce((s, x) => s + x.amount, 0);
  return (
    <>
      <div className="ops-metrics">
        {[
          ["قيمة الأعمال", total],
          ["المحصّل", paid],
          ["المستحقات", total - paid],
          ["المصروفات", expense],
          ["صافي التحصيل بعد المصروفات", paid - expense],
        ].map(([label, value]) => (
          <div className="card" key={label}>
            <p>{label}</p>
            <strong>{money(value)} ج.س</strong>
          </div>
        ))}
      </div>
      <p className="ops-note">
        إجماليات كل الفترات، وليست أرباحًا محاسبية. الطلب وفاتورته المرتبطة
        يحتسبان مرة واحدة فقط. المدفوع إجمالي تراكمي ولا يمثل دفتر حركة قبض
        يومي.
      </p>
      <section className="card">
        <div className="ops-toolbar">
          <h2>المستحقات</h2>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>المرجع</th>
                <th>العميل</th>
                <th>المتبقي</th>
              </tr>
            </thead>
            <tbody>
              {records
                .filter((x) => x.total > x.paid)
                .map((x) => (
                  <tr key={x.ref}>
                    <td>{x.ref}</td>
                    <td>{x.customer_name}</td>
                    <td>{money(x.total - x.paid)} ج.س</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <div className="ops-toolbar">
          <h2>المصروفات</h2>
          <button className="primary" onClick={() => open({ type: "expense" })}>
            إضافة مصروف
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>الوصف</th>
                <th>المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {data.expenses.map((x) => (
                <tr key={x.id}>
                  <td>{x.date}</td>
                  <td>{x.title}</td>
                  <td>{money(x.amount)} ج.س</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
function QuantityFields({ kind, label = "الكمية" }) {
  const [mode, setMode] = useState("units");
  return (
    <>
      {kind === "paper" && (
        <Field label="وحدة إدخال الورق">
          <select
            name="quantity_mode"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="units">ورقة</option>
            <option value="packs">رزمة</option>
          </select>
        </Field>
      )}
      {kind === "paper" && mode === "packs" ? (
        <div className="ops-form-grid">
          <Field
            label="عدد الرزم"
            name="packs"
            type="number"
            min="1"
            step="1"
            required
          />
          <Field
            label="عدد الأوراق في الرزمة"
            name="pack_size"
            type="number"
            min="1"
            step="1"
            defaultValue="500"
            required
          />
        </div>
      ) : (
        <Field
          label={label}
          name="quantity"
          type="number"
          min="0"
          step={kind === "paper" ? 1 : 0.001}
          required
        />
      )}
    </>
  );
}
function Editor({ modal, close, data, work, request, notify }) {
  const [kind, setKind] = useState("banner"),
    [materialKind, setMaterialKind] = useState("roll"),
    [paper, setPaper] = useState({
      pages: 67,
      copies: 1,
      sides: 2,
      pages_per_side: 1,
    });
  const [requestId] = useState(key);
  const t = modal.type;
  const titles = {
    order: "طلب جديد",
    customer: "إضافة عميل",
    product: "إضافة خدمة",
    expense: "إضافة مصروف",
    material: "إضافة خامة / رول",
    materialMove: "وارد / تسوية خامة",
  };
  const save = async (b) => {
    if (t === "order") {
      const specs = {
        file_ref: b.file_ref,
        copies: b.copies,
        finishing: b.finishing === "on",
        width_mm: b.width_mm,
        height_mm: b.height_mm,
        pages: b.pages,
        sides: b.sides,
        pages_per_side: b.pages_per_side,
        paper_description: b.paper_description,
      };
      await request("workflow/orders", {
        ...b,
        request_id: requestId,
        kind,
        specs,
      });
    } else if (t === "material")
      await request("workflow/materials", { ...b, kind: materialKind });
    else if (t === "materialMove")
      await request(`workflow/materials/${modal.material.id}/movements`, {
        ...b,
        request_id: requestId,
      });
    else
      await request(
        { customer: "customers", product: "products", expense: "expenses" }[t],
        b,
      );
    notify("تم حفظ البيانات");
  };
  return (
    <FormModal title={titles[t]} close={close} save={save} wide={t === "order"}>
      {t === "order" && (
        <>
          <div className="ops-form-grid">
            <Field label="العميل">
              <select name="customer_id" required defaultValue="">
                <option value="" disabled>
                  اختر العميل
                </option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="الخدمة">
              <select name="product_id" required defaultValue="">
                <option value="" disabled>
                  اختر خدمة غير مخزنية
                </option>
                {data.products
                  .filter((p) => !p.stock_tracked)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {money(p.price)} ج.س
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          {(!data.customers.length ||
            !data.products.some((p) => !p.stock_tracked)) && (
            <p className="ops-error">
              أضف عميلًا وخدمة من «العملاء والخدمات» أولًا. إضافة الخدمات للمدير.
            </p>
          )}
          <Field label="عنوان الطلب" name="title" required maxLength={1000} />
          <Field label="قسم الإنتاج">
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="banner">لافتات</option>
              <option value="paper">طباعة ورقية</option>
              <option value="other">أعمال أخرى — ينفذها المدير</option>
            </select>
          </Field>
          <div className="ops-form-grid">
            <Field
              label="عدد نسخ العمل"
              name="copies"
              type="number"
              min="1"
              max="100000"
              step="1"
              value={paper.copies}
              onChange={(e) => setPaper({ ...paper, copies: e.target.value })}
              required
            />
            {kind === "banner" && (
              <>
                <Field
                  label="عرض اللافتة (مم)"
                  name="width_mm"
                  type="number"
                  min="1"
                  required
                />
                <Field
                  label="طول اللافتة (مم)"
                  name="height_mm"
                  type="number"
                  min="1"
                  required
                />
              </>
            )}
            {kind === "paper" && (
              <>
                <Field
                  label="عدد صفحات النسخة"
                  name="pages"
                  type="number"
                  min="1"
                  max="100000"
                  value={paper.pages}
                  onChange={(e) =>
                    setPaper({ ...paper, pages: e.target.value })
                  }
                  required
                />
                <Field label="أوجه الطباعة">
                  <select
                    name="sides"
                    value={paper.sides}
                    onChange={(e) =>
                      setPaper({ ...paper, sides: e.target.value })
                    }
                  >
                    <option value="1">وجه واحد</option>
                    <option value="2">وجهان</option>
                  </select>
                </Field>
                <Field label="صفحات الكتاب في كل وجه من الورقة">
                  <select
                    name="pages_per_side"
                    value={paper.pages_per_side}
                    onChange={(e) =>
                      setPaper({ ...paper, pages_per_side: e.target.value })
                    }
                  >
                    <option value="1">صفحة واحدة</option>
                    <option value="2">صفحتان</option>
                    <option value="4">4 صفحات</option>
                  </select>
                </Field>
              </>
            )}
          </div>
          {kind === "paper" && (
            <>
              <Field
                label="نوع الورق والمقاس والوزن والألوان"
                name="paper_description"
                placeholder="مثل: A4، 80 جرام، أبيض وأسود، المقاس النهائي A4"
                required
              />
              <p className="ops-note">
                المتوقع:{" "}
                {money(
                  Math.ceil(
                    Number(paper.pages) /
                      (Number(paper.sides) * Number(paper.pages_per_side)),
                  ) * Number(paper.copies),
                )}{" "}
                ورقة داخلية. لكل نسخة تقريب مستقل لأعلى. هذا حساب طباعة عادية
                غير مطوية؛ الغلاف يسجّل منفصلًا.
              </p>
            </>
          )}
          <Field
            label="مرجع ملف الطباعة أو تعليمات استلامه"
            name="file_ref"
            placeholder="اسم الملف ومجلده المشترك أو تعليمات الاستلام"
            required
          />
          <p className="field-hint">
            لا يُرفع الملف في هذه النسخة؛ استخدم مجلدًا مشتركًا على الشبكة ومرجعًا
            واضحًا، ولا تعتمد على مسار موجود بجهاز الاستقبال وحده.
          </p>
          <Field label="ملاحظات الإنتاج">
            <textarea name="notes" maxLength={1000} />
          </Field>
          <label className="ops-check">
            <input name="finishing" type="checkbox" />
            يحتاج تشطيبًا / تجليدًا قبل التسليم
          </label>
          <div className="ops-form-grid">
            <Field
              label="كمية البيع"
              name="quantity"
              type="number"
              min="1"
              step="1"
              defaultValue="1"
              required
            />
            <Field
              label="سعر وحدة البيع المتفق عليه (ج.س)"
              name="unit_price"
              type="number"
              min="0"
              step="0.01"
              required
            />
            <Field
              label="المدفوع مقدمًا (ج.س)"
              name="paid"
              type="number"
              min="0"
              step="0.01"
              defaultValue="0"
              required
            />
            <Field
              label="موعد التسليم"
              name="due_date"
              type="date"
              defaultValue={today()}
              required
            />
          </div>
          <p className="field-hint">
            كمية البيع للتسعير فقط، وليست عدد الأوراق أو طول الرول. احفظ الطلب
            ثم أرسله للإنتاج بعد مراجعة الملف والمواصفات.
          </p>
        </>
      )}
      {t === "customer" && (
        <>
          <Field label="اسم العميل" name="name" required />
          <Field label="اسم الشركة" name="company" />
          <Field label="رقم الهاتف" name="phone" />
          <Field label="البريد الإلكتروني" name="email" type="email" />
        </>
      )}
      {t === "product" && (
        <>
          <Field label="اسم الخدمة" name="name" required />
          <Field
            label="التصنيف"
            name="category"
            defaultValue="طباعة"
            required
          />
          <Field
            label="سعر الوحدة الافتراضي"
            name="price"
            type="number"
            min="0"
            step="0.01"
            required
          />
          <Field label="وحدة البيع" name="unit" defaultValue="طلب" required />
          <Field label="الوصف" name="description" />
        </>
      )}
      {t === "expense" && (
        <>
          <Field label="وصف المصروف" name="title" required />
          <Field
            label="المبلغ"
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
          />
          <Field
            label="التاريخ"
            name="date"
            type="date"
            defaultValue={today()}
            required
          />
          <Field
            label="التصنيف"
            name="category"
            defaultValue="تشغيل"
            required
          />
        </>
      )}
      {t === "material" && (
        <>
          <Field label="نوع الخامة">
            <select
              value={materialKind}
              onChange={(e) => setMaterialKind(e.target.value)}
            >
              <option value="roll">رول مستقل</option>
              <option value="paper">ورق</option>
            </select>
          </Field>
          <Field
            label="رمز الرول / الخامة"
            name="code"
            placeholder="رقم فريد يكتب على ملصق الخامة"
            required
          />
          <Field label="اسم الخامة" name="name" required />
          <Field
            label="العرض بالملليمتر"
            name="width_mm"
            type="number"
            min="1"
            step="1"
            required
          />
          {materialKind === "paper" && (
            <>
              <Field
                label="طول الورقة بالملليمتر"
                name="height_mm"
                type="number"
                min="1"
                step="1"
                required
              />
              <Field
                label="وزن الورق بالجرام"
                name="grammage"
                type="number"
                min="1"
                max="2000"
                step="1"
                required
              />
            </>
          )}
          <QuantityFields
            key={materialKind}
            kind={materialKind}
            label={
              materialKind === "paper"
                ? "الرصيد الافتتاحي بالأوراق"
                : "الطول الموجود في الرول بالمتر"
            }
          />
          <Field
            label="حد تنبيه الرصيد"
            name="reorder_level"
            type="number"
            min="0"
            step={materialKind === "paper" ? 1 : 0.001}
            defaultValue="0"
          />
          <p className="field-hint">
            الورق يسجّل بالأوراق: 5 رزم × 500 ورقة = 2500 ورقة. الرول الجديد يسجل
            برمز جديد، ولا يضاف طول رول جديد إلى رول سابق. القطع المفيدة
            المنفصلة تسجل برمز ومقاس مستقلين.
          </p>
        </>
      )}
      {t === "materialMove" && (
        <>
          <p>
            {modal.material.code} — {modal.material.name} · الوحدة:{" "}
            {unit(modal.material)}
          </p>
          <Field label="نوع الحركة">
            <select name="type">
              <option value="in">وارد / زيادة رصيد</option>
              <option value="out">تسوية نقص / تالف خارج الطلبات</option>
            </select>
          </Field>
          <QuantityFields kind={modal.material.kind} label="الكمية" />
          <Field label="سبب الحركة" name="reason" required />
          <p className="ops-note">
            استهلاك الطلبات يسجّل من شاشة الإنتاج حتى يرتبط بالطلب. لا تخلط رولًا
            جديدًا مع الرول الحالي.
          </p>
        </>
      )}
    </FormModal>
  );
}
function UsersPanel({ user, request }) {
  const [users, setUsers] = useState([]),
    [modal, setModal] = useState(null),
    [error, setError] = useState("");
  const load = () =>
    api("users")
      .then(setUsers)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <p className="ops-note">
        المدير: كل الأقسام. الاستقبال: الطلبات والعملاء والفوترة والتحصيل
        والتقارير، والمخزون للقراءة. مشغّل اللافتات أو الورق: إنتاج قسمه واستهلاك
        خاماته دون الأسعار أو بيانات العملاء. تعطيل الحساب أو تغيير صلاحيته ينهي
        جلساته. الموديولات مرتبطة بالدور المختار؛ مسؤول الورق لا يرى موديول
        ماكينة اللافتات والعكس. ملفات الحضور والموظفين مستقلة عن حساب الدخول.
      </p>
      <div className="ops-toolbar">
        <button className="primary" onClick={() => setModal({})}>
          إضافة مستخدم
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <section className="card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>الموظف</th>
                <th>اسم الدخول</th>
                <th>الصلاحية</th>
                <th>الموديولات المسموحة</th>
                <th>الحالة</th>
                <th>تعديل</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.username}</td>
                  <td>{roleNames[u.role]}</td>
                  <td>
                    <div className="module-permission-list">
                      {modulesForRole(u.role).map((m) => (
                        <span className="badge blue" key={m.id}>
                          {m.title}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>{u.active ? "نشط" : "معطل"}</td>
                  <td>
                    {u.id !== user.id && (
                      <button className="outline" onClick={() => setModal(u)}>
                        تعديل الصلاحيات
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {modal && (
        <FormModal
          title={modal.id ? "تعديل المستخدم" : "إضافة مستخدم"}
          close={() => setModal(null)}
          save={async (b) => {
            await request(
              modal.id ? `users/${modal.id}` : "users",
              b,
              modal.id ? "PATCH" : "POST",
            );
            await load();
          }}
        >
          {!modal.id && (
            <>
              <Field label="اسم الموظف" name="name" required />
              <Field
                label="اسم الدخول"
                name="username"
                dir="ltr"
                pattern="[A-Za-z0-9_.\-]{3,40}"
                minLength={3}
                maxLength={40}
                required
              />
            </>
          )}
          <Field
            label={
              modal.id
                ? "كلمة مرور بديلة (اتركها فارغة دون تغيير)"
                : "كلمة المرور"
            }
            name="password"
            type="password"
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            required={!modal.id}
          />
          <Field label="الصلاحية">
            <select name="role" defaultValue={modal.role || "reception"}>
              {Object.entries(roleNames).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {modal.id && (
            <Field label="حالة الحساب">
              <select name="active" defaultValue={modal.active}>
                <option value="1">نشط</option>
                <option value="0">معطل</option>
              </select>
            </Field>
          )}
        </FormModal>
      )}
    </>
  );
}
function SettingsPanel({ data, request }) {
  const [network, setNetwork] = useState(null),
    [modal, setModal] = useState(false),
    [audit, setAudit] = useState([]);
  useEffect(() => {
    api("network")
      .then(setNetwork)
      .catch(() => {});
    api("audit")
      .then(setAudit)
      .catch(() => {});
  }, []);
  return (
    <>
      <section className="card ops-settings">
        <h2>بيانات الشركة وترويسة الفواتير</h2>
        <p>
          {data.settings.company} · {data.settings.phone} ·{" "}
          {data.settings.address}
        </p>
        <button className="outline" onClick={() => setModal(true)}>
          تعديل بيانات الشركة
        </button>
      </section>
      <section className="card ops-settings">
        <h2>الاتصال المحلي والنسخ الاحتياطي</h2>
        <p>
          افتح نفس الخادم من الأجهزة الأخرى وسجّل بحساب الموظف، لا تشغّل قاعدة
          مستقلة لكل جهاز.
        </p>
        {network?.addresses.map((a) => (
          <p key={a}>
            <a href={a} dir="ltr">
              {a}
            </a>
          </p>
        ))}
        <a className="primary ops-download" href="/api/backup">
          تنزيل نسخة SQLite احتياطية
        </a>
        <p className="field-hint">
          النسخة تحتوي بيانات المحل وحسابات الدخول المجزأة؛ احفظها في مكان آمن.
          الاتصال HTTP على الشبكة غير مشفر، لذا استخدم شبكة موثوقة أو إعداد
          HTTPS محليًا.
        </p>
      </section>
      <section className="card ops-settings">
        <h2>سجل العمليات (آخر 500)</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>الوقت</th>
                <th>الموظف</th>
                <th>العملية</th>
                <th>المرجع</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id}>
                  <td>{a.created_at.slice(0, 19).replace("T", " ")}</td>
                  <td>{a.user_name}</td>
                  <td>{a.action}</td>
                  <td>
                    {a.entity} #{a.entity_id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {modal && (
        <FormModal
          title="بيانات الشركة"
          close={() => setModal(false)}
          save={(b) => request("settings", b, "PUT")}
        >
          {[
            ["company", "اسم الشركة"],
            ["tagline", "وصف الشركة"],
            ["address", "العنوان"],
            ["phone", "الهاتف"],
            ["invoice_footer", "تذييل الفاتورة"],
          ].map(([name, label]) => (
            <Field
              key={name}
              label={label}
              name={name}
              defaultValue={data.settings[name]}
              required={name === "company"}
            />
          ))}
        </FormModal>
      )}
    </>
  );
}
function Account({ user, request, expired }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section className="card ops-settings">
      <h2>
        {user.name} — {roleNames[user.role]}
      </h2>
      <form
        className="ops-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await request(
              "auth/password",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
            expired();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field
          label="كلمة المرور الحالية"
          name="current_password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Field
          label="كلمة المرور الجديدة"
          name="password"
          type="password"
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          required
        />
        <p>تغيير كلمة المرور ينهي جميع جلسات هذا الحساب.</p>
        {error && <p role="alert">{error}</p>}
        <Submit busy={busy} label="تغيير كلمة المرور" />
      </form>
    </section>
  );
}
