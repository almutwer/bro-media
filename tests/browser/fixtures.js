import { test as base, expect } from "@playwright/test";
export { expect };
export const password = "Browser-Test-Password-2026";
export const test = base.extend({
  authenticated: [
    async ({ context, request }, use) => {
      const status = await (await request.get("/api/auth/session")).json();
      if (status.setup) {
        const r = await request.post("/api/auth/setup", {
          data: { username: "browser-admin", name: "مدير المتصفح", password },
        });
        expect(r.ok()).toBe(true);
      }
      for (const client of [context.request, request]) {
        const r = await client.post("/api/auth/login", {
          data: { username: "browser-admin", password },
        });
        expect(r.ok()).toBe(true);
      }
      await use();
    },
    { auto: true },
  ],
});
