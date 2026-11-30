// Tests authenticate through the real setup/login endpoints. No auth bypass.
export const testAdmin = {
  username: "test-admin",
  password: "Test-Only-Admin-Password-2026",
  name: "مدير الاختبار",
};
export function authenticatedFetch() {
  let cookie = "";
  const request = (url, options = {}) =>
    fetch(url, {
      ...options,
      headers: {
        connection: "close",
        ...options.headers,
        ...(cookie ? { cookie } : {}),
      },
    });
  request.login = async (base) => {
    const status = await fetch(base + "/api/auth/session", {
      headers: { connection: "close" },
    }).then((r) => r.json());
    if (status.setup) {
      const r = await fetch(base + "/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", connection: "close" },
        body: JSON.stringify(testAdmin),
      });
      if (!r.ok) throw new Error(await r.text());
    }
    const r = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", connection: "close" },
      body: JSON.stringify(testAdmin),
    });
    if (!r.ok) throw new Error(await r.text());
    cookie = r.headers.get("set-cookie").split(";")[0];
  };
  return request;
}
