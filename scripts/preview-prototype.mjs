// Optional static preview for the single-file prototype. No application imports,
// authentication, dependencies, database access or production API routes.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const prototype = fileURLToPath(new URL("../prototype.html", import.meta.url));
export async function startPrototypePreview({
  port = Number(process.env.PORT || 3000),
  host = "0.0.0.0",
} = {}) {
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const pathname = new URL(req.url, "http://preview.invalid").pathname;
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    if (!["/", "/prototype.html"].includes(pathname)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    try {
      const html = await readFile(prototype);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": html.length,
      });
      res.end(req.method === "HEAD" ? undefined : html);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Unable to read prototype.html");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return server;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startPrototypePreview()
    .then((server) => {
      console.log(
        `PRO MEDIA prototype: http://0.0.0.0:${server.address().port} — no login, no database`,
      );
      const close = () => {
        server.close();
        server.closeAllConnections();
      };
      process.once("SIGINT", close);
      process.once("SIGTERM", close);
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
