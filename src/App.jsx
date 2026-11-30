import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import { api } from "./api.js";
import Dashboard from "./Dashboard.jsx";

function Login({ setup, done }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  return (
    <main className="login-page">
      <section className="login-story" aria-label="برو ميديا">
        <img src="/pro-media-logo.png" alt="برو ميديا" />
        <div>
          <span className="eyebrow">PRO MEDIA WORKSPACE</span>
          <h1>
            مساحة واحدة.
            <br />
            بداية منظّمة.
          </h1>
          <p>أهلًا بك في مساحة عمل برو ميديا.</p>
        </div>
        <small>محلي على جهازك، متصل بفريقك.</small>
      </section>
      <section className="login-form-panel">
        <form
          className="login-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (submitting.current) return;
            submitting.current = true;
            setBusy(true);
            setError("");
            const body = Object.fromEntries(new FormData(event.currentTarget));
            try {
              if (setup) await api("auth/setup", body);
              await api("auth/login", body);
              await done();
            } catch (e) {
              setError(e.message);
              // Setup may have succeeded even if the following login lost connection.
              await done();
            } finally {
              submitting.current = false;
              setBusy(false);
            }
          }}
        >
          <span className="login-icon">
            <ShieldCheck size={26} />
          </span>
          <h2>{setup ? "إعداد مدير النظام" : "تسجيل الدخول"}</h2>
          <p>
            {setup
              ? "أنشئ حسابك الأول لبدء مساحة العمل. لا توجد كلمة مرور افتراضية."
              : "مرحبًا بعودتك. سجّل الدخول إلى مساحة عملك."}
          </p>
          <fieldset disabled={busy}>
            {setup && (
              <label>
                اسم المدير
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                />
              </label>
            )}
            <label>
              اسم الدخول
              <input
                name="username"
                dir="ltr"
                autoComplete="username"
                required
                pattern="[A-Za-z0-9_.\-]{3,40}"
                minLength={3}
                maxLength={40}
              />
            </label>
            <label>
              كلمة المرور
              <input
                name="password"
                type="password"
                dir="ltr"
                autoComplete={setup ? "new-password" : "current-password"}
                required
                minLength={10}
                maxLength={128}
              />
            </label>
            {setup && (
              <>
                <label>
                  رمز الإعداد للاتصال عن بعد
                  <input name="setup_token" dir="ltr" autoComplete="off" />
                </label>
                <small>
                  اتركه فارغًا على جهاز الخادم. للتهيئة عن بعد، استخدم ملف
                  setup-token.txt في مجلد بيانات الخادم.
                </small>
              </>
            )}
            {error && (
              <p role="alert" className="error-message">
                {error}
              </p>
            )}
            <button className="primary-button" type="submit">
              {busy
                ? "جارٍ الاتصال…"
                : setup
                  ? "إنشاء الحساب والدخول"
                  : "دخول مساحة العمل"}
              <ArrowLeft size={19} />
            </button>
          </fieldset>
          <small className="login-note">
            دخول بحسابك · بياناتك تبقى على الخادم المحلي
          </small>
        </form>
      </section>
    </main>
  );
}

function Workspace({ user, expired }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const menuButton = useRef(null);
  useEffect(() => {
    const escape = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);
  return (
    <div className="workspace" dir="rtl">
      <a href="#main-content" className="skip-link">
        انتقل إلى المحتوى
      </a>
      <aside
        id="workspace-sidebar"
        className={`sidebar ${menuOpen ? "is-open" : ""}`}
        aria-label="القائمة الرئيسية"
      >
        <a className="brand" href="/" aria-label="برو ميديا — الرئيسية">
          <img src="/pro-media-logo.png" alt="برو ميديا" />
        </a>
        <div className="workspace-label">
          <span className="workspace-dot" />
          مساحة العمل
        </div>
        <nav aria-label="أقسام النظام">
          <a
            href="#main-content"
            aria-current="page"
            className="nav-item"
            onClick={() => setMenuOpen(false)}
          >
            <LayoutDashboard size={21} />
            <span>لوحة المعلومات</span>
            <span className="nav-active-dot" />
          </a>
        </nav>
        <div className="sidebar-bottom">
          <img src="/pro-media-symbol.png" alt="" />
          <strong>خطوة بخطوة، نحو عمل أفضل.</strong>
          <span>برو ميديا · PRO MEDIA</span>
        </div>
      </aside>
      {menuOpen && (
        <button
          className="sidebar-overlay"
          aria-label="إغلاق القائمة"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <div className="workspace-body">
        <header className="topbar">
          <div className="topbar-location">
            <button
              ref={menuButton}
              className="icon-button mobile-menu"
              aria-label={
                menuOpen ? "إغلاق القائمة الرئيسية" : "فتح القائمة الرئيسية"
              }
              aria-expanded={menuOpen}
              aria-controls="workspace-sidebar"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X size={23} /> : <Menu size={23} />}
            </button>
            <span>مساحة العمل</span>
            <span className="breadcrumb-divider">/</span>
            <strong>لوحة المعلومات</strong>
          </div>
          <div className="account">
            <span className="avatar" aria-hidden="true">
              {user.name.slice(0, 1)}
            </span>
            <div>
              <strong>{user.name}</strong>
              <span>
                {user.role === "admin" ? "مدير النظام" : "حساب مستخدم"}
              </span>
            </div>
            <button
              className="icon-button logout"
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
              disabled={leaving}
              onClick={async () => {
                if (leaving) return;
                setLeaving(true);
                setError("");
                try {
                  await api("auth/logout", {});
                  await expired();
                } catch (e) {
                  if (e.status === 401) await expired();
                  else setError(e.message);
                } finally {
                  setLeaving(false);
                }
              }}
            >
              <LogOut size={20} />
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {error && (
            <p role="alert" className="error-message">
              {error}
            </p>
          )}
          <Dashboard user={user} expired={expired} />
        </main>
        <footer className="workspace-footer">
          <span>
            برو ميديا <span aria-hidden="true">©</span>{" "}
            {new Date().getFullYear()}
          </span>
          <span>مساحة عمل تنمو معك</span>
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState("");
  const check = useCallback(async () => {
    try {
      const value = await api("auth/session");
      setSession(value);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    check();
  }, [check]);
  if (error)
    return (
      <main className="connection-screen">
        <img src="/pro-media-logo.png" alt="برو ميديا" />
        <h1>تعذر الاتصال بمساحة العمل</h1>
        <p role="alert">{error}</p>
        <button className="primary-button" onClick={check}>
          إعادة المحاولة
        </button>
      </main>
    );
  if (!session)
    return (
      <main className="connection-screen" role="status">
        جارٍ الاتصال بمساحة العمل…
      </main>
    );
  if (!session.user) return <Login setup={session.setup} done={check} />;
  return (
    <Workspace key={session.user.id} user={session.user} expired={check} />
  );
}
