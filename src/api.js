export async function api(url, body, method = "POST") {
  let response;
  try {
    response = await fetch("/api/" + url, {
      credentials: "same-origin",
      ...(body === undefined
        ? {}
        : {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    throw new Error("تعذر الوصول إلى الخادم. تحقق من الاتصال ثم أعد المحاولة.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(new Error("تعذر قراءة استجابة الخادم"), {
      status: response.status,
    });
  }
  if (!response.ok)
    throw Object.assign(new Error(data.error || "تعذرت العملية"), {
      status: response.status,
    });
  return data;
}
