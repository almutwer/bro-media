import React from "react";
import {
  LayoutDashboard,
  ClipboardList,
  Printer,
  Wallpaper,
  Warehouse,
  ReceiptText,
  Users,
  Package,
  Wallet,
  ContactRound,
  CalendarClock,
  ShieldCheck,
  Settings,
  ArrowUpLeft,
} from "lucide-react";
export const moduleIcons = {
  dashboard: LayoutDashboard,
  orders: ClipboardList,
  paper: Printer,
  banner: Wallpaper,
  inventory: Warehouse,
  sales: ReceiptText,
  customers: Users,
  catalog: Package,
  finance: Wallet,
  employees: ContactRound,
  attendance: CalendarClock,
  users: ShieldCheck,
  settings: Settings,
};
const number = (value) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(
    value || 0,
  );
export function ModuleGrid({ modules, navigate }) {
  return (
    <div className="module-grid">
      {modules.map((module, index) => {
        const Icon = moduleIcons[module.icon] || Package;
        return (
          <button
            key={module.id}
            className="module-tile"
            onClick={() => navigate(module.id)}
          >
            <span className={`module-icon module-color-${index % 6}`}>
              <Icon size={29} />
            </span>
            <strong>{module.title}</strong>
            <small>{module.description}</small>
            <span className="module-open">
              فتح الموديول <ArrowUpLeft size={16} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
export function Dashboard({ user, work, data, modules, navigate }) {
  const active = work.orders.filter(
    (o) => !["مكتمل", "ملغي"].includes(o.status),
  );
  const production = ["paper", "banner"].includes(user.role);
  const metrics = [
    ["طلبات العمل المفتوحة", active.length, "orders"],
    [
      "بانتظار الإنتاج",
      active.filter((o) => o.status === "بانتظار الإنتاج").length,
      "production",
    ],
    [
      "قيد التنفيذ",
      active.filter((o) => o.status === "قيد التنفيذ").length,
      "production",
    ],
    [
      "طلبات متوقفة / للمراجعة",
      active.filter((o) => ["متوقف", "يحتاج مراجعة"].includes(o.status)).length,
      "production",
    ],
    [
      "جاهزة للتسليم",
      active.filter((o) => o.status === "جاهز للتسليم").length,
      "orders",
    ],
    [
      "خامات عند حد التنبيه",
      work.materials.filter((m) => m.stock_milli <= m.reorder_milli).length,
      "inventory",
    ],
  ];
  // Financial data is never supplied to operator sessions by the server.
  if (data) {
    const documents = [
      ...data.orders.filter((o) => o.status !== "ملغي"),
      ...data.invoices.filter((i) => !i.order_id && i.status !== "void"),
    ];
    metrics.push([
      "مستحقات العملاء (ج.س)",
      documents.reduce(
        (sum, row) => sum + Math.max(0, row.total - row.paid),
        0,
      ),
      "finance",
    ]);
  }
  const destination = (id) =>
    id === "production" || (id === "orders" && production)
      ? production
        ? user.role
        : "apps"
      : id;
  return (
    <>
      <section className="dashboard-welcome">
        <div>
          <span className="module-eyebrow">مساحة العمل</span>
          <h2>أهلًا، {user.name}</h2>
          <p>
            {production
              ? "ملخص قسمك فقط؛ بيانات العملاء والأسعار غير متاحة لهذا الدور."
              : "تابع المحل من مكان واحد، ثم افتح الموديول المطلوب لتنفيذ العمل."}
          </p>
        </div>
        <button className="primary" onClick={() => navigate("apps")}>
          جميع تطبيقاتي
        </button>
      </section>
      <div className="module-metrics">
        {metrics.map(([label, value, target]) => (
          <button
            className="module-metric"
            key={label}
            onClick={() => navigate(destination(target))}
          >
            <span>{label}</span>
            <strong>{number(value)}</strong>
          </button>
        ))}
      </div>
      <div className="module-section-title">
        <h2>موديولاتك</h2>
        <p>تظهر الأقسام حسب دور حسابك؛ الإجراءات مقيدة على الخادم أيضًا.</p>
      </div>
      <ModuleGrid
        modules={modules.filter((m) => m.id !== "dashboard")}
        navigate={navigate}
      />
    </>
  );
}
