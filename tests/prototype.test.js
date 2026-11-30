import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { startPrototypePreview } from "../scripts/preview-prototype.mjs";

test("prototype is a self-contained HTML file without external assets or production API calls", async () => {
  const html = await readFile("prototype.html", "utf8");
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.equal((html.match(/<\/html>/g) || []).length, 1);
  assert.equal((html.match(/<script>/g) || []).length, 1);
  assert.equal(html.trim().endsWith("</html>"), true);
  assert.match(html, /<title>برو ميديا \| لوحة المعلومات<\/title>/);
  assert.doesNotMatch(
    html,
    /نصمّم أولًا|نبني مساحة واضحة|نبدأ بالهيكل|نموذج تطوير ·|نسخة تصميم تفاعلية|خطوة بخطوة، نحو عمل أفضل/,
  );
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /SIL OPEN FONT LICENSE/);
  const markup = html.replace(/<script>[\s\S]*?<\/script>/, "");
  for (const [, src] of markup.matchAll(/(?:src|href)="([^"]+)"/g))
    assert.ok(src.startsWith("data:") || src.startsWith("#"), src);
  for (const [, src] of html.matchAll(/url\(["']?([^"')]+)["']?\)/g))
    assert.ok(src.startsWith("data:"), src.slice(0, 80));
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(
    script,
    /fetch\(|XMLHttpRequest|WebSocket|indexedDB|\/api\//,
  );
});

test("optional prototype server serves only the standalone HTML, never the production API or project files", async () => {
  const server = await startPrototypePreview({ host: "127.0.0.1", port: 0 });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const expected = await readFile("prototype.html", "utf8");
    for (const pathname of ["/", "/prototype.html"]) {
      const r = await fetch(base + pathname);
      assert.equal(r.status, 200);
      assert.match(r.headers.get("content-type"), /text\/html/);
      assert.equal(r.headers.get("cache-control"), "no-store");
      assert.equal(r.headers.get("set-cookie"), null);
      assert.equal(await r.text(), expected);
    }
    for (const pathname of [
      "/api/auth/session",
      "/api/dashboard",
      "/data/bromedia.sqlite",
      "/server.js",
      "/package.json",
      "/.git/config",
    ])
      assert.equal((await fetch(base + pathname)).status, 404, pathname);
    assert.equal((await fetch(base, { method: "POST" })).status, 405);
    const head = await fetch(base, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
});
