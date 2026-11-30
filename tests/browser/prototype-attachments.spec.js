import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
const file = pathToFileURL(path.resolve("prototype.html")).href + "#reception";
const recordsKey = "promedia.prototype.reception.v1";
const draftsKey = "promedia.prototype.reception.drafts.v1";
const dbName = "promedia.prototype.order-files.v1";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1sAAAAASUVORK5CYII=",
  "base64",
);
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF");
const imageFile = { name: "تصميم.png", mimeType: "image/png", buffer: png };
const pdfFile = {
  name: "مقاسات.pdf",
  mimeType: "application/pdf",
  buffer: pdf,
};
const dialog = (p) => p.getByRole("dialog");
async function newOrder(page) {
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
}
async function fillOrder(page) {
  await dialog(page)
    .getByLabel("اسم العميل", { exact: true })
    .fill("عميل المرفقات");
  await dialog(page)
    .getByLabel("اسم العمل", { exact: true })
    .fill("طباعة من الملفات المرفقة");
  await dialog(page)
    .getByLabel("القسم المختص", { exact: true })
    .selectOption("paper");
  await dialog(page)
    .getByLabel("وصف البند 1", { exact: true })
    .fill("البند الأول");
  await dialog(page).getByLabel("سعر الوحدة 1", { exact: true }).fill("25");
}
async function attach(page, files, index = 1) {
  await dialog(page)
    .getByLabel(`إرفاق مستند للبند ${index}`, { exact: true })
    .setInputFiles(files);
  await expect(
    dialog(page)
      .locator("[data-upload-status]")
      .nth(index - 1),
  ).toHaveText("تم إرفاق الملفات محليًا");
}
async function close(page) {
  await dialog(page)
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
}
async function download(page, name, bytes) {
  const event = page.waitForEvent("download");
  await dialog(page)
    .getByRole("button", { name: `تنزيل ${name}`, exact: true })
    .click();
  const saved = await event;
  expect(saved.suggestedFilename()).toBe(name);
  expect(await readFile(await saved.path())).toEqual(bytes);
}

