import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  Users,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  HelpCircle,
  Search,
  Bell,
  ChevronLeft,
  ChevronDown,
  ArrowUpLeft,
  ArrowDownLeft,
  ArrowLeft,
  Plus,
  ArrowUpRight,
  MoreHorizontal,
  Download,
  SlidersHorizontal,
  X,
  Check,
  CheckCheck,
  Circle,
  Clock3,
  CalendarDays,
  Sparkles,
  Printer,
  Palette,
  Megaphone,
  Camera,
  Monitor,
  Menu,
  LogOut,
  CheckCircle2,
  CircleDollarSign,
  TrendingUp,
  FileText,
  Wifi,
  HardDrive,
  RefreshCw,
  Eye,
  Layers,
  ExternalLink,
  Building2,
  ReceiptText,
  Warehouse,
} from "lucide-react";
import "@fontsource/noto-sans-arabic/arabic-400.css";
import "@fontsource/noto-sans-arabic/latin-400.css";
import "@fontsource/noto-sans-arabic/arabic-500.css";
import "@fontsource/noto-sans-arabic/latin-500.css";
import "@fontsource/noto-sans-arabic/arabic-600.css";
import "@fontsource/noto-sans-arabic/latin-600.css";
import "@fontsource/noto-sans-arabic/arabic-700.css";
import "@fontsource/noto-sans-arabic/latin-700.css";
import "./styles.css";
import { toCSV } from "./csv.js";
import { SalesPage, InventoryPage } from "./Commerce.jsx";
import "./commerce.css";
import "./typography.css";

const nav = [
  { id: "dashboard", label: "لوحة التحكم", icon: LayoutDashboard },
  { id: "sales", label: "المبيعات والفواتير", icon: ReceiptText },
  { id: "inventory", label: "المخزون", icon: Warehouse },
  { id: "orders", label: "الطلبات والمشاريع", icon: ClipboardList },
  { id: "products", label: "المنتجات والخدمات", icon: Package },
  { id: "customers", label: "العملاء", icon: Users },
  { id: "finances", label: "الحسابات المالية", icon: Wallet },
  { id: "reports", label: "التقارير والإحصائيات", icon: ChartNoAxesCombined },
];
const statusList = [
  "جديد",
  "قيد التصميم",
  "قيد التنفيذ",
  "جاهز للتسليم",
  "مكتمل",
  "ملغي",
];
const statusClass = {
  جديد: "blue",
  "قيد التصميم": "purple",
  "قيد التنفيذ": "orange",
  "جاهز للتسليم": "teal",
  مكتمل: "green",
  ملغي: "gray",
};
const money = (v) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(v || 0);
const shortDate = (v) =>
  new Date(v + "T12:00:00").toLocaleDateString("ar-EG", {
    day: "numeric",
    month: "short",
  });
