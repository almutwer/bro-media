import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  ArrowDownLeft,
  CalendarDays,
  RefreshCw,
  Layers3,
  Check,
  WifiOff,
} from "lucide-react";
import { api } from "./api.js";

const date = (value) =>
  new Intl.DateTimeFormat("ar-SD", {
    dateStyle: "full",
    timeZone: "Africa/Khartoum",
  }).format(value);
const time = (value) =>
  new Intl.DateTimeFormat("ar-SD", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Khartoum",
  }).format(value);

export default function Dashboard({ user, expired }) {
  const [state, setState] = useState({
    status: "loading",
    checkedAt: null,
    error: "",
  });
  const [now, setNow] = useState(() => new Date());
  const pending = useRef(false);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setState((previous) => ({ ...previous, status: "loading", error: "" }));
    try {
      const result = await api("dashboard");
      if (result.stage !== "foundation" || !Array.isArray(result.widgets))
        throw new Error("استجابة غير متوقعة من الخادم");
      if (alive.current)
        setState({ status: "ready", checkedAt: new Date(), error: "" });
    } catch (error) {
      if (alive.current) {
        setState({ status: "error", checkedAt: null, error: error.message });
        if (error.status === 401) await expired();
      }
    } finally {
      pending.current = false;
    }
  }, [expired]);
  useEffect(() => {
    alive.current = true;
    refresh();
    const tick = setInterval(() => setNow(new Date()), 60000);
    return () => {
      alive.current = false;
      clearInterval(tick);
    };
  }, [refresh]);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">نظرة عامة</span>
          <h1>
            لوحة المعلومات<span className="heading-dot">.</span>
          </h1>
          <p>مساحتك لمتابعة العمل، من مكان واحد.</p>
        </div>
        <div className="today">
          <CalendarDays size={20} />
          <time dateTime={now.toISOString()}>{date(now)}</time>
        </div>
      </div>
      <section className="welcome-panel" aria-labelledby="welcome-title">
        <div className="welcome-copy">
          <span className="welcome-kicker">
            <span />
            بداية مرتبة لكل يوم
          </span>
          <h2 id="welcome-title">أهلًا بك، {user.name}</h2>
          <p>
            هنا تبدأ صورة عملك الكاملة.
            <br />
            نبني مساحة واضحة، تُظهر لك ما يهمّك فقط.
          </p>
          <span className="welcome-footnote">
            برو ميديا <ArrowDownLeft size={18} />
          </span>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-tile">
            <img src="/pro-media-symbol.png" alt="" />
          </div>
          <span className="art-spark spark-one" />
          <span className="art-spark spark-two" />
        </div>
      </section>
      <section className="overview-section" aria-labelledby="overview-title">
        <div className="section-heading">
          <div>
            <span className="section-icon">
              <LayoutDashboard size={21} />
            </span>
            <h2 id="overview-title">ملخص مساحة العمل</h2>
          </div>
          <span className="subtle-label">لوحة المعلومات</span>
        </div>
        <div className="dashboard-empty">
          <div className="empty-illustration" aria-hidden="true">
            <Layers3 size={39} strokeWidth={1.4} />
            <span>
              <Check size={13} strokeWidth={3} />
            </span>
          </div>
          <h3>مساحة جاهزة لما هو قادم</h3>
          <p>
            لا توجد ملخصات مضافة بعد.
            <br />
            ستظهر مؤشرات كل قسم هنا عندما نضيفه إلى النظام.
          </p>
          <div className="empty-divider" />
          <span className="empty-note">
            واجهة هادئة الآن، ومعلومات مفيدة في كل خطوة لاحقة.
          </span>
        </div>
      </section>
      <div className="connection-bar">
        <div className={`connection-status ${state.status}`} role="status">
          {state.status === "error" ? (
            <WifiOff size={17} />
          ) : (
            <span className="status-dot" />
          )}
          <span>
            {state.status === "loading"
              ? "جارٍ التحقق من الاتصال بالخادم…"
              : state.status === "ready"
                ? "تم الاتصال بخادم مساحة العمل"
                : "تعذر تحديث الاتصال بالخادم"}
          </span>
          {state.checkedAt && <small>آخر تحقق {time(state.checkedAt)}</small>}
        </div>
        <button
          className="text-button"
          disabled={state.status === "loading"}
          onClick={refresh}
        >
          <RefreshCw
            size={16}
            className={state.status === "loading" ? "spinning" : ""}
          />
          تحديث الاتصال
        </button>
      </div>
      {state.error && (
        <p role="alert" className="error-message">
          {state.error}
        </p>
      )}
    </>
  );
}
