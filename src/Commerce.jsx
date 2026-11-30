import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Search,
  Download,
  ArrowLeft,
  X,
  Check,
  Printer,
  FileText,
  Package,
  Warehouse,
  ArrowDownLeft,
  ArrowUpLeft,
  Settings,
  AlertTriangle,
  ReceiptText,
  Trash2,
  Wallet,
  RotateCcw,
  ChevronLeft,
  ShieldCheck,
  Layers,
} from "lucide-react";

const money = (n) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n || 0);
const qty = (n) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(n || 0);
const today = () => new Date().toISOString().slice(0, 10);
const state = (i) =>
  i.status === "void"
    ? "ملغاة"
    : i.paid === i.total
      ? "مسددة"
      : i.paid > 0
        ? "مدفوعة جزئيًا"
        : "غير مسددة";
const badge = (i) => (
  <span
    className={`badge ${i.status === "void" ? "gray" : i.paid === i.total ? "teal" : i.paid > 0 ? "orange" : "blue"}`}
  >
    <i />
    {state(i)}
  </span>
);
const types = {
  opening: "رصيد افتتاحي",
  in: "وارد",
  out: "صرف / تالف",
  sale: "بيع",
  reversal: "إلغاء بيع",
};
function useOverlay(onClose) {
  const ref = useRef(null),
    callback = useRef(onClose);
  callback.current = onClose;
  useEffect(() => {
    const previous = document.activeElement,
      before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const el = ref.current;
    el?.querySelector("input,select,button")?.focus();
    const key = (e) => {
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== el) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        callback.current();
      }
      if (e.key === "Tab" && el) {
        const fields = [
          ...el.querySelectorAll(
            "input:not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled),a[href]",
          ),
        ];
        const first = fields[0],
          last = fields.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener("keydown", key);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
export function Dialog({
  title,
  subtitle,
  close,
  children,
  wide = false,
  busy = false,
}) {
  const ref = useOverlay(() => {
    if (!busy) close();
  });
  return createPortal(
    <div
      className="modal-overlay commerce-overlay"
      onClick={() => {
        if (!busy) close();
      }}
    >
      <section
        ref={ref}
        className={`modal commerce-modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              {subtitle || "PRO MEDIA · إدارة الأعمال"}
            </span>
            <h2>{title}</h2>
          </div>
          <button
            className="icon-button"
            aria-label="إغلاق النافذة"
            disabled={busy}
            onClick={close}
          >
            <X size={21} />
          </button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}
function Metric({ icon: Icon, label, value, unit, accent }) {
  return (
    <div className={`card commerce-metric ${accent ? "accent" : ""}`}>
      <span className="commerce-metric-icon">
        <Icon size={21} />
      </span>
      <div>
        <p>{label}</p>
        <strong className="numeric">{value}</strong>
        <small>{unit}</small>
      </div>
    </div>
  );
}
function NoRecords({ icon: Icon = FileText, text, sub }) {
  return (
    <div className="commerce-empty">
      <span>
        <Icon size={29} />
      </span>
      <h3>{text}</h3>
      <p>{sub}</p>
    </div>
  );
}

export function SalesPage({ data, request, notify, exportCSV }) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("الكل"),
    [create, setCreate] = useState(false),
    [selected, setSelected] = useState(null);
  const invoices = data.invoices || [],
    valid = invoices.filter((i) => i.status !== "void");
  const sum = (key) => valid.reduce((s, i) => s + i[key], 0);
  const rows = invoices.filter(
    (i) =>
      (filter === "الكل" || state(i) === filter) &&
      (i.number + " " + i.customer.name + " " + i.customer.company).includes(
        search,
      ),
  );
  const invoice = invoices.find((i) => i.id === selected);
  return (
    <>
      <div className="commerce-intro">
        <div className="intro-icon">
          <ReceiptText size={27} />
        </div>
        <div>
          <h3>كل عملية بيع، بداية لعلاقة جديدة.</h3>
          <p>فواتير بهوية برو ميديا، تحصيل واضح، ومخزون يتحدّث مع كل عملية.</p>
        </div>
        <button className="primary" onClick={() => setCreate(true)}>
          <Plus size={17} />
          فاتورة بيع جديدة
        </button>
      </div>
      <div className="commerce-metrics">
        <Metric
          icon={ReceiptText}
          label="إجمالي المبيعات"
          value={money(sum("total"))}
          unit="ج.س"
          accent
        />
        <Metric
          icon={Wallet}
          label="المبالغ المحصّلة"
          value={money(sum("paid"))}
          unit="ج.س"
        />
        <Metric
          icon={Layers}
          label="المتبقي للتحصيل"
          value={money(sum("total") - sum("paid"))}
          unit="ج.س"
        />
        <Metric
          icon={FileText}
          label="فواتير البيع المعتمدة"
          value={valid.length}
          unit="فاتورة"
        />
      </div>
      <section className="card sales-register">
        <div className="list-toolbar">
          <div>
            <h3>
              سجل فواتير البيع{" "}
              <span className="count-tag">{invoices.length} فاتورة</span>
            </h3>
            <p className="commerce-subtitle">
              نسخة محفوظة من الأسعار وبيانات العميل وترويسة المحل وقت الإصدار
            </p>
          </div>
          <div className="table-actions">
            <div className="inline-search">
              <Search size={15} />
              <input
                aria-label="بحث فواتير البيع"
                placeholder="رقم الفاتورة أو اسم العميل..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              className="small-outline"
              onClick={() =>
                exportCSV(
                  rows.map((i) => ({
                    الفاتورة: i.number,
                    التاريخ: i.date,
                    العميل: i.customer.name,
                    الإجمالي: i.total,
                    المدفوع: i.paid,
                    المتبقي: i.total - i.paid,
                    الحالة: state(i),
                  })),
                  "pro-media-sales",
                )
              }
            >
              <Download size={15} />
              تصدير
            </button>
          </div>
        </div>
        <div className="commerce-filters">
          {["الكل", "مسددة", "مدفوعة جزئيًا", "غير مسددة", "ملغاة"].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={filter === f ? "active" : ""}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th>العميل</th>
                <th>التاريخ</th>
                <th>الإجمالي</th>
                <th>المدفوع</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr
                  key={i.id}
                  className="clickable-row"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setSelected(i.id);
                  }}
                  onClick={() => setSelected(i.id)}
                >
                  <td>
                    <strong className="invoice-number" dir="ltr">
                      {i.number}
                    </strong>
                  </td>
                  <td>
                    <strong>{i.customer.name}</strong>
                    <small className="table-category">
                      {i.customer.company}
                    </small>
                  </td>
                  <td className="numeric">{i.date}</td>
                  <td className="numeric amount">
                    {money(i.total)} <small>ج.س</small>
                  </td>
                  <td className="numeric">
                    {money(i.paid)} <small>ج.س</small>
                  </td>
                  <td>{badge(i)}</td>
                  <td>
                    <button
                      className="icon-button"
                      aria-label={`عرض الفاتورة ${i.number}`}
                    >
                      <ChevronLeft size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <NoRecords
            text="فواتيرك تبدأ من هنا"
            sub="أنشئ أول فاتورة، وستظهر هنا مع تفاصيل السداد."
          />
        )}
        <div className="table-footer">
          <span>{rows.length} فاتورة · اضغط على الفاتورة لعرضها وطباعتها</span>
          <span>
            <ShieldCheck size={12} /> حفظ محلي
          </span>
        </div>
      </section>
      <div className="commerce-note">
        <FileText size={17} />
        <p>
          فواتير المبيعات مستقلة عن الطلبات والمشاريع. لا تسجّل العملية نفسها في
          القسمين حتى لا تتكرر الإيرادات. إنشاء الفاتورة يعتمد البيع ويخصم
          الأصناف المتتبعة فورًا؛ الخدمات لا تؤثر على المخزون.
        </p>
      </div>
      {create && (
        <InvoiceForm
          data={data}
          request={request}
          notify={notify}
          close={() => setCreate(false)}
          created={(id) => {
            setCreate(false);
            setSelected(id);
          }}
        />
      )}
      {invoice && (
        <InvoicePreview
          invoice={invoice}
          request={request}
          notify={notify}
          close={() => setSelected(null)}
        />
      )}
    </>
  );
}
function InvoiceForm({ data, request, notify, close, created }) {
  const [lines, setLines] = useState([
      { key: 1, product_id: "", quantity: "1", price: "" },
    ]),
    [discount, setDiscount] = useState("0"),
    [paid, setPaid] = useState("0"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const idempotency = useRef(
      globalThis.crypto?.randomUUID?.() ||
        "sale-" +
          Date.now().toString(36) +
          "-" +
          Math.random().toString(36).slice(2),
    ),
    key = useRef(2);
  const update = (key, field, value) =>
    setLines((old) =>
      old.map((l) => {
        if (l.key !== key) return l;
        if (field === "product_id")
          return {
            ...l,
            product_id: value,
            price: String(
              data.products.find((p) => p.id === Number(value))?.price ?? "",
            ),
          };
        return { ...l, [field]: value };
      }),
    );
  const subtotal =
    lines.reduce(
      (s, l) =>
        s + Math.round(Number(l.price || 0) * 100 * Number(l.quantity || 0)),
      0,
    ) / 100;
  const total = Math.round((subtotal - Number(discount || 0)) * 100) / 100;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const form = Object.fromEntries(new FormData(e.currentTarget));
      const r = await request("invoices", {
        ...form,
        items: lines.map(({ product_id, quantity, price }) => ({
          product_id,
          quantity,
          price,
        })),
        request_id: idempotency.current,
      });
      notify("تم اعتماد الفاتورة وتحديث المخزون");
      created(r.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="فاتورة بيع جديدة"
      subtitle="المبيعات / إصدار فاتورة"
      close={close}
      busy={busy}
      wide
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <div className="invoice-form-brand">
            <img src="/pro-media-logo.png" alt="برو ميديا للدعاية والإعلان" />
            <div>
              <span>فاتورة بهويتك. تفاصيلك محفوظة.</span>
              <small>تُضاف بيانات المحل تلقائيًا من الإعدادات</small>
            </div>
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {(!data.customers.length || !data.products.length) && (
            <div className="info-box">
              أضف عميلًا ومنتجًا أو خدمة أولًا من القوائم الرئيسية.
            </div>
          )}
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
              تاريخ الفاتورة <span>*</span>
              <input type="date" name="date" defaultValue={today()} required />
            </label>
          </div>
          <div className="invoice-lines-title">
            <h3>بنود الفاتورة</h3>
            <small>يمكن تعديل سعر البيع لهذه الفاتورة فقط</small>
          </div>
          <div className="invoice-lines">
            {lines.map((l, index) => {
              const p = data.products.find(
                (p) => p.id === Number(l.product_id),
              );
              return (
                <div className="invoice-line" key={l.key}>
                  <div className="line-number">{index + 1}</div>
                  <label className="line-product">
                    المنتج / الخدمة
                    <select
                      aria-label={`صنف ${index + 1}`}
                      required
                      value={l.product_id}
                      onChange={(e) =>
                        update(l.key, "product_id", e.target.value)
                      }
                    >
                      <option value="" disabled>
                        اختر الصنف
                      </option>
                      {data.products.map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          disabled={lines.some(
                            (other) =>
                              other.key !== l.key &&
                              Number(other.product_id) === p.id,
                          )}
                        >
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <small
                      className={`line-stock ${p?.stock_tracked && p.stock < Number(l.quantity) ? "insufficient" : ""}`}
                    >
                      {p
                        ? p.stock_tracked
                          ? `المتاح: ${qty(p.stock)} ${p.unit}`
                          : "خدمة / غير متتبع مخزنيًا"
                        : "اختر منتجًا أو خدمة"}
                    </small>
                  </label>
                  <label>
                    الكمية
                    <input
                      aria-label={`كمية ${index + 1}`}
                      type="number"
                      min="0.001"
                      step="0.001"
                      required
                      value={l.quantity}
                      onChange={(e) =>
                        update(l.key, "quantity", e.target.value)
                      }
                    />
                  </label>
                  <label>
                    سعر الوحدة
                    <input
                      aria-label={`سعر ${index + 1}`}
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={l.price}
                      onChange={(e) => update(l.key, "price", e.target.value)}
                    />
                  </label>
                  <div className="line-total">
                    <small>الإجمالي</small>
                    <strong>
                      {money(
                        Math.round(
                          Number(l.price || 0) * 100 * Number(l.quantity || 0),
                        ) / 100,
                      )}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="icon-button danger-text"
                    aria-label={`حذف بند ${index + 1}`}
                    disabled={lines.length === 1}
                    onClick={() =>
                      setLines((old) => old.filter((x) => x.key !== l.key))
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="text-button add-line"
            disabled={lines.length >= 100}
            onClick={() =>
              setLines((old) => [
                ...old,
                {
                  key: key.current++,
                  product_id: "",
                  quantity: "1",
                  price: "",
                },
              ])
            }
          >
            <Plus size={16} />
            إضافة بند آخر
          </button>
          <div className="invoice-form-bottom">
            <div>
              <label>
                ملاحظات الفاتورة
                <textarea
                  name="notes"
                  maxLength={1000}
                  placeholder="تفاصيل أو شروط خاصة بهذه الفاتورة..."
                />
              </label>
              <div className="invoice-form-warning">
                <Package size={17} />
                <span>
                  عند الاعتماد، تُخصم كميات الأصناف المتتبعة من المخزون تلقائيًا.
                  لن تتغير الفاتورة بعد إصدارها؛ يمكن إلغاؤها وإصدار بديل.
                </span>
              </div>
            </div>
            <div className="invoice-calculation">
              <div>
                <span>المجموع الفرعي</span>
                <strong>{money(subtotal)} ج.س</strong>
              </div>
              <label>
                خصم (ج.س)
                <input
                  name="discount"
                  type="number"
                  step="0.01"
                  min="0"
                  max={subtotal}
                  required
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </label>
              <div className="calculation-total">
                <span>الإجمالي النهائي</span>
                <strong>
                  {money(total)} <small>ج.س</small>
                </strong>
              </div>
              <label>
                المبلغ المدفوع (ج.س)
                <input
                  name="paid"
                  type="number"
                  step="0.01"
                  min="0"
                  max={Math.max(0, total)}
                  required
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                />
              </label>
              <div>
                <span>المتبقي</span>
                <strong>{money(total - Number(paid || 0))} ج.س</strong>
              </div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button
            className="primary"
            disabled={busy || !data.customers.length || !data.products.length}
            type="submit"
          >
            <Check size={17} />
            {busy ? "جارٍ الاعتماد..." : "اعتماد فاتورة البيع"}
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
            <ShieldCheck size={14} />
            حفظ وخصم في عملية واحدة
          </span>
        </div>
      </form>
    </Dialog>
  );
}
export function InvoicePaper({ invoice: i }) {
  return (
    <article
      className={`invoice-paper ${i.status === "void" ? "void-invoice" : ""}`}
      dir="rtl"
    >
      <div className="invoice-brand-bar" />
      <header className="invoice-letterhead">
        <img
          src="/pro-media-logo.png"
          alt="PRO MEDIA — برو ميديا للدعاية والإعلان"
        />
        <div>
          <strong>{i.seller.company}</strong>
          {i.seller.tagline && <p>{i.seller.tagline}</p>}
          {i.seller.address && <p>{i.seller.address}</p>}
          {i.seller.phone && (
            <p className="invoice-phone" dir="ltr">
              {i.seller.phone}
            </p>
          )}
        </div>
      </header>
      <div className="invoice-document-title">
        <div>
          <span>SALES INVOICE</span>
          <h1>فاتورة بيع</h1>
        </div>
        <div>
          <strong dir="ltr">{i.number}</strong>
          <p>
            تاريخ الإصدار: <bdi>{i.date}</bdi>
          </p>
          {badge(i)}
        </div>
      </div>
      {i.status === "void" && (
        <div className="invoice-void-stamp">فاتورة ملغاة — {i.void_reason}</div>
      )}
      <div className="invoice-bill-to">
        <div>
          <small>فاتورة إلى</small>
          <h3>{i.customer.name}</h3>
          {i.customer.company && <p>{i.customer.company}</p>}
          {i.customer.phone && <p dir="ltr">{i.customer.phone}</p>}
        </div>
        <div>
          <small>عملة الفاتورة</small>
          <strong>الجنيه السوداني</strong>
          <span dir="ltr">SDG</span>
        </div>
      </div>
      <table className="invoice-items-table">
        <thead>
          <tr>
            <th>#</th>
            <th>البيان</th>
            <th>الكمية</th>
            <th>الوحدة</th>
            <th>سعر الوحدة</th>
            <th>الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {i.items.map((item, index) => (
            <tr key={item.id}>
              <td>{index + 1}</td>
              <td>{item.name}</td>
              <td className="numeric">{qty(item.quantity)}</td>
              <td>{item.unit}</td>
              <td className="numeric">{money(item.price)}</td>
              <td className="numeric">{money(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="invoice-paper-bottom">
        <div className="invoice-notes">
          {i.notes && (
            <>
              <h4>ملاحظات</h4>
              <p>{i.notes}</p>
            </>
          )}
          <p className="invoice-currency-note">
            جميع المبالغ بالجنيه السوداني. تُعد هذه نسخة من فاتورة البيع المحفوظة
            في النظام.
          </p>
        </div>
        <div className="invoice-totals">
          <div>
            <span>المجموع الفرعي</span>
            <strong>{money(i.subtotal)}</strong>
          </div>
          <div>
            <span>الخصم</span>
            <strong>{money(i.discount)}</strong>
          </div>
          <div className="grand-total">
            <span>الإجمالي</span>
            <strong>
              {money(i.total)} <small>ج.س</small>
            </strong>
          </div>
          <div>
            <span>المدفوع</span>
            <strong>{money(i.paid)}</strong>
          </div>
          <div>
            <span>المتبقي</span>
            <strong>{money(i.total - i.paid)}</strong>
          </div>
        </div>
      </div>
      <div className="invoice-signatures">
        <span>
          توقيع المستلم <i />
        </span>
        <span>
          الختم والتوقيع <i />
        </span>
      </div>
      <footer className="invoice-paper-footer">
        <strong>{i.seller.footer}</strong>
        <div>
          <span>
            PRO <b>MEDIA</b>
          </span>
          <small>إبداع يترك أثرًا.</small>
        </div>
      </footer>
    </article>
  );
}
function InvoicePreview({ invoice, request, notify, close }) {
  const [action, setAction] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const ref = useOverlay(() => {
    if (!busy) close();
  });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const form = Object.fromEntries(new FormData(e.currentTarget));
      await request(
        `invoices/${invoice.id}${action === "void" ? "/void" : ""}`,
        {
          ...form,
          ...(invoice.order_id ? { order_version: invoice.order_version } : {}),
        },
        action === "void" ? "POST" : "PATCH",
      );
      notify(
        action === "void"
          ? "تم إلغاء الفاتورة وإعادة الكميات للمخزون"
          : "تم تحديث التحصيل",
      );
      setAction(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const print = async () => {
    await document.fonts.ready;
    await Promise.all(
      [...ref.current.querySelectorAll("img")].map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((r) => {
              img.onload = r;
              img.onerror = r;
            }),
      ),
    );
    window.print();
  };
  return createPortal(
    <div
      className="invoice-layer"
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`فاتورة ${invoice.number}`}
    >
      <div className="invoice-toolbar no-print">
        <button className="outline" onClick={close} disabled={busy}>
          <ArrowLeft size={17} />
          العودة للمبيعات
        </button>
        <div>
          <span>معاينة فاتورة البيع</span>
          <strong dir="ltr">{invoice.number}</strong>
        </div>
        <div className="invoice-toolbar-actions">
          {invoice.status !== "void" && (
            <>
              <button
                className="outline"
                onClick={() => {
                  setAction(action === "payment" ? null : "payment");
                  setError("");
                }}
              >
                <Wallet size={16} />
                تحديث المدفوع
              </button>
              {!invoice.order_id && (
                <button
                  className="outline danger-text"
                  onClick={() => {
                    setAction(action === "void" ? null : "void");
                    setError("");
                  }}
                >
                  <RotateCcw size={15} />
                  إلغاء الفاتورة
                </button>
              )}
              {invoice.order_id && (
                <span>
                  مرتبطة بالطلب #{invoice.order_id} — الإلغاء من الاستقبال
                </span>
              )}
            </>
          )}
          <button className="primary" onClick={print}>
            <Printer size={17} />
            طباعة / حفظ PDF
          </button>
        </div>
      </div>
      {action && (
        <form className="invoice-action-panel no-print" onSubmit={submit}>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {action === "payment" ? (
            <>
              <label>
                إجمالي المدفوع حتى الآن (ج.س)
                <input
                  name="paid"
                  type="number"
                  min="0"
                  step="0.01"
                  max={invoice.total}
                  defaultValue={invoice.paid}
                  required
                />
              </label>
              <p>
                أدخل الإجمالي التراكمي وليس قيمة الدفعة الجديدة فقط. الإجمالي:{" "}
                {money(invoice.total)} ج.س.
              </p>
            </>
          ) : (
            <>
              <div className="form-error">
                الإلغاء يعيد الكميات المباعة إلى المخزون ولا يمكن التراجع عنه.
                إذا استلمت مبلغًا، رُدّه فعليًا للعميل ثم حدّث إجمالي المدفوع بصفر
                أولًا. لا تستخدم الإلغاء لاسترداد جزئي.
              </div>
              <label>
                سبب الإلغاء
                <input
                  name="reason"
                  required
                  maxLength={500}
                  placeholder="اذكر سبب إلغاء الفاتورة"
                />
              </label>
            </>
          )}
          <button className="primary" disabled={busy} type="submit">
            {busy
              ? "جارٍ الحفظ..."
              : action === "void"
                ? "تأكيد إلغاء الفاتورة وإعادة المخزون"
                : "حفظ المدفوع"}
          </button>
          <button
            type="button"
            className="outline"
            onClick={() => setAction(null)}
            disabled={busy}
          >
            تراجع
          </button>
        </form>
      )}
      <InvoicePaper invoice={invoice} />
      <p className="print-hint no-print">
        <Printer size={15} />
        للحفظ كملف PDF، اختر «حفظ بصيغة PDF» من نافذة الطباعة. ترويسة المحل
        محفوظة كما كانت عند إصدار الفاتورة.
      </p>
    </div>,
    document.body,
  );
}

export function InventoryPage({ data, request, notify, exportCSV }) {
  const [tab, setTab] = useState("items"),
    [search, setSearch] = useState(""),
    [low, setLow] = useState(false),
    [modal, setModal] = useState(null);
  const products = data.products.filter((p) => p.stock_tracked),
    movements = data.stock_movements || [];
  const rows = products.filter(
    (p) =>
      (p.name + " " + p.sku).includes(search) &&
      (!low || p.stock <= p.reorder_level),
  );
  const history = movements.filter((m) =>
    (
      m.product_name +
      " " +
      m.sku +
      " " +
      m.reason +
      " " +
      (m.invoice_number || "")
    ).includes(search),
  );
  return (
    <>
      <div className="commerce-intro inventory-intro">
        <div className="intro-icon">
          <Warehouse size={27} />
        </div>
        <div>
          <h3>اعرف المتاح، وكن مستعدًا للطلب القادم.</h3>
          <p>أصنافك وأرصدتك وحركاتك، مرتبطة بالمبيعات في مكان واحد.</p>
        </div>
        <button
          className="outline"
          disabled={!products.length}
          onClick={() => setModal({ type: "movement" })}
        >
          <Plus size={16} />
          تسجيل حركة
        </button>
        <button className="primary" onClick={() => setModal({ type: "item" })}>
          <Plus size={17} />
          إضافة صنف للمخزون
        </button>
      </div>
      <div className="commerce-metrics">
        <Metric
          icon={Package}
          label="الأصناف المتتبعة"
          value={products.length}
          unit="صنف"
          accent
        />
        <Metric
          icon={Wallet}
          label="قيمة المخزون بالتكلفة"
          value={money(products.reduce((s, p) => s + p.stock * p.cost, 0))}
          unit="ج.س"
        />
        <Metric
          icon={AlertTriangle}
          label="عند حد التنبيه أو دونه"
          value={products.filter((p) => p.stock <= p.reorder_level).length}
          unit="صنف"
        />
        <Metric
          icon={Layers}
          label="حركات المخزون"
          value={movements.length}
          unit="حركة"
        />
      </div>
      <section className="card inventory-register">
        <div className="list-toolbar">
          <div className="commerce-filters inventory-tabs">
            <button
              className={tab === "items" ? "active" : ""}
              onClick={() => setTab("items")}
            >
              <Package size={15} />
              أرصدة الأصناف
            </button>
            <button
              className={tab === "movements" ? "active" : ""}
              onClick={() => setTab("movements")}
            >
              <Layers size={15} />
              سجل الحركات
            </button>
          </div>
          <div className="table-actions">
            <div className="inline-search">
              <Search size={15} />
              <input
                aria-label="بحث المخزون"
                value={search}
                placeholder="ابحث عن صنف أو رمز..."
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              className="small-outline"
              onClick={() =>
                exportCSV(
                  tab === "items"
                    ? rows.map((p) => ({
                        الصنف: p.name,
                        الرمز: p.sku,
                        الوحدة: p.unit,
                        الرصيد: p.stock,
                        التكلفة: p.cost,
                        "حد التنبيه": p.reorder_level,
                      }))
                    : history.map((m) => ({
                        الصنف: m.product_name,
                        الحركة: types[m.type],
                        الكمية: m.quantity,
                        "الرصيد بعد الحركة": m.balance,
                        التاريخ: m.date,
                        السبب: m.reason,
                      })),
                  "pro-media-inventory",
                )
              }
            >
              <Download size={15} />
              تصدير
            </button>
          </div>
        </div>
        {tab === "items" ? (
          <>
            <div className="inventory-filter-line">
              <span>{rows.length} صنف متتبع مخزنيًا</span>
              <label>
                <input
                  type="checkbox"
                  checked={low}
                  onChange={(e) => setLow(e.target.checked)}
                />
                عرض الأصناف منخفضة المخزون فقط
              </label>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th>الرمز</th>
                    <th>الرصيد المتاح</th>
                    <th>تكلفة الوحدة</th>
                    <th>حد التنبيه</th>
                    <th>الحالة</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="stock-product">
                          <span>
                            <Package size={18} />
                          </span>
                          <div>
                            <strong>{p.name}</strong>
                            <small>{p.category}</small>
                          </div>
                        </div>
                      </td>
                      <td className="numeric">{p.sku || "—"}</td>
                      <td>
                        <strong className="stock-quantity">
                          {qty(p.stock)}
                        </strong>{" "}
                        <small>{p.unit}</small>
                      </td>
                      <td className="numeric">
                        {money(p.cost)} <small>ج.س</small>
                      </td>
                      <td>
                        {qty(p.reorder_level)} <small>{p.unit}</small>
                      </td>
                      <td>
                        <span
                          className={`badge ${p.stock === 0 ? "gray" : p.stock <= p.reorder_level ? "orange" : "teal"}`}
                        >
                          <i />
                          {p.stock === 0
                            ? "نفد المخزون"
                            : p.stock <= p.reorder_level
                              ? "مخزون منخفض"
                              : "متوفر"}
                        </span>
                      </td>
                      <td>
                        <div className="stock-row-actions">
                          <button
                            className="small-outline"
                            onClick={() =>
                              setModal({ type: "movement", product: p })
                            }
                          >
                            <Plus size={13} />
                            حركة
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`إعدادات ${p.name}`}
                            onClick={() =>
                              setModal({ type: "settings", product: p })
                            }
                          >
                            <Settings size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && (
              <NoRecords
                icon={Warehouse}
                text={
                  low ? "لا توجد أصناف منخفضة مطابقة" : "المخزون جاهز لأول صنف"
                }
                sub="أضف صنفًا جديدًا أو فعّل تتبع أحد منتجاتك الحالية وحدد رصيده الافتتاحي."
              />
            )}
          </>
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th>نوع الحركة</th>
                    <th>الكمية</th>
                    <th>الرصيد بعدها</th>
                    <th>التاريخ</th>
                    <th>المرجع / السبب</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.product_name}</strong>
                        <small className="table-category">{m.sku}</small>
                      </td>
                      <td>
                        <span
                          className={`badge ${m.quantity > 0 ? "teal" : "orange"}`}
                        >
                          {m.quantity > 0 ? (
                            <ArrowDownLeft size={12} />
                          ) : (
                            <ArrowUpLeft size={12} />
                          )}{" "}
                          {types[m.type]}
                        </span>
                      </td>
                      <td
                        className={`numeric ${m.quantity > 0 ? "incoming" : "outgoing"}`}
                      >
                        {m.quantity > 0 ? "+" : ""}
                        {qty(m.quantity)} <small>{m.unit}</small>
                      </td>
                      <td className="numeric">{qty(m.balance)}</td>
                      <td className="numeric">{m.date}</td>
                      <td>
                        <span className="movement-reason">{m.reason}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!history.length && (
              <NoRecords
                icon={Layers}
                text="لا توجد حركات مطابقة"
                sub="تُسجّل عمليات البيع والوارد والصرف هنا تلقائيًا."
              />
            )}
          </>
        )}
        <div className="table-footer">
          <span>لا يمكن تعديل الأرصدة مباشرة؛ كل تغيير مسجّل بحركة.</span>
          <span>
            <ShieldCheck size={12} />
            SQLite محلية
          </span>
        </div>
      </section>
      <div className="commerce-note">
        <Package size={17} />
        <p>
          تُخصم الكميات من فواتير البيع فقط. الطلبات والمشاريع لا تخصم مخزونًا.
          المخزون لكل صنف بوحدة بيعه؛ لا يوجد تحويل تلقائي بين الخامات والمنتج
          النهائي. تكلفة الصنف الحالية تقديرية وليست نظام تقييم محاسبي أو متوسط
          تكلفة مرجح.
        </p>
      </div>
      {modal && (
        <StockForm
          modal={modal}
          data={data}
          request={request}
          notify={notify}
          close={() => setModal(null)}
        />
      )}
    </>
  );
}
function StockForm({ modal, data, request, notify, close }) {
  const [mode, setMode] = useState("new"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const p = modal.product,
    type = modal.type;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const b = Object.fromEntries(new FormData(e.currentTarget));
      await request(
        type === "item"
          ? "inventory/items"
          : type === "movement"
            ? "inventory/movements"
            : `inventory/${p.id}`,
        b,
        type === "settings" ? "PUT" : "POST",
      );
      notify(
        type === "item"
          ? "تمت إضافة الصنف ورصيده الافتتاحي"
          : type === "movement"
            ? "تم تسجيل الحركة وتحديث الرصيد"
            : "تم حفظ إعدادات الصنف",
      );
      close();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={
        type === "item"
          ? "إضافة صنف للمخزون"
          : type === "movement"
            ? "تسجيل حركة مخزون"
            : "إعدادات الصنف"
      }
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {type === "item" && (
            <>
              <div className="commerce-filters form-mode">
                <button
                  type="button"
                  className={mode === "new" ? "active" : ""}
                  onClick={() => setMode("new")}
                >
                  صنف جديد
                </button>
                <button
                  type="button"
                  className={mode === "existing" ? "active" : ""}
                  onClick={() => setMode("existing")}
                >
                  منتج موجود
                </button>
              </div>
              {mode === "new" ? (
                <>
                  <label>
                    اسم الصنف
                    <input
                      name="name"
                      required
                      maxLength={150}
                      placeholder="مثال: رول بنر ١٠ أمتار"
                    />
                  </label>
                  <div className="form-row">
                    <label>
                      التصنيف
                      <select name="category">
                        {["طباعة", "إعلانات", "خامات", "أخرى"].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      وحدة البيع والتخزين
                      <input
                        name="unit"
                        required
                        maxLength={40}
                        placeholder="متر، قطعة، رول..."
                      />
                    </label>
                  </div>
                  <label>
                    سعر البيع للوحدة (ج.س)
                    <input
                      name="price"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                    />
                  </label>
                </>
              ) : (
                <label>
                  المنتج
                  <select name="product_id" required defaultValue="">
                    <option value="" disabled>
                      اختر منتجًا غير متتبع
                    </option>
                    {data.products
                      .filter((p) => !p.stock_tracked)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.unit}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label>
                الرصيد الافتتاحي
                <input
                  name="opening_stock"
                  type="number"
                  min="0"
                  step="0.001"
                  defaultValue="0"
                  required
                />
              </label>
            </>
          )}
          {type === "movement" && (
            <>
              <label>
                الصنف
                <select name="product_id" required defaultValue={p?.id || ""}>
                  <option value="" disabled>
                    اختر الصنف
                  </option>
                  {data.products
                    .filter((p) => p.stock_tracked)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — المتاح: {qty(p.stock)} {p.unit}
                      </option>
                    ))}
                </select>
              </label>
              <div className="form-row">
                <label>
                  نوع الحركة
                  <select name="type">
                    <option value="in">وارد / إضافة مخزون</option>
                    <option value="out">صرف / تالف / تسوية نقص</option>
                  </select>
                </label>
                <label>
                  الكمية
                  <input
                    name="quantity"
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                  />
                </label>
              </div>
              <label>
                تاريخ الحركة
                <input
                  name="date"
                  type="date"
                  defaultValue={today()}
                  required
                />
              </label>
              <label>
                سبب الحركة
                <input
                  name="reason"
                  placeholder="شراء خامات، تالف، تسوية جرد..."
                  required
                  maxLength={500}
                />
              </label>
              <div className="info-box">
                الصرف اليدوي لا ينشئ فاتورة بيع أو مصروفًا ماليًا. سجّل المصروف من
                الحسابات عند الحاجة، واستخدم المبيعات للبيع حتى لا تخصم الكمية
                مرتين.
              </div>
            </>
          )}
          {type !== "movement" && (
            <>
              {p && (
                <div className="info-box">
                  {p.name} · الرصيد المتاح {qty(p.stock)} {p.unit}
                </div>
              )}
              <div className="form-row">
                <label>
                  رمز الصنف (اختياري)
                  <input
                    name="sku"
                    maxLength={80}
                    defaultValue={p?.sku || ""}
                    placeholder="PM-001"
                    dir="ltr"
                  />
                </label>
                <label>
                  حد التنبيه
                  <input
                    name="reorder_level"
                    type="number"
                    min="0"
                    step="0.001"
                    defaultValue={p?.reorder_level || 0}
                    required
                  />
                </label>
              </div>
              <label>
                تكلفة الوحدة الحالية (ج.س)
                <input
                  name="cost"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={p?.cost || 0}
                  required
                />
              </label>
              <p className="field-hint">
                تستخدم التكلفة لتقدير قيمة المخزون. تغييرها لا يغيّر فواتير
                سابقة.
              </p>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button className="primary" type="submit" disabled={busy}>
            <Check size={17} />
            {busy ? "جارٍ الحفظ..." : "حفظ البيانات"}
          </button>
          <button
            type="button"
            className="outline"
            disabled={busy}
            onClick={close}
          >
            إلغاء
          </button>
          <span>
            <Warehouse size={14} />
            مخزون متصل بالمبيعات
          </span>
        </div>
      </form>
    </Dialog>
  );
}
