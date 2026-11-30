import React, { useState } from "react";
import { Dialog } from "./Commerce.jsx";
export const Field = ({ label, children, ...props }) => (
  <label>
    <span>{label}</span>
    {children ? (
      React.cloneElement(children, { "aria-label": label })
    ) : (
      <input {...props} aria-label={label} />
    )}
  </label>
);
export const Empty = ({ children }) => (
  <p className="ops-empty">{children || "لا توجد سجلات بعد"}</p>
);
export function Submit({ busy, label = "حفظ البيانات" }) {
  return (
    <button className="primary" type="submit" disabled={busy}>
      {busy ? "جارٍ الحفظ…" : label}
    </button>
  );
}
export function FormModal({ title, close, save, children, wide = false }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog title={title} close={close} busy={busy} wide={wide}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const body = Object.fromEntries(new FormData(e.currentTarget));
          setBusy(true);
          setError("");
          try {
            await save(body);
            close();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="modal-body ops-form">
          {children}
          {error && (
            <p role="alert" className="ops-error">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="outline"
            disabled={busy}
            onClick={close}
          >
            إلغاء
          </button>
          <Submit busy={busy} />
        </div>
      </form>
    </Dialog>
  );
}
