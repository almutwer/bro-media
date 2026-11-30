export async function api(url, body, method = "POST") {
  const r = await fetch(
    "/api/" + url,
    body === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok)
    throw Object.assign(new Error(data.error || "تعذرت العملية"), {
      status: r.status,
    });
  return data;
}