const isoToday = () => new Date().toISOString().slice(0, 10);
const categoryIcons = {
  طباعة: Printer,
  تصميم: Palette,
  تسويق: Megaphone,
  تصوير: Camera,
  إعلانات: Monitor,
};
const Avatar = ({ name = "", color = "green", small = false }) => (
  <span className={`avatar ${color} ${small ? "small" : ""}`}>
    {name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0])
      .join("")}
  </span>
);
const Badge = ({ status }) => (
  <span className={`badge ${statusClass[status] || "gray"}`}>
    <i />
    {status}
  </span>
);
function App() {
  const [data, setData] = useState(null),
    [page, setPage] = useState("dashboard"),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState(""),
    [error, setError] = useState(""),
    [mobile, setMobile] = useState(false),
    [notices, setNotices] = useState(false),
    [period, setPeriod] = useState("month"),
    [filter, setFilter] = useState("الكل"),
    [network, setNetwork] = useState(null);
  const load = async () => {
    try {
      const r = await fetch("/api/data");
      if (!r.ok) throw new Error("تعذّر تحميل البيانات");
      setData(await r.json());
      setError("");
    } catch (e) {
      setError(
        "تعذر الاتصال بالخادم المحلي. تأكد من تشغيل النظام ثم أعد المحاولة.",
      );
    }
  };
  useEffect(() => {
    load();
    fetch("/api/network")
      .then((r) => r.json())
      .then(setNetwork)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 4000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document
          .querySelector('[aria-label="بحث في الطلبات والعملاء"]')
          ?.focus();
      }
      if (e.key === "Escape") {
        setModal(null);
        setNotices(false);
        setMobile(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  const navigate = (id) => {
    setPage(id);
    setQuery("");
    setSearch("");
    setFilter("الكل");
    setMobile(false);
    setNotices(false);
  };
  const request = async (url, body, method = "POST") => {
    const r = await fetch("/api/" + url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "حدث خطأ");
    await load();
    return result;
  };
  const notify = (message) => setToast(message);
  const exportCSV = (rows, name) => {
    if (!rows.length) return notify("لا توجد بيانات للتصدير");
    const text = toCSV(rows);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([text], { type: "text/csv;charset=utf-8;" }),
    );
    a.download = name + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    notify("تم تصدير الملف بنجاح");
  };
  if (!data)
    return (
      <div className="loading-screen">
        <img
          className="loading-logo"
          src="/pro-media-logo.png"
          alt="برو ميديا للدعاية والإعلان"
        />
        <h2>برو ميديا</h2>
        <p>{error || "نجهّز مساحة عملك..."}</p>
        {error && (
          <button className="primary" onClick={load}>
            <RefreshCw size={16} />
            إعادة المحاولة
          </button>
        )}
      </div>
    );
  const { orders, customers, products, expenses, invoices = [] } = data;
  const records = [
    ...orders.filter((o) => o.status !== "ملغي"),
    ...invoices
      .filter((i) => i.status !== "void")
      .map((i) => ({ ...i, created_at: i.date })),
  ];
  const active = orders.filter((o) => !["مكتمل", "ملغي"].includes(o.status));
  const overdue = active.filter((o) => o.due_date < isoToday());
  const currentMonth = isoToday().slice(0, 7);
  const monthOrders = orders.filter(
    (o) => o.created_at.startsWith(currentMonth) && o.status !== "ملغي",
  );
  const income = records
    .filter((o) => o.created_at.startsWith(currentMonth))
    .reduce((s, o) => s + o.paid, 0);
  const lastMonthDate = new Date();
  lastMonthDate.setDate(1);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonth = lastMonthDate.toISOString().slice(0, 7);
  const lastIncome = records
    .filter((o) => o.created_at.startsWith(lastMonth) && o.status !== "ملغي")
    .reduce((s, o) => s + o.paid, 0);
  const growth = lastIncome
    ? Math.round(((income - lastIncome) / lastIncome) * 100)
    : null;
  const due = records
    .filter((o) => o.status !== "ملغي")
    .reduce((s, o) => s + o.total - o.paid, 0);
  const monthExpenses = expenses
    .filter((e) => e.date.startsWith(currentMonth))
    .reduce((s, e) => s + e.amount, 0);
  const title =
    nav.find((n) => n.id === page)?.label ||
    { settings: "إعدادات النظام", help: "المساعدة والدعم" }[page];
  const filteredOrders = orders.filter(
    (o) =>
      (filter === "الكل" || o.status === filter) &&
      (
        o.title +
        " " +
        o.customer_name +
        " " +
        o.customer_company +
        " " +
        String(o.id)
      ).includes(query),
  );
  const notifications = [
    ...(overdue.length
      ? [
          {
            title: `${overdue.length} طلبات تجاوزت موعد التسليم`,
            desc: "راجع مواعيد التسليم مع فريقك",
            icon: Clock3,
            target: "orders",
          },
        ]
      : []),
    ...(active.some((o) => o.status === "جاهز للتسليم")
      ? [
          {
            title: "طلبات جاهزة للتسليم",
            desc: "تواصل مع العملاء لتنسيق الاستلام",
            icon: CheckCircle2,
            target: "orders",
          },
        ]
      : []),
    ...(due > 0
      ? [
          {
            title: "دفعات بانتظار التحصيل",
            desc: `إجمالي المستحقات ${money(due)} ج.س`,
            icon: Wallet,
            target: "finances",
          },
        ]
      : []),
  ];
  const tableExport = () =>
    exportCSV(
      filteredOrders.map((o) => ({
        "رقم الطلب": `BM-${String(o.id).padStart(4, "0")}`,
        العميل: o.customer_name,
        الطلب: o.title,
        الإجمالي: o.total,
        المدفوع: o.paid,
        الحالة: o.status,
        التسليم: o.due_date,
      })),
      "bro-media-orders",
    );
  function OrderTable({ rows, compact = false }) {
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>رقم الطلب</th>
              <th>العميل</th>
              <th>المنتج / الخدمة</th>
              <th>القيمة الإجمالية</th>
              <th>تاريخ التسليم</th>
              <th>الحالة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr
                key={o.id}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setModal({ type: "detail", order: o });
                }}
                onClick={() => setModal({ type: "detail", order: o })}
              >
                <td>
                  <span className="order-id">
                    #BM-{String(o.id).padStart(4, "0")}
                  </span>
                </td>
                <td>
                  <div className="customer-cell">
                    <Avatar
                      name={o.customer_name}
                      color={o.customer_color}
                      small
                    />
                    <div>
                      <strong>{o.customer_name}</strong>
                      <small>{o.customer_company}</small>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="service-name">{o.title}</span>
                  <small className="table-category">{o.category}</small>
                </td>
                <td>
                  <strong className="numeric amount">{money(o.total)}</strong>{" "}
                  <small>ج.س</small>
                </td>
                <td className="date-cell">
                  {shortDate(o.due_date)} {new Date(o.due_date).getFullYear()}
                </td>
                <td>
                  <Badge status={o.status} />
                </td>
                <td>
                  <button
                    className="icon-button row-more"
                    aria-label={`تفاصيل الطلب ${o.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setModal({ type: "detail", order: o });
                    }}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <Empty
            text="لا توجد طلبات مطابقة"
            onClick={() => setModal({ type: "order" })}
          />
        )}
      </div>
    );
  }
  function Stats({ financial = false }) {
    return (
      <div className="stats-grid">
        <Stat
          title={financial ? "المبالغ المحصّلة هذا الشهر" : "إجمالي الإيرادات"}
          value={money(income)}
          unit="ج.س"
          icon={Wallet}
          className="featured"
          note={
            growth === null
              ? "المبالغ المحصّلة هذا الشهر"
              : `${Math.abs(growth)}% ${growth >= 0 ? "زيادة" : "انخفاض"} عن الشهر الماضي`
          }
          trend={growth === null ? null : growth >= 0}
        />
        <Stat
          title={financial ? "المصروفات هذا الشهر" : "الطلبات هذا الشهر"}
          value={financial ? money(monthExpenses) : money(monthOrders.length)}
          unit={financial ? "ج.س" : "طلب"}
          icon={financial ? ArrowUpLeft : ClipboardList}
          note={
            financial
              ? `${expenses.filter((e) => e.date.startsWith(currentMonth)).length} عمليات مسجّلة`
              : `${monthOrders.filter((o) => o.status === "مكتمل").length} طلبات مكتملة هذا الشهر`
          }
          trend={null}
        />
        <Stat
          title={financial ? "صافي التدفق النقدي" : "قيد التنفيذ"}
          value={
            financial ? money(income - monthExpenses) : money(active.length)
          }
          unit={financial ? "ج.س" : "طلب"}
          icon={financial ? TrendingUp : Layers}
          note={
            financial
              ? "المحصّل ناقص المصروفات"
              : `${active.filter((o) => o.due_date === isoToday()).length} طلبات موعد تسليمها اليوم`
          }
          trend={null}
        />
        <Stat
          title={financial ? "مستحقات لدى العملاء" : "إجمالي العملاء"}
          value={financial ? money(due) : money(customers.length)}
          unit={financial ? "ج.س" : "عميل"}
          icon={financial ? CircleDollarSign : Users}
          note={
            financial
              ? "الطلبات وفواتير البيع غير المحصّلة"
              : "شركاء نجاحنا، كل يوم"
          }
          trend={null}
        />
      </div>
    );
  }
  function Chart() {
    const days = period === "week" ? 7 : 30;
    const points = Array.from({ length: days }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - days + 1 + i);
      const date = d.toISOString().slice(0, 10);
      return {
        date,
        rev: records
          .filter((o) => o.created_at === date && o.status !== "ملغي")
          .reduce((s, o) => s + o.paid, 0),
        exp: expenses
          .filter((e) => e.date === date)
          .reduce((s, e) => s + e.amount, 0),
      };
    });
    const groups =
      period === "week"
        ? points
        : Array.from({ length: 10 }, (_, i) => ({
            date: points[i * 3].date,
            rev: points.slice(i * 3, i * 3 + 3).reduce((s, p) => s + p.rev, 0),
            exp: points.slice(i * 3, i * 3 + 3).reduce((s, p) => s + p.exp, 0),
          }));
    const max =
      Math.max(...groups.map((p) => Math.max(p.rev, p.exp)), 1) * 1.25;
    const line = (k) =>
      groups
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"} ${(i * 680) / (groups.length - 1)} ${158 - (p[k] / max) * 140}`,
        )
        .join(" ");
    return (
      <div className="chart-panel card">
        <div className="section-heading">
          <div>
            <h3>نظرة على الأداء المالي</h3>
            <p>إيرادات ومصروفات شركتك في لمحة</p>
          </div>
          <select
            aria-label="فترة الرسم البياني"
            className="subtle-select"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="month">آخر ٣٠ يوم</option>
            <option value="week">آخر ٧ أيام</option>
          </select>
        </div>
        <div className="chart-legend">
          <span>
            <i className="legend-dot green" />
            الإيرادات{" "}
            <strong>{money(points.reduce((s, p) => s + p.rev, 0))}</strong>
          </span>
          <span>
            <i className="legend-dot light" />
            المصروفات{" "}
            <strong>{money(points.reduce((s, p) => s + p.exp, 0))}</strong>
          </span>
          <small>بالجنيه السوداني</small>
        </div>
        <div className="chart-wrap">
          <div className="chart-y">
            {[1, 0.75, 0.5, 0.25, 0].map((x, i) => (
              <span key={i}>{money(Math.round((max * x) / 1000))} ألف</span>
            ))}
          </div>
          <div className="chart-main">
            <svg
              viewBox="0 0 680 174"
              preserveAspectRatio="none"
              role="img"
              aria-label="رسم بياني للإيرادات والمصروفات الفعلية"
            >
              <defs>
                <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#008d92" stopOpacity=".16" />
                  <stop offset="100%" stopColor="#008d92" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[18, 53, 88, 123, 158].map((y) => (
                <line
                  key={y}
                  x1="0"
                  y1={y}
                  x2="680"
                  y2={y}
                  stroke="#edf0ed"
                  strokeDasharray="4 5"
                />
              ))}
              <path
                d={`${line("rev")} L 680 174 L 0 174 Z`}
                fill="url(#area)"
              />
              <path
                d={line("exp")}
                fill="none"
                stroke="#b4cedc"
                strokeWidth="2.5"
                strokeDasharray="5 6"
                strokeLinejoin="round"
              />
              <path
                d={line("rev")}
                fill="none"
                stroke="#008d92"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {groups.map((p, i) => (
                <circle
                  key={i}
                  cx={(i * 680) / (groups.length - 1)}
                  cy={158 - (p.rev / max) * 140}
                  r="3.5"
                  fill="#fff"
                  stroke="#008d92"
                  strokeWidth="2"
                >
                  <title>
                    {shortDate(p.date)}: {money(p.rev)} ج.س
                  </title>
                </circle>
              ))}
            </svg>
            <div className="chart-x">
              {groups
                .filter((_, i) => i % 2 === 0 || i === groups.length - 1)
                .map((p) => (
                  <span key={p.date}>{shortDate(p.date)}</span>
                ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
  const totalStatus = orders.filter((o) => o.status !== "ملغي").length;
  const statusSegments = [
    "مكتمل",
    "قيد التنفيذ",
    "قيد التصميم",
    "جديد",
    "جاهز للتسليم",
  ].map((s, i) => ({
    name: s,
    value: orders.filter((o) => o.status === s).length,
    color: ["#063574", "#008e93", "#70bdc0", "#c8e4e8", "#9ca7b0"][i],
  }));
  let gradPos = 0;
  const donutGradient = statusSegments
    .map((s) => {
      const start = gradPos;
      gradPos += totalStatus ? (s.value / totalStatus) * 100 : 0;
      return `${s.color} ${start}% ${gradPos}%`;
    })
    .join(",");
  return (
    <div className="app-shell" dir="rtl">
      {mobile && (
        <div className="sidebar-scrim" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate("dashboard");
          }}
        >
          <img
            className="official-logo"
            src="/pro-media-logo.png"
            alt="PRO MEDIA — برو ميديا للدعاية والإعلان"
          />
        </a>
        <div className="workspace">
          <div className="workspace-symbol">
            <Building2 size={19} />
          </div>
          <div>
            <strong>{data.settings.company}</strong>
            <small>الإدارة الرئيسية</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">مساحة العمل</div>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              aria-label={n.label}
              className={`nav-item ${page === n.id ? "active" : ""}`}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={20} strokeWidth={1.7} />
              <span>{n.label}</span>
              {n.id === "orders" && <em>{active.length}</em>}
              {page === n.id && <i className="active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-divider" />
        <div className="nav-label">إدارة النظام</div>
        <button
          className={`nav-item ${page === "settings" ? "active" : ""}`}
          onClick={() => navigate("settings")}
        >
          <Settings size={20} strokeWidth={1.7} />
          <span>الإعدادات</span>
        </button>
        <button
          className={`nav-item ${page === "help" ? "active" : ""}`}
          onClick={() => navigate("help")}
        >
          <HelpCircle size={20} strokeWidth={1.7} />
          <span>المساعدة والدعم</span>
        </button>
        <div className="sidebar-bottom">
          <div className="local-card">
            <div className="local-icon">
              <HardDrive size={19} />
              <span />
            </div>
            <strong>أعمالك هنا. بياناتك عندك.</strong>
            <p>
              نظام محلي، وخصوصية كاملة.
              <br />
              كل شيء في مكان واحد.
            </p>
            <button onClick={() => navigate("settings")}>
              إعدادات الاتصال <ArrowLeft size={14} />
            </button>
          </div>
          <div className="sidebar-profile">
            <Avatar name="مدير النظام" />
            <div>
              <strong>مدير النظام</strong>
              <small>مساحة العمل المحلية</small>
            </div>
            <button
              className="icon-button"
              aria-label="إعدادات الحساب"
              onClick={() => navigate("settings")}
            >
              <ChevronLeft size={17} />
            </button>
          </div>
          <div className="sidebar-footer">
            <span className="online-dot" />
            {error ? "تعذر الاتصال بالخادم" : "متصل بالخادم المحلي"}
            <span>v1.1</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobile(!mobile)}
              aria-label="فتح القائمة"
            >
              <Menu size={21} />
            </button>
            <span>مساحة العمل</span>
            <ChevronLeft size={13} />
            <strong>{title}</strong>
          </div>
          <div className="header-actions">
            <div className="global-search">
              <Search size={17} />
              <input
                aria-label="بحث في الطلبات والعملاء"
                placeholder="ابحث عن طلب، عميل أو منتج..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>⌘ K</kbd>
              {search && (
                <div className="search-results">
                  <small>نتائج البحث</small>
                  {[
                    ...orders
                      .filter((o) =>
                        (o.title + " " + o.customer_name).includes(search),
                      )
                      .slice(0, 3)
                      .map((o) => ({
                        key: "o" + o.id,
                        text: o.title,
                        sub: o.customer_name,
                        action: () => setModal({ type: "detail", order: o }),
                      })),
                    ...customers
                      .filter((c) =>
                        (c.name + " " + c.company).includes(search),
                      )
                      .slice(0, 2)
                      .map((c) => ({
                        key: "c" + c.id,
                        text: c.name,
                        sub: c.company,
                        action: () => {
                          navigate("customers");
                          setQuery(c.name);
                        },
                      })),
                    ...products
                      .filter((p) => p.name.includes(search))
                      .slice(0, 2)
                      .map((p) => ({
                        key: "p" + p.id,
                        text: p.name,
                        sub: "منتج / خدمة",
                        action: () => {
                          navigate("products");
                          setQuery(p.name);
                        },
                      })),
                  ].map((x) => (
                    <button
                      key={x.key}
                      onClick={() => {
                        x.action();
                        setSearch("");
                      }}
                    >
                      <Search size={14} />
                      <div>
                        {x.text}
                        <small>{x.sub}</small>
                      </div>
                      <ChevronLeft size={14} />
                    </button>
                  ))}
                  {![
                    ...orders.map((o) => o.title + " " + o.customer_name),
                    ...customers.map((c) => c.name + " " + c.company),
                    ...products.map((p) => p.name),
                  ].some((x) => x.includes(search)) && (
                    <p>لا توجد نتائج مطابقة</p>
                  )}
                </div>
              )}
            </div>
            <span className="header-divider" />
            <div className="notification-wrap">
              <button
                className="icon-button notification-button"
                aria-label="الإشعارات"
                onClick={() => setNotices(!notices)}
              >
                <Bell size={20} />
                {notifications.length > 0 && <i />}
              </button>
              {notices && (
                <div className="notification-panel">
                  <h3>
                    تنبيهات العمل <span>{notifications.length}</span>
                  </h3>
                  {notifications.map((n, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        navigate(n.target);
                      }}
                    >
                      <n.icon size={19} />
                      <div>
                        <strong>{n.title}</strong>
                        <p>{n.desc}</p>
                      </div>
                      <ChevronLeft size={15} />
                    </button>
                  ))}
                  {!notifications.length && <p>أنت على اطلاع بكل جديد</p>}
                </div>
              )}
            </div>
            <button
              className="header-avatar"
              onClick={() => navigate("settings")}
              aria-label="حساب المدير"
            >
              م
            </button>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span />
                مساحتك لإنجاز المزيد
              </div>
              <h1>
                {page === "dashboard" ? (
                  <>
                    نظرة شاملة، <span>وقرارات أوضح.</span>
                  </>
                ) : (
                  title
                )}
                {page === "dashboard" && (
                  <span className="greeting-spark">✦</span>
                )}
              </h1>
              <p>
                {
                  {
                    dashboard:
                      "أهلًا بك في برو ميديا، إليك ما يحدث في أعمالك اليوم.",
                    sales: "من عرض السعر إلى التحصيل، مبيعاتك بهوية برو ميديا.",
                    inventory: "رصيد واضح لكل صنف، وحركة مسجّلة لكل تغيير.",
                    orders:
                      "من الفكرة إلى التسليم، تابع كل تفاصيل العمل في مكان واحد.",
                    products: "كل ما تقدّمه برو ميديا، منظّم وجاهز للانطلاق.",
                    customers: "علاقات أقوى، وشراكات تنمو مع أعمالك.",
                    finances:
                      "صورة واضحة لحركة أموالك، من التحصيل إلى المصروفات.",
                    reports: "حوّل أرقامك إلى رؤى تساعدك على اتخاذ القرار.",
                    settings:
                      "اضبط مساحة عملك واتصال الأجهزة واحفظ نسخة من بياناتك.",
                    help: "كل ما تحتاجه للبدء والعمل بثقة.",
                  }[page]
                }
              </p>
            </div>
            <div className="heading-actions">
              {page === "dashboard" ? (
                <>
                  <div className="today-date">
                    <CalendarDays size={16} />
                    {new Date().toLocaleDateString("ar-EG", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </div>
                  <button
                    className="primary"
                    onClick={() => setModal({ type: "order" })}
                  >
                    <Plus size={18} />
                    طلب جديد
                  </button>
                </>
              ) : page === "orders" ? (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "order" })}
                >
                  <Plus size={18} />
                  إضافة طلب جديد
                </button>
              ) : page === "products" ? (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "product" })}
                >
                  <Plus size={18} />
                  إضافة منتج / خدمة
                </button>
              ) : page === "customers" ? (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "customer" })}
                >
                  <Plus size={18} />
                  إضافة عميل
                </button>
              ) : page === "finances" ? (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "expense" })}
                >
                  <Plus size={18} />
                  تسجيل مصروف
                </button>
              ) : page === "reports" ? (
                <button className="outline" onClick={tableExport}>
                  <Download size={16} />
                  تصدير التقرير
                </button>
              ) : null}
            </div>
          </div>
          {error && (
            <div className="error-banner">
              {error}
              <button onClick={load}>إعادة الاتصال</button>
            </div>
          )}
          {page === "dashboard" && (
            <>
              <Stats />
              <div className="charts-grid">
                <Chart />
                <div className="status-panel card">
                  <div className="section-heading">
                    <div>
                      <h3>حالة الطلبات</h3>
                      <p>كل خطوة أقرب إلى الإنجاز</p>
                    </div>
                    <button
                      className="icon-button"
                      aria-label="عرض كل الطلبات"
                      onClick={() => navigate("orders")}
                    >
                      <ArrowUpLeft size={18} />
                    </button>
                  </div>
                  <div
                    className="donut"
                    style={{ background: `conic-gradient(${donutGradient})` }}
                  >
                    <div>
                      <strong className="numeric">{totalStatus}</strong>
                      <span>إجمالي الطلبات</span>
                    </div>
                  </div>
                  <div className="donut-legend">
                    {statusSegments.map((s) => (
                      <div key={s.name}>
                        <i style={{ background: s.color }} />
                        <span>{s.name}</span>
                        <strong className="numeric">{s.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <section className="card recent-orders">
                <div className="section-heading">
                  <div className="heading-inline">
                    <h3>أحدث الطلبات</h3>
                    <span className="count-tag">{orders.length} طلب</span>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => navigate("orders")}
                  >
                    عرض كل الطلبات <ArrowLeft size={15} />
                  </button>
                </div>
                <div className="table-tools">
                  <div className="table-tabs">
                    {["الكل", "قيد التنفيذ", "جديد", "مكتمل"].map((f) => (
                      <button
                        key={f}
                        className={filter === f ? "selected" : ""}
                        onClick={() => setFilter(f)}
                      >
                        {f}
                        {f === "الكل" && <span>{orders.length}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="table-actions">
                    <div className="inline-search">
                      <Search size={15} />
                      <input
                        aria-label="ابحث في الطلبات"
                        placeholder="ابحث في الطلبات..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </div>
                    <button className="small-outline" onClick={tableExport}>
                      <Download size={14} />
                      <span>تصدير</span>
                    </button>
                  </div>
                </div>
                <OrderTable rows={filteredOrders.slice(0, 5)} compact />
                <div className="table-footer">
                  <span>
                    عرض {Math.min(filteredOrders.length, 5)} من أصل{" "}
                    {filteredOrders.length} طلب
                  </span>
                  <div>
                    <span className="live-indicator" />
                    تُحفظ التغييرات تلقائيًا
                  </div>
                </div>
              </section>
              <div className="bottom-grid">
                <div className="card activity-card">
                  <div className="section-heading">
                    <h3>آخر المستجدات</h3>
                    <span className="muted-small">من مساحة عملك</span>
                  </div>
                  <div className="activity-list">
                    {orders.slice(0, 3).map((o, i) => (
                      <button
                        key={o.id}
                        onClick={() => setModal({ type: "detail", order: o })}
                      >
                        <span
                          className={`activity-icon ${["green", "orange", "purple"][i]}`}
                        >
                          {i === 0 ? (
                            <CheckCheck size={17} />
                          ) : i === 1 ? (
                            <ClipboardList size={17} />
                          ) : (
                            <Palette size={17} />
                          )}
                        </span>
                        <div>
                          <strong>{o.title}</strong>
                          <p>
                            {o.customer_name} <span>·</span> {o.status}
                          </p>
                        </div>
                        <time>{shortDate(o.created_at)}</time>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="growth-card">
                  <div className="growth-art">
                    <div className="art-ring one" />
                    <div className="art-ring two" />
                    <div className="art-bars">
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                    <Sparkles size={23} className="art-spark" />
                    <ArrowUpRight className="art-arrow" size={53} />
                  </div>
                  <span className="growth-tag">صُنِع لنجاحك</span>
                  <h3>
                    ركّز على الإبداع،
                    <br />
                    واترك التنظيم علينا.
                  </h3>
                  <p>
                    كل تفاصيل شركتك في مساحة واحدة.
                    <br />
                    وقت أقل في الإدارة، وفرص أكثر للنمو.
                  </p>
                  <button onClick={() => navigate("reports")}>
                    اكتشف أداء شركتك <ArrowLeft size={16} />
                  </button>
                </div>
              </div>
            </>
          )}
          {page === "orders" && (
            <>
              <div className="mini-summary">
                {["الكل", ...statusList.slice(0, 5)].map((s) => (
                  <button
                    key={s}
                    onClick={() => setFilter(s)}
                    className={filter === s ? "active" : ""}
                  >
                    <span>{s === "الكل" ? "إجمالي الطلبات" : s}</span>
                    <strong>
                      {s === "الكل"
                        ? orders.length
                        : orders.filter((o) => o.status === s).length}
                    </strong>
                  </button>
                ))}
              </div>
              <section className="card">
                <div className="list-toolbar">
                  <h3>
                    سجل الطلبات{" "}
                    <span className="count-tag">{filteredOrders.length}</span>
                  </h3>
                  <div className="table-actions">
                    <div className="inline-search">
                      <Search size={16} />
                      <input
                        aria-label="بحث في سجل الطلبات"
                        placeholder="ابحث بالعميل أو رقم الطلب..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </div>
                    <select
                      className="subtle-select"
                      aria-label="تصفية حالة الطلب"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      {["الكل", ...statusList].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                    <button className="small-outline" onClick={tableExport}>
                      <Download size={15} />
                      تصدير
                    </button>
                  </div>
                </div>
                <OrderTable rows={filteredOrders} />
                <div className="table-footer">
                  {filteredOrders.length} طلب · انقر على أي طلب لعرض التفاصيل
                  وتحديث حالته
                </div>
              </section>
            </>
          )}
          {page === "products" && (
            <>
              <div className="page-toolbar">
                <div className="pill-tabs">
                  {["الكل", "طباعة", "تصميم", "تسويق", "إعلانات", "تصوير"].map(
                    (f) => (
                      <button
                        key={f}
                        className={filter === f ? "active" : ""}
                        onClick={() => setFilter(f)}
                      >
                        {f}
                      </button>
                    ),
                  )}
                </div>
                <div className="inline-search">
                  <Search size={16} />
                  <input
                    placeholder="ابحث عن منتج أو خدمة..."
                    aria-label="بحث المنتجات"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              </div>
              <div className="products-grid">
                {products
                  .filter(
                    (p) =>
                      (filter === "الكل" || p.category === filter) &&
                      p.name.includes(query),
                  )
                  .map((p, i) => {
                    const Icon = categoryIcons[p.category] || Package;
                    return (
                      <article className="card product-card" key={p.id}>
                        <div className="product-top">
                          <span
                            className={`product-icon ${["green", "purple", "orange", "blue", "pink", "teal"][i % 6]}`}
                          >
                            <Icon size={26} />
                          </span>
                          <span className="category-label">{p.category}</span>
                        </div>
                        <h3>{p.name}</h3>
                        <p>{p.description || "خدمة مقدمة من برو ميديا"}</p>
                        <div className="product-bottom">
                          <div>
                            <strong className="numeric">
                              {money(p.price)}
                            </strong>{" "}
                            <span>ج.س / {p.unit}</span>
                          </div>
                          <button
                            className="icon-button"
                            aria-label={`إنشاء طلب ${p.name}`}
                            onClick={() =>
                              setModal({ type: "order", product: p.id })
                            }
                          >
                            <Plus size={19} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
              </div>
              {!products.some(
                (p) =>
                  (filter === "الكل" || p.category === filter) &&
                  p.name.includes(query),
              ) && (
                <Empty
                  text="لا توجد منتجات مطابقة"
                  onClick={() => setModal({ type: "product" })}
                />
              )}
            </>
          )}
          {page === "customers" && (
            <>
              <div className="page-toolbar">
                <h3>
                  شركاء نجاحنا{" "}
                  <span className="count-tag">{customers.length} عملاء</span>
                </h3>
                <div className="table-actions">
                  <div className="inline-search">
                    <Search size={16} />
                    <input
                      placeholder="ابحث بالاسم أو الشركة أو الهاتف..."
                      aria-label="بحث العملاء"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <button
                    className="small-outline"
                    onClick={() =>
                      exportCSV(
                        customers.map((c) => ({
                          الاسم: c.name,
                          الشركة: c.company,
                          الهاتف: c.phone,
                          البريد: c.email,
                        })),
                        "bro-media-customers",
                      )
                    }
                  >
                    <Download size={15} />
                    تصدير
                  </button>
                </div>
              </div>
              <div className="customers-grid">
                {customers
                  .filter((c) =>
                    (c.name + " " + c.company + " " + c.phone).includes(query),
                  )
                  .map((c) => {
                    const co = records.filter(
                      (o) => o.customer_id === c.id && o.status !== "ملغي",
                    );
                    return (
                      <article className="card customer-card" key={c.id}>
                        <Avatar name={c.name} color={c.color} />
                        <h3>{c.name}</h3>
                        <p>{c.company || "عميل فردي"}</p>
                        <div className="customer-contact">
                          <a href={`tel:${c.phone}`}>
                            {c.phone || "لم يُضف هاتف"}
                          </a>
                          <span>{c.email || "لم يُضف بريد إلكتروني"}</span>
                        </div>
                        <div className="customer-totals">
                          <div>
                            <strong>{co.length}</strong>
                            <small>عمليات</small>
                          </div>
                          <div>
                            <strong>
                              {money(
                                co.reduce((s, o) => s + o.total - o.paid, 0),
                              )}{" "}
                              <small>ج.س</small>
                            </strong>
                            <small>مستحقات</small>
                          </div>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => {
                            navigate("orders");
                            setQuery(c.name);
                          }}
                        >
                          عرض طلبات العميل <ArrowLeft size={15} />
                        </button>
                      </article>
                    );
                  })}
              </div>
              {!customers.some((c) =>
                (c.name + " " + c.company + " " + c.phone).includes(query),
              ) && (
                <Empty
                  text="لا يوجد عملاء مطابقون"
                  onClick={() => setModal({ type: "customer" })}
                />
              )}
            </>
          )}
          {page === "finances" && (
            <>
              <Stats financial />
              <div className="finance-notice">
                <CircleDollarSign size={20} />
                <div>
                  <strong>أرقام واضحة، بدون تعقيد.</strong> الإيرادات هنا هي
                  المبالغ المحصّلة للطلبات وفواتير البيع بتاريخ إنشائها خلال
                  الشهر. لا تسجّل البيع نفسه في القسمين. حدّث إجمالي المدفوع من
                  الطلب أو الفاتورة؛ هذا ليس دفتر حركة دفعات يومية.
                </div>
              </div>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h3>سجل المصروفات</h3>
                    <p>تابع أين تُنفق أموال شركتك</p>
                  </div>
                  <button
                    className="small-outline"
                    onClick={() =>
                      exportCSV(
                        expenses.map((e) => ({
                          المصروف: e.title,
                          التصنيف: e.category,
                          المبلغ: e.amount,
                          التاريخ: e.date,
                        })),
                        "bro-media-expenses",
                      )
                    }
                  >
                    <Download size={15} />
                    تصدير
                  </button>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>وصف المصروف</th>
                        <th>التصنيف</th>
                        <th>التاريخ</th>
                        <th>المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((e) => (
                        <tr key={e.id}>
                          <td>
                            <div className="expense-cell">
                              <span>
                                <ArrowUpLeft size={18} />
                              </span>
                              <strong>{e.title}</strong>
                            </div>
                          </td>
                          <td>{e.category}</td>
                          <td>
                            {shortDate(e.date)} {e.date.slice(0, 4)}
                          </td>
                          <td>
                            <strong className="numeric">
                              {money(e.amount)}
                            </strong>{" "}
                            <small>ج.س</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!expenses.length && (
                  <Empty
                    text="لم تسجّل مصروفات بعد"
                    onClick={() => setModal({ type: "expense" })}
                  />
                )}
              </section>
              <section className="card receivables">
                <div className="section-heading">
                  <div>
                    <h3>مستحقات العملاء</h3>
                    <p>الطلبات التي لم يكتمل سداد قيمتها</p>
                  </div>
                  <span className="count-tag">
                    {money(
                      orders
                        .filter((o) => o.status !== "ملغي")
                        .reduce((s, o) => s + o.total - o.paid, 0),
                    )}{" "}
                    ج.س
                  </span>
                </div>
                <OrderTable
                  rows={orders.filter(
                    (o) => o.paid < o.total && o.status !== "ملغي",
                  )}
                />
              </section>
            </>
          )}
          {page === "finances" && (
            <section className="card sales-dues">
              <div>
                <ReceiptText size={23} />
                <div>
                  <h3>مستحقات فواتير البيع</h3>
                  <p>
                    {
                      invoices.filter(
                        (i) => i.status !== "void" && i.paid < i.total,
                      ).length
                    }{" "}
                    فواتير بانتظار استكمال السداد
                  </p>
                </div>
              </div>
              <strong>
                {money(
                  invoices
                    .filter((i) => i.status !== "void")
                    .reduce((s, i) => s + i.total - i.paid, 0),
                )}{" "}
                <small>ج.س</small>
              </strong>
              <button className="outline" onClick={() => navigate("sales")}>
                التحصيل في المبيعات <ArrowLeft size={15} />
              </button>
            </section>
          )}
          {page === "sales" && (
            <SalesPage
              data={data}
              request={request}
              notify={notify}
              exportCSV={exportCSV}
            />
          )}
          {page === "inventory" && (
            <InventoryPage
              data={data}
              request={request}
              notify={notify}
              exportCSV={exportCSV}
            />
          )}
          {page === "reports" && (
            <>
              <Stats financial />
              <div className="charts-grid report-charts">
                <Chart />
                <div className="card">
                  <div className="section-heading">
                    <div>
                      <h3>الخدمات الأكثر طلبًا</h3>
                      <p>حسب عدد الطلبات غير الملغاة</p>
                    </div>
                    <TrendingUp size={20} />
                  </div>
                  <div className="service-ranking">
                    {products
                      .map((p) => ({
                        ...p,
                        count: orders.filter(
                          (o) => o.product_id === p.id && o.status !== "ملغي",
                        ).length,
                      }))
                      .sort((a, b) => b.count - a.count)
                      .map((p, i) => (
                        <div key={p.id}>
                          <div>
                            <span>{i + 1}</span>
                            <strong>{p.name}</strong>
                            <small>{p.count} طلب</small>
                          </div>
                          <div className="progress-track">
                            <i
                              style={{
                                width: `${Math.min(100, (p.count / Math.max(1, totalStatus)) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
              <div className="card">
                <div className="section-heading">
                  <div>
                    <h3>أداء العملاء</h3>
                    <p>قيمة الأعمال والمبالغ المحصّلة لكل عميل</p>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>العميل</th>
                        <th>العمليات</th>
                        <th>قيمة الأعمال</th>
                        <th>المحصّل</th>
                        <th>المتبقي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((c) => {
                        const co = records.filter(
                          (o) => o.customer_id === c.id && o.status !== "ملغي",
                        );
                        const total = co.reduce((s, o) => s + o.total, 0),
                          paid = co.reduce((s, o) => s + o.paid, 0);
                        return (
                          <tr key={c.id}>
                            <td>
                              <div className="customer-cell">
                                <Avatar small name={c.name} color={c.color} />
                                <strong>{c.name}</strong>
                              </div>
                            </td>
                            <td>{co.length}</td>
                            <td className="numeric">{money(total)} ج.س</td>
                            <td className="numeric">{money(paid)} ج.س</td>
                            <td className="numeric">
                              {money(total - paid)} ج.س
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
          {page === "settings" && (
            <div className="settings-grid">
              <section className="card settings-card">
                <span className="settings-icon green">
                  <Building2 size={24} />
                </span>
                <h3>بيانات مساحة العمل</h3>
                <p>
                  بيانات المحل وترويسة فواتير البيع. تُحفظ نسخة منها عند إصدار كل
                  فاتورة.
                </p>
                <img
                  className="settings-official-logo"
                  src="/pro-media-logo.png"
                  alt="هوية برو ميديا"
                />
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await request(
                        "settings",
                        Object.fromEntries(new FormData(e.currentTarget)),
                        "PUT",
                      );
                      notify("تم حفظ الإعدادات");
                    } catch (e) {
                      notify(e.message);
                    }
                  }}
                >
                  <label>
                    اسم الشركة
                    <input
                      name="company"
                      defaultValue={data.settings.company}
                      required
                      maxLength={100}
                    />
                  </label>
                  <label>
                    النشاط / وصف الترويسة
                    <input
                      name="tagline"
                      defaultValue={data.settings.tagline || ""}
                      maxLength={150}
                    />
                  </label>
                  <label>
                    عنوان المحل
                    <input
                      name="address"
                      defaultValue={data.settings.address || ""}
                      placeholder="المدينة، الشارع، موقع المحل"
                      maxLength={300}
                    />
                  </label>
                  <label>
                    هاتف المحل
                    <input
                      name="phone"
                      defaultValue={data.settings.phone || ""}
                      placeholder="أضف رقم المحل ليظهر في الترويسة"
                      maxLength={100}
                      dir="ltr"
                    />
                  </label>
                  <label>
                    عبارة أسفل الفاتورة
                    <textarea
                      name="invoice_footer"
                      defaultValue={data.settings.invoice_footer || ""}
                      maxLength={500}
                    />
                  </label>
                  <label>
                    العملة
                    <input value="جنيه سوداني (ج.س) — SDG" disabled />
                  </label>
                  <button className="primary" type="submit">
                    <Check size={17} />
                    حفظ التغييرات
                  </button>
                </form>
              </section>
              <section className="card settings-card">
                <span className="settings-icon blue">
                  <Wifi size={24} />
                </span>
                <h3>الاتصال عبر الشبكة المحلية</h3>
                <p>
                  افتح أحد العناوين التالية من أجهزة الشركة المتصلة بنفس الشبكة.
                  يجب إبقاء الجهاز الرئيسي قيد التشغيل.
                </p>
                <div className="network-addresses">
                  {network?.addresses?.map((a) => (
                    <div key={a}>
                      <code dir="ltr">{a}</code>
                      <button
                        className="text-button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(a);
                            notify("تم نسخ العنوان");
                          } catch {
                            notify("يمكنك تحديد العنوان ونسخه يدويًا");
                          }
                        }}
                      >
                        نسخ
                      </button>
                    </div>
                  ))}
                </div>
                <div className="info-box">
                  <strong>ملاحظة مهمة</strong>
                  <p>
                    عنوان localhost يعمل على الجهاز الرئيسي فقط. للأجهزة الأخرى
                    استخدم عنوان IP أعلاه، واسمح بالمنفذ {network?.port || 3000}{" "}
                    في جدار الحماية للشبكة الخاصة فقط.
                  </p>
                </div>
                <span className="security-note">
                  <HelpCircle size={16} />
                  شبكة موثوقة فقط؛ لا تعرض المنفذ على الإنترنت.
                </span>
              </section>
              <section className="card settings-card">
                <span className="settings-icon orange">
                  <HardDrive size={24} />
                </span>
                <h3>النسخ الاحتياطي والبيانات</h3>
                <p>
                  بياناتك محفوظة محليًا في قاعدة SQLite على الجهاز الرئيسي، ولا
                  تُرسل إلى خدمة خارجية.
                </p>
                <a className="outline" href="/api/backup" download>
                  <Download size={17} />
                  تنزيل نسخة احتياطية
                </a>
                <div className="info-box">
                  <strong>استعادة نسخة احتياطية</strong>
                  <p>
                    أوقف الخادم، واحتفظ بنسخة من مجلد data، ثم استبدل ملف
                    data/bromedia.sqlite بالنسخة الاحتياطية. احذف ملفي ‎-wal
                    و‎-shm القديمين إن وُجدا قبل إعادة التشغيل.
                  </p>
                </div>
              </section>
              <section className="card settings-card">
                <span className="settings-icon purple">
                  <Sparkles size={24} />
                </span>
                <h3>عن برو ميديا</h3>
                <p>
                  مساحة واحدة لإدارة أعمالك الإبداعية، من أول فكرة وحتى آخر
                  دفعة.
                </p>
                <div className="about-row">
                  <span>الإصدار</span>
                  <strong>1.1.0</strong>
                </div>
                <div className="about-row">
                  <span>قاعدة البيانات</span>
                  <strong>SQLite · محلية</strong>
                </div>
                <div className="about-row">
                  <span>وضع التشغيل</span>
                  <strong className="green-text">شبكة محلية</strong>
                </div>
                <div className="info-box">
                  <strong>
                    {data.settings.demo === "true"
                      ? "بيانات للعرض والتجربة"
                      : "مساحة عمل فعلية"}
                  </strong>
                  <p>
                    {data.settings.demo === "true"
                      ? "تتضمن هذه المساحة بيانات تجريبية لتوضيح النظام. لا تعتبرها سجلات مالية حقيقية. تعليمات البدء بقاعدة فارغة في دليل المشروع."
                      : "بدأت هذه المساحة بقاعدة فارغة. احرص على حفظ نسخ احتياطية دورية من سجلات عملك."}
                  </p>
                </div>
              </section>
            </div>
          )}
          {page === "help" && (
            <div className="help-grid">
              {[
                {
                  icon: ReceiptText,
                  title: "أصدر فاتورة بهويتك",
                  text: "اضبط عنوان وهاتف المحل من الإعدادات، ثم اختر العميل وأضف بنود الفاتورة والكميات والأسعار. اعتماد الفاتورة يحفظ ترويستها ويخصم الأصناف المتتبعة؛ الطباعة تدعم الحفظ بصيغة PDF.",
                  button: "المبيعات والفواتير",
                  page: "sales",
                },
                {
                  icon: Warehouse,
                  title: "تابع مخزونك",
                  text: "أضف صنفًا جديدًا أو فعّل تتبع منتج موجود وحدد الرصيد الافتتاحي. سجّل الوارد والصرف بسبب واضح. فواتير البيع تخصم تلقائيًا؛ الطلبات لا تخصم. إلغاء الفاتورة يعيد الكميات بعد رد أي مبالغ للعميل وتصفير المدفوع.",
                  button: "إدارة المخزون",
                  page: "inventory",
                },
                {
                  icon: ClipboardList,
                  title: "ابدأ أول طلب",
                  text: "أضف العميل والمنتج أولًا، ثم أنشئ طلبًا جديدًا وحدد الكمية وموعد التسليم والدفعة المقدمة. تُحسب القيمة تلقائيًا من سعر المنتج.",
                  button: "إدارة الطلبات",
                  page: "orders",
                },
                {
                  icon: Layers,
                  title: "نظّم سير العمل",
                  text: "افتح تفاصيل أي طلب لتحديث حالته: جديد، قيد التصميم، قيد التنفيذ، جاهز للتسليم، ثم مكتمل. كل تحديث يُحفظ مباشرة في قاعدة البيانات.",
                  button: "عرض الطلبات",
                  page: "orders",
                },
                {
                  icon: Wallet,
                  title: "تابع التحصيل والمصروفات",
                  text: "سجّل إجمالي ما دفعه العميل من تفاصيل طلبه، وأضف مصروفات الشركة من الحسابات المالية. الأرقام الحالية تعرض تحصيل الطلبات حسب شهر إنشائها وليست دفتر حركة دفعات يومي.",
                  button: "الحسابات المالية",
                  page: "finances",
                },
                {
                  icon: Wifi,
                  title: "اعمل مع فريقك محليًا",
                  text: "شغّل الخادم على جهاز رئيسي، ثم افتح عنوان هذا الجهاز من المتصفح في أي جهاز ضمن الشبكة نفسها. لا تحتاج الأجهزة الأخرى لتثبيت النظام. حدّث الصفحة لرؤية تغييرات زملائك.",
                  button: "إعدادات الاتصال",
                  page: "settings",
                },
                {
                  icon: HardDrive,
                  title: "حافظ على بياناتك",
                  text: "نزّل نسخة احتياطية بشكل دوري واحفظها على وسيط آمن خارج الجهاز الرئيسي. النسخة تحتوي بيانات العملاء والطلبات؛ تعامل معها بسرية.",
                  button: "النسخ الاحتياطي",
                  page: "settings",
                },
                {
                  icon: HelpCircle,
                  title: "قبل الاستخدام الفعلي",
                  text: "هذه نسخة أولية بشبكة موثوقة، دون حسابات مستخدمين أو صلاحيات أو معالجة ضريبية أو تحويل آلي للخامات إلى منتجات. لا تفتحها للإنترنت، وخذ نسخة احتياطية قبل أي تحديث.",
                  button: "إعدادات النظام",
                  page: "settings",
                },
              ].map((h, i) => (
                <section className="card help-card" key={i}>
                  <span className="settings-icon green">
                    <h.icon size={24} />
                  </span>
                  <h3>{h.title}</h3>
                  <p>{h.text}</p>
                  <button
                    className="text-button"
                    onClick={() => navigate(h.page)}
                  >
                    {h.button}
                    <ArrowLeft size={16} />
                  </button>
                </section>
              ))}
            </div>
          )}
          <footer className="main-footer">
            <span>
              برو ميديا <span className="footer-dot">·</span> مساحة واحدة،
              إمكانيات أكبر.
            </span>
            <span>
              <span className="online-dot" />
              بياناتك محفوظة محليًا <span className="footer-dot">·</span>{" "}
              {data.settings.demo === "true" ? "بيانات تجريبية" : "مساحة العمل"}
            </span>
          </footer>
        </main>
      </div>
      {modal && (
        <Modal
          modal={modal}
          setModal={setModal}
          data={data}
          request={request}
          notify={notify}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          {toast}
          <button
            className="icon-button"
            onClick={() => setToast("")}
            aria-label="إغلاق التنبيه"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
function Stat({ title, value, unit, icon: Icon, note, trend, className = "" }) {
  return (
    <div className={`stat-card card ${className}`}>
      <div className="stat-top">
        <span>{title}</span>
        <span className="stat-icon">
          <Icon size={19} strokeWidth={1.7} />
        </span>
      </div>
      <div className="stat-value">
        <strong className="numeric">{value}</strong>
        <span>{unit}</span>
        <span className="stat-mini-chart" aria-hidden="true">
          <svg width="65" height="29" viewBox="0 0 65 29">
            <path
              d="M1 25 L10 18 L19 21 L28 12 L37 16 L46 7 L55 10 L64 2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
        </span>
      </div>
      <div className="stat-note">
        {trend !== null && (
          <span className={`trend ${trend ? "up" : "down"}`}>
            {trend ? <ArrowUpRight size={13} /> : <ArrowDownLeft size={13} />}
          </span>
        )}
        {note}
      </div>
    </div>
  );
}
function Empty({ text, onClick }) {
  return (
    <div className="empty-state">
      <Package size={32} />
      <h3>{text}</h3>
      <p>ابدأ بإضافة سجل جديد إلى مساحة عملك</p>
      <button className="outline" onClick={onClick}>
        <Plus size={16} />
        إضافة جديد
      </button>
    </div>
  );
}
function Modal({ modal, setModal, data, request, notify }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [product, setProduct] = useState(
      modal.product || data.products[0]?.id || "",
    ),
    [qty, setQty] = useState(1);
  const dialogRef = useRef(null);
  const close = () => {
    if (!busy) setModal(null);
  };
  useEffect(() => {
    const dialog = dialogRef.current;
    const trap = (e) => {
      if (e.key !== "Tab") return;
      const items = [
        ...dialog.querySelectorAll(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
        ),
      ];
      const first = items[0],
        last = items.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    dialog.addEventListener("keydown", trap);
    return () => {
      dialog.removeEventListener("keydown", trap);
    };
  }, []);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  const titles = {
    order: "إضافة طلب جديد",
    product: "منتج أو خدمة جديدة",
    customer: "إضافة عميل جديد",
    expense: "تسجيل مصروف",
    detail: "تفاصيل الطلب",
  };
  const total =
    (data.products.find((p) => p.id === Number(product))?.price || 0) *
    Number(qty || 0);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const form = Object.fromEntries(new FormData(e.currentTarget));
      if (modal.type === "detail") {
        await request("orders/" + modal.order.id, form, "PATCH");
      } else {
        await request(
          {
            order: "orders",
            product: "products",
            customer: "customers",
            expense: "expenses",
          }[modal.type],
          form,
        );
      }
      notify(
        modal.type === "detail" ? "تم تحديث الطلب بنجاح" : "تمت الإضافة بنجاح",
      );
      setModal(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const o = modal.order;
  return (
    <div className="modal-overlay" onClick={close}>
      <section
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">برو ميديا · مساحة العمل</span>
            <h2 id="modal-title">{titles[modal.type]}</h2>
          </div>
          <button className="icon-button" onClick={close} aria-label="إغلاق">
            <X size={21} />
          </button>
        </div>
        <form onSubmit={save}>
          <div className="modal-body">
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            {modal.type === "order" && (
              <>
                {(!data.customers.length || !data.products.length) && (
                  <div className="info-box">
                    أضف عميلًا ومنتجًا من القوائم أولًا لإنشاء طلب.
                  </div>
                )}
                <label>
                  عنوان الطلب <span>*</span>
                  <input
                    name="title"
                    placeholder="مثال: بنرات المعرض السنوي"
                    required
                    maxLength={150}
                    autoFocus
                  />
                </label>
                <div className="form-row">
                  <label>
                    العميل <span>*</span>
                    <select name="customer_id" required defaultValue="">
                      <option value="" disabled>
                        اختر العميل
                      </option>
                      {data.customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.company}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    المنتج / الخدمة <span>*</span>
                    <select
                      name="product_id"
                      value={product}
                      onChange={(e) => setProduct(e.target.value)}
                      required
                    >
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-row">
                  <label>
                    الكمية <span>*</span>
                    <input
                      name="quantity"
                      type="number"
                      min="1"
                      step="1"
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    تاريخ التسليم <span>*</span>
                    <input
                      name="due_date"
                      type="date"
                      defaultValue={isoToday()}
                      required
                    />
                  </label>
                </div>
                <div className="order-total">
                  <span>إجمالي قيمة الطلب</span>
                  <strong>
                    {money(total)} <small>ج.س</small>
                  </strong>
                </div>
                <label>
                  الدفعة المقدمة (ج.س)
                  <input
                    name="paid"
                    type="number"
                    min="0"
                    step="0.01"
                    max={total}
                    defaultValue="0"
                  />
                </label>
                <label>
                  ملاحظات
                  <textarea
                    name="notes"
                    placeholder="تفاصيل تساعد الفريق على إنجاز الطلب..."
                    maxLength={1000}
                  />
                </label>
              </>
            )}
            {modal.type === "customer" && (
              <>
                <label>
                  اسم العميل <span>*</span>
                  <input
                    name="name"
                    placeholder="الاسم الكامل"
                    autoFocus
                    required
                    maxLength={150}
                  />
                </label>
                <label>
                  اسم الشركة / النشاط
                  <input
                    name="company"
                    placeholder="مثال: شركة الأفق للتجارة"
                    maxLength={150}
                  />
                </label>
                <div className="form-row">
                  <label>
                    رقم الهاتف
                    <input
                      name="phone"
                      dir="ltr"
                      type="tel"
                      placeholder="09xxxxxxxx"
                      maxLength={30}
                    />
                  </label>
                  <label>
                    البريد الإلكتروني
                    <input
                      name="email"
                      dir="ltr"
                      type="email"
                      placeholder="name@example.com"
                      maxLength={150}
                    />
                  </label>
                </div>
              </>
            )}
            {modal.type === "product" && (
              <>
                <label>
                  اسم المنتج / الخدمة <span>*</span>
                  <input
                    name="name"
                    placeholder="مثال: طباعة بنرات"
                    autoFocus
                    required
                    maxLength={150}
                  />
                </label>
                <div className="form-row">
                  <label>
                    التصنيف <span>*</span>
                    <select name="category">
                      {[
                        "طباعة",
                        "تصميم",
                        "تسويق",
                        "إعلانات",
                        "تصوير",
                        "أخرى",
                      ].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    وحدة البيع <span>*</span>
                    <input
                      name="unit"
                      placeholder="قطعة، متر، مشروع..."
                      required
                      maxLength={50}
                    />
                  </label>
                </div>
                <label>
                  سعر الوحدة (ج.س) <span>*</span>
                  <input
                    type="number"
                    name="price"
                    min="0"
                    step="0.01"
                    required
                    placeholder="0"
                  />
                </label>
                <label>
                  وصف المنتج
                  <textarea
                    name="description"
                    placeholder="تفاصيل مختصرة عن المنتج أو الخدمة"
                    maxLength={1000}
                  />
                </label>
              </>
            )}
            {modal.type === "expense" && (
              <>
                <label>
                  وصف المصروف <span>*</span>
                  <input
                    name="title"
                    placeholder="مثال: شراء خامات طباعة"
                    required
                    maxLength={150}
                    autoFocus
                  />
                </label>
                <div className="form-row">
                  <label>
                    المبلغ (ج.س) <span>*</span>
                    <input
                      type="number"
                      name="amount"
                      min="0.01"
                      step="0.01"
                      required
                    />
                  </label>
                  <label>
                    التاريخ <span>*</span>
                    <input
                      type="date"
                      name="date"
                      defaultValue={isoToday()}
                      required
                    />
                  </label>
                </div>
                <label>
                  التصنيف
                  <select name="category">
                    {["خامات", "تشغيل", "رواتب", "برامج", "تسويق", "أخرى"].map(
                      (c) => (
                        <option key={c}>{c}</option>
                      ),
                    )}
                  </select>
                </label>
              </>
            )}
            {modal.type === "detail" && (
              <>
                <div className="detail-title">
                  <div>
                    <span className="order-id">
                      #BM-{String(o.id).padStart(4, "0")}
                    </span>
                    <h3>{o.title}</h3>
                  </div>
                  <Badge status={o.status} />
                </div>
                <div className="detail-customer">
                  <Avatar name={o.customer_name} color={o.customer_color} />
                  <div>
                    <strong>{o.customer_name}</strong>
                    <small>{o.customer_company}</small>
                  </div>
                </div>
                <div className="detail-info">
                  <div>
                    <span>الخدمة</span>
                    <strong>{o.product_name}</strong>
                  </div>
                  <div>
                    <span>الكمية</span>
                    <strong>{o.quantity}</strong>
                  </div>
                  <div>
                    <span>تاريخ الإنشاء</span>
                    <strong>
                      {shortDate(o.created_at)} {o.created_at.slice(0, 4)}
                    </strong>
                  </div>
                  <div>
                    <span>موعد التسليم</span>
                    <strong>
                      {shortDate(o.due_date)} {o.due_date.slice(0, 4)}
                    </strong>
                  </div>
                </div>
                <div className="detail-money">
                  <div>
                    <span>الإجمالي</span>
                    <strong>
                      {money(o.total)} <small>ج.س</small>
                    </strong>
                  </div>
                  <div>
                    <span>المدفوع</span>
                    <strong>
                      {money(o.paid)} <small>ج.س</small>
                    </strong>
                  </div>
                  <div>
                    <span>المتبقي</span>
                    <strong>
                      {money(o.total - o.paid)} <small>ج.س</small>
                    </strong>
                  </div>
                </div>
                {o.notes && (
                  <div className="info-box">
                    <strong>ملاحظات</strong>
                    <p>{o.notes}</p>
                  </div>
                )}
                <div className="form-row">
                  <label>
                    تحديث الحالة
                    <select name="status" defaultValue={o.status}>
                      {statusList.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    إجمالي المدفوع (ج.س)
                    <input
                      type="number"
                      name="paid"
                      defaultValue={o.paid}
                      min="0"
                      max={o.total}
                      step="0.01"
                      required
                    />
                  </label>
                </div>
                <p className="field-hint">
                  أدخل مجموع ما دفعه العميل حتى الآن، وليس قيمة الدفعة الجديدة
                  فقط.
                </p>
              </>
            )}
          </div>
          <div className="modal-footer">
            <button
              className="primary"
              type="submit"
              disabled={
                busy ||
                (modal.type === "order" &&
                  (!data.customers.length || !data.products.length))
              }
            >
              {busy ? (
                <RefreshCw size={16} className="spin" />
              ) : (
                <Check size={17} />
              )}{" "}
              {busy
                ? "جارٍ الحفظ..."
                : modal.type === "detail"
                  ? "حفظ التحديثات"
                  : "حفظ وإضافة"}
            </button>
            <button
              type="button"
              className="outline"
              onClick={close}
              disabled={busy}
            >
              إلغاء
            </button>
            <span>
              <HardDrive size={13} />
              يُحفظ محليًا
            </span>
          </div>
        </form>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
