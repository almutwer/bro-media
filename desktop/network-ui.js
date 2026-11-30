/* The only privileges exposed here are narrow network-settings operations.
   This script runs in the packaged file page, never in the shop renderer. */
const api = window.proMediaNetwork;
const form = document.querySelector("#network-form");
const status = document.querySelector("#status");
const port = document.querySelector("#port");
const url = document.querySelector("#server-url");
const save = document.querySelector("#save");
const test = document.querySelector("#test");
let busy = false;
function mode() {
  return form.querySelector('input[name="mode"]:checked')?.value;
}
function update() {
  document.querySelector("#server-fields").hidden = mode() !== "server";
  document.querySelector("#client-fields").hidden = mode() !== "client";
}
function message(text, error = false) {
  status.textContent = text;
  status.dataset.error = String(error);
}
function setBusy(value) {
  busy = value;
  save.disabled = value;
  test.disabled = value;
}
form.addEventListener("change", update);
test.addEventListener("click", async () => {
  if (busy) return;
  setBusy(true);
  message("جارٍ اختبار الاتصال…");
  try {
    const result = await api.test(url.value);
    message(
      result.ok ? "تم الاتصال بخادم برو ميديا بنجاح" : result.error,
      !result.ok,
    );
  } catch {
    message("تعذر اختبار الاتصال", true);
  } finally {
    setBusy(false);
  }
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  setBusy(true);
  message("جارٍ التحقق وحفظ الإعدادات…");
  try {
    const config = {
      mode: mode(),
      serverPort: Number(port.value),
      serverURL: url.value.trim(),
    };
    const result = await api.save(config);
    message(
      result.ok ? "تم الحفظ. جارٍ إعادة تشغيل برو ميديا…" : result.error,
      !result.ok,
    );
    if (!result.ok) setBusy(false);
  } catch {
    message("تعذر حفظ الإعدادات؛ لم تُحذف البيانات", true);
    setBusy(false);
  }
});
async function init() {
  try {
    const state = await api.state();
    form.querySelector(`input[value="${state.config.mode}"]`).checked = true;
    port.value = state.config.serverPort;
    url.value = state.config.serverURL;
    document.querySelector("#addresses").textContent = state.urls.length
      ? `عناوين الجهاز الرئيسي: ${state.urls.join(" — ")}`
      : "";
    if (state.error) message(state.error, true);
    update();
  } catch {
    message("تعذر تحميل الإعدادات. أعد فتح النافذة من قائمة الشبكة.", true);
    save.disabled = true;
  }
}
init();