test("each order line accepts files offline, autosaves references, restores blobs and routes without losing them", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(file);
  await newOrder(page);
  await fillOrder(page);
  await attach(page, [imageFile, pdfFile]);
  await dialog(page)
    .getByRole("button", { name: "معاينة تصميم.png", exact: true })
    .click();
  await expect(dialog(page).locator("[data-file-preview] img")).toBeVisible();
  expect(
    await dialog(page)
      .locator("[data-file-preview] img")
      .evaluate((img) => img.complete && img.naturalWidth > 0),
  ).toBe(true);
  await dialog(page)
    .getByRole("button", { name: /إضافة بند/ })
    .click();
  await dialog(page)
    .getByLabel("وصف البند 2", { exact: true })
    .fill("البند الثاني");
  await dialog(page).getByLabel("سعر الوحدة 2", { exact: true }).fill("10");
  await attach(page, { ...imageFile, name: "نسخة ثانية.png" }, 2);
  await close(page);
  await page.reload();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(dialog(page).locator("[data-line]").nth(0)).toContainText(
    "مقاسات.pdf",
  );
  await expect(dialog(page).locator("[data-line]").nth(1)).toContainText(
    "نسخة ثانية.png",
  );
  await download(page, "مقاسات.pdf", pdf);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "تفاصيل الطلب ORD-0001" }),
  ).toBeVisible();
  await expect(dialog(page).locator(".order-file-group")).toHaveCount(2);
  await download(page, "تصميم.png", png);
  const stored = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    recordsKey,
  );
  expect(stored.orders[0].items[0].attachments).toHaveLength(2);
  expect(stored.orders[0].items[1].attachments).toHaveLength(1);
  expect(JSON.stringify(stored)).not.toContain("base64");
  expect(stored.orders[0].items[0].attachments[0].size).toBe(png.length);
  await dialog(page)
    .getByRole("button", { name: "إرسال للقسم", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await page.reload();
  await page.getByRole("button", { name: "التفاصيل", exact: true }).click();
  await download(page, "مقاسات.pdf", pdf);
  await expect(
    dialog(page).getByRole("button", { name: /إزالة .* من البند/ }),
  ).toHaveCount(0);
  await dialog(page)
    .getByRole("button", { name: "إصدار فاتورة", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "إصدار الفاتورة", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "الفاتورة INV-0001" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("editing an order retains existing files, removes only the chosen reference, and supports additional file versions", async ({
  page,
}) => {
  await page.goto(file);
  await newOrder(page);
  await fillOrder(page);
  await attach(page, imageFile);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "تعديل الطلب", exact: true })
    .click();
  await expect(dialog(page)).toContainText("تصميم.png");
  await attach(page, pdfFile);
  page.once("dialog", (prompt) => prompt.accept());
  await dialog(page)
    .getByRole("button", { name: "إزالة تصميم.png من البند", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("button", { name: "تنزيل تصميم.png", exact: true }),
  ).toHaveCount(0);
  await close(page);
  const old = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    recordsKey,
  );
  expect(old.orders[0].items[0].attachments[0].name).toBe("تصميم.png");
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(dialog(page).locator(".order-attachments")).toContainText(
    "مقاسات.pdf",
  );
  await expect(dialog(page).locator(".order-attachments")).not.toContainText(
    "تصميم.png",
  );
  await download(page, "مقاسات.pdf", pdf);
});

test("unsupported, disguised, oversized and excessive attachments are rejected without losing accepted files", async ({
  page,
}) => {
  await page.goto(file);
  await newOrder(page);
  await attach(page, imageFile);
  const picker = dialog(page).getByLabel("إرفاق مستند للبند 1", {
    exact: true,
  });
  for (const candidate of [
    {
      name: "خطير.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg onload="alert(1)"/>'),
    },
    {
      name: "مزيف.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("<html><script>alert(1)</script></html>"),
    },
    { name: "نوع خاطئ.png", mimeType: "image/png", buffer: pdf },
    {
      name: "كبير.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(20 * 1024 * 1024 + 1),
    },
    { name: "فارغ.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) },
  ]) {
    await picker.setInputFiles(candidate);
    await expect(dialog(page).getByRole("alert")).toContainText(
      "تعذر إرفاق المستند",
    );
    await expect(
      dialog(page).getByRole("button", {
        name: "تنزيل تصميم.png",
        exact: true,
      }),
    ).toHaveCount(1);
    await expect(
      dialog(page).getByRole("button", {
        name: `تنزيل ${candidate.name}`,
        exact: true,
      }),
    ).toHaveCount(0);
  }
  await picker.setInputFiles(
    Array.from({ length: 5 }, (_, index) => ({
      ...pdfFile,
      name: `${index}.pdf`,
    })),
  );
  await expect(dialog(page).getByRole("alert")).toContainText(
    "5 مرفقات لكل بند",
  );
  const draft = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    draftsKey,
  );
  expect(draft.entries[0].body.items[0].attachments).toHaveLength(1);
});

test("a failed binary write never creates a phantom attachment and does not discard existing form input", async ({
  page,
}) => {
  await page.addInitScript((dbName) => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (store, mode, ...args) {
      if (this.name === dbName && mode === "readwrite")
        throw new DOMException("No room", "QuotaExceededError");
      return transaction.call(this, store, mode, ...args);
    };
  }, dbName);
  await page.goto(file);
  await newOrder(page);
  await fillOrder(page);
  await dialog(page)
    .getByLabel("إرفاق مستند للبند 1", { exact: true })
    .setInputFiles(imageFile);
  await expect(dialog(page).getByRole("alert")).toContainText(
    "تعذر إرفاق المستند",
  );
  await expect(
    dialog(page).getByLabel("اسم العميل", { exact: true }),
  ).toHaveValue("عميل المرفقات");
  await expect(
    dialog(page).getByRole("button", { name: "تنزيل تصميم.png", exact: true }),
  ).toHaveCount(0);
  await close(page);
  await page.reload();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await expect(
    dialog(page).getByLabel("اسم العميل", { exact: true }),
  ).toHaveValue("عميل المرفقات");
});

test("missing binary files show a useful error instead of claiming a successful download", async ({
  page,
}) => {
  await page.goto(file);
  await newOrder(page);
  await attach(page, pdfFile);
  await close(page);
  await page.reload();
  await page.evaluate(
    (dbName) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(dbName, 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction("files", "readwrite");
          tx.objectStore("files").clear();
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
        };
      }),
    dbName,
  );
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await dialog(page)
    .getByRole("button", { name: "تنزيل مقاسات.pdf", exact: true })
    .click();
  await expect(dialog(page).getByRole("alert")).toContainText(
    "ملف المرفق غير متاح",
  );
});

