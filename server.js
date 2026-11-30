import express from "express";
import { setupAuth } from "./auth.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// Foundation only: existing business tables are neither migrated nor deleted.
export async function startServer(options = {}) {
  const app = express();
  let port = Number(options.port ?? process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("Invalid server port");
  const host = options.host ?? process.env.HOST ?? "0.0.0.0";
  let vite;
  const dataDir = path.resolve(
    options.dataDir ?? process.env.DATA_DIR ?? "data",
  );
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "bromedia.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
  );
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/api/desktop-health", (_req, res) =>
    res.json({ ok: true, appId: "sd.promedia.office", protocol: 1 }),
  );
  setupAuth(db, app, dataDir);
  app.get("/api/dashboard", (_req, res) =>
    res.json({ stage: "foundation", widgets: [] }),
  );
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "المسار غير موجود" }),
  );
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({
      error: status >= 500 ? "تعذرت العملية على الخادم" : err.message,
    });
  });
  // Development middleware must never expose the live SQLite DB or setup secret.
  app.use((req, res, next) => {
    let pathname;
    try {
      pathname = decodeURIComponent(req.path);
    } catch {
      return res.sendStatus(400);
    }
    if (
      /\.sqlite(?:-(?:wal|shm))?(?:$|[/?])|(?:^|\/)setup-token\.txt$/i.test(
        pathname,
      )
    )
      return res.sendStatus(403);
    next();
  });
  if (options.dev ?? process.argv.includes("--dev")) {
    const { createServer } = await import("vite");
    vite = await createServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        fs: {
          deny: [
            ".env",
            ".env.*",
            "**/*.{crt,pem}",
            "**/.git/**",
            "**/*.sqlite*",
            "**/setup-token.txt",
            "**/.arena/**",
          ],
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(rootDir, "dist")));
    app.get("*", (req, res) =>
      res.sendFile(path.join(rootDir, "dist/index.html")),
    );
  }
  const server = app.listen(port, host);
  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
  } catch (error) {
    if (vite) await vite.close();
    db.close();
    throw error;
  }
  const actualPort = server.address().port;
  port = actualPort;
  console.log(`Bro Media ready on http://${host}:${actualPort}`);
  let closing;
  return {
    port: actualPort,
    host,
    dataDir,
    url: `http://127.0.0.1:${actualPort}`,
    close() {
      if (!closing)
        closing = (async () => {
          if (vite) await vite.close();
          const timeout = setTimeout(() => server.closeAllConnections(), 5000);
          timeout.unref();
          try {
            await new Promise((resolve, reject) =>
              server.close((error) => (error ? reject(error) : resolve())),
            );
          } finally {
            clearTimeout(timeout);
            db.close();
          }
        })();
      return closing;
    },
  };
}

// Importing from Electron must not open a second server or use the install folder
// for writable data. The normal web CLI still works exactly as before.
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startServer()
    .then((instance) => {
      const stop = () =>
        instance.close().then(
          () => process.exit(0),
          (error) => {
            console.error(error);
            process.exit(1);
          },
        );
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    })
    .catch((error) => {
      console.error(
        error.code === "EADDRINUSE"
          ? "Port is already in use. Stop the other server or change PORT."
          : error,
      );
      process.exitCode = 1;
    });
}