test("upload in progress blocks closing, saving and removing its line until durable storage completes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () {
      return new Promise((resolve, reject) => {
        window.finishAttachment = () =>
          original.call(this).then(resolve, reject);
      });
    };
  });
  await page.goto(file);
  await newOrder(page);
  await fillOrder(page);
  await dialog(page)
    .getByLabel("إرفاق مستند للبند 1", { exact: true })
    .setInputFiles(imageFile);
  await expect(dialog(page).locator("[data-upload-status]")).toHaveText(
    "جارٍ التحقق من الملفات وحفظها…",
  );
  await close(page);
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("alert")).toContainText(
    "انتظر اكتمال إرفاق الملفات",
  );
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  expect(await page.evaluate((k) => localStorage.getItem(k), recordsKey)).toBe(
    null,
  );
  await page.evaluate(() => window.finishAttachment());
  await expect(dialog(page).locator("[data-upload-status]")).toHaveText(
    "تم إرفاق الملفات محليًا",
  );
  await close(page);
  await page.reload();
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await download(page, "تصميم.png", png);
});

test("image names are escaped, attachments fit narrow screens, and direct invoices have no order file picker", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(file);
  await newOrder(page);
  const name = "<img onerror='window.badFile=true'>.png";
  await attach(page, { ...imageFile, name });
  await expect(dialog(page).locator(".attachment-name")).toContainText(name);
  expect(await page.evaluate(() => window.badFile)).toBeUndefined();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await close(page);
  await page
    .getByRole("button", { name: "فاتورة بيع مباشر", exact: true })
    .first()
    .click();
  await expect(dialog(page).locator("[data-file-input]")).toHaveCount(0);
  await close(page);
});

test("unavailable IndexedDB reports a file error but plain order saving still works", async ({
  page,
}) => {
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException("Storage disabled", "SecurityError");
    };
  });
  await page.goto(file);
  await newOrder(page);
  await fillOrder(page);
  await dialog(page)
    .getByLabel("إرفاق مستند للبند 1", { exact: true })
    .setInputFiles(pdfFile);
  await expect(dialog(page).getByRole("alert")).toContainText(
    "تعذر إرفاق المستند",
  );
  await expect(
    dialog(page).getByRole("button", { name: "تنزيل مقاسات.pdf", exact: true }),
  ).toHaveCount(0);
  await dialog(page)
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: "تفاصيل الطلب ORD-0001" }),
  ).toBeVisible();
});

test("cleanup removes aged orphan binaries but preserves every file still referenced by a draft", async ({
  page,
}) => {
  await page.goto(file);
  await newOrder(page);
  await attach(page, pdfFile);
  await close(page);
  await page.evaluate(
    (dbName) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName, 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction("files", "readwrite"),
            store = tx.objectStore("files");
          const old = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
          const cursor = store.openCursor();
          cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) return;
            entry.update({ ...entry.value, createdAt: old });
            entry.continue();
          };
          store.add({
            id: "old-orphan",
            blob: new Blob(["orphan"]),
            createdAt: old,
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    dbName,
  );
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(
        (dbName) =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open(dbName, 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result,
                tx = db.transaction("files", "readonly"),
                req = tx.objectStore("files").getAllKeys();
              let keys;
              req.onsuccess = () => {
                keys = req.result;
              };
              tx.oncomplete = () => {
                db.close();
                resolve(keys);
              };
            };
          }),
        dbName,
      ),
    )
    .toHaveLength(1);
  await page.getByRole("tab", { name: /^المسودات / }).click();
  await page.getByRole("button", { name: "استكمال", exact: true }).click();
  await download(page, "مقاسات.pdf", pdf);
});
