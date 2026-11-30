import { test, expect } from "./fixtures.js";
const go = (page, name) =>
  page.locator(".sidebar").getByRole("button", { name, exact: true }).click();

async function invoiceFixture(page, long = false) {
  // Preview-only fixture: never writes financial data to the test workspace.
  await page.route("**/api/data", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.invoices = [
      {
        id: 99999,
        number: "PM-2026-099999",
        date: "2026-11-28",
        status: "issued",
        subtotal: 156000,
        discount: 6000,
        total: 150000,
        paid: 100000,
        notes: "يرجى مراجعة تفاصيل الفاتورة عند الاستلام.",
        customer_id: 1,
        customer: {
          name: "عميل اختبار القراءة",
          company: "شركة اختبار",
          phone: "0912345678",
        },
        seller: {
          company: "برو ميديا",
          tagline: "برو ميديا للدعاية والإعلان",
          address: "الخرطوم — عنوان اختبار",
          phone: "0912345678",
          footer: "شكرًا لثقتكم في برو ميديا. نسعد دائمًا بالتعامل معكم.",
        },
        items: [
          {
            id: 1,
            name: "طباعة بنرات",
            quantity: 8,
            unit: "متر",
            price: 12000,
            total: 96000,
          },
          {
            id: 2,
            name: "تصميم مطبوعات دعائية",
            quantity: 2,
            unit: "تصميم",
            price: 30000,
            total: 60000,
          },
        ],
      },
    ];
    if (long)
      data.invoices[0].items = Array.from({ length: 45 }, (_, index) => ({
        id: index + 1,
        name: `خدمة طباعة وتصميم رقم ${index + 1}`,
        quantity: 1,
        unit: "خدمة",
        price: 1000,
        total: 1000,
      }));
    await route.fulfill({ json: data });
  });
}

test("operational screens keep local Arabic fonts and readable full-size text", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await go(page, "الاستقبال والطلبات");
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page
      .locator("body")
      .evaluate((el) => getComputedStyle(el).fontFamily),
  ).toContain("Noto Sans Arabic");
  expect(
    await page.evaluate(() =>
      document.fonts.check('500 18px "Noto Sans Arabic"', "برو ميديا"),
    ),
  ).toBe(true);
  expect(
    await page
      .locator("body")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBe(18);
  expect(
    await page
      .locator("td")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(17);
  const ratios = await page.evaluate(() => {
    const lum = (color) => {
      const c = color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number)
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    };
    return [
      [".primary", 4.5],
      ["th", 7],
    ].map(([s, min]) => {
      const e = document.querySelector(s),
        style = getComputedStyle(e);
      const fg = lum(style.color),
        bg = lum(style.backgroundColor);
      return {
        s,
        min,
        r: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
      };
    });
  });
  for (const x of ratios) expect(x.r, x.s).toBeGreaterThanOrEqual(x.min);
});

test("phone pages and production input forms fit a 320-pixel viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  const fits = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  for (const name of [
    "الاستقبال والطلبات",
    "لوحة التحكم",
    "التطبيقات",
    "الطباعة الورقية",
    "ماكينة طباعة اللافتات",
    "المخزون",
    "المبيعات والفواتير",
    "العملاء",
    "الخدمات والمنتجات",
    "الموظفون",
    "الحضور والإجازات",
    "المالية والتقارير",
    "المستخدمون والصلاحيات",
    "الإعدادات والنسخ الاحتياطي",
  ]) {
    await page.getByRole("button", { name: "فتح القائمة" }).click();
    await go(page, name);
    await expect(page.locator("h1")).toHaveText(name);
    expect(await fits(), name).toBe(true);
  }
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await go(page, "الاستقبال والطلبات");
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await fits()).toBe(true);
  expect(
    await dialog
      .getByLabel("عنوان الطلب", { exact: true })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  await dialog.getByLabel("قسم الإنتاج", { exact: true }).selectOption("paper");
  expect(await fits()).toBe(true);
  await dialog.getByRole("button", { name: "إلغاء", exact: true }).click();
});

test("invoice printing remains legible and a normal two-line invoice fits one A4 page", async ({
  page,
}) => {
  await invoiceFixture(page);
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await go(page, "المبيعات والفواتير");
  await page
    .locator("tbody tr")
    .filter({ hasText: "عميل اختبار القراءة" })
    .click();
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: "print" });
  expect(
    await page
      .locator(".invoice-items-table td")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  await expect(page.locator(".invoice-toolbar")).toBeHidden();
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(
    (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length,
  ).toBe(1);
});

test("long invoices continue onto additional A4 pages without fixed-height clipping", async ({
  page,
}) => {
  await invoiceFixture(page, true);
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await go(page, "المبيعات والفواتير");
  await page
    .locator("tbody tr")
    .filter({ hasText: "عميل اختبار القراءة" })
    .click();
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".invoice-items-table tbody tr")).toHaveCount(45);
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(
    (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length,
  ).toBeGreaterThan(1);
  expect(
    await page
      .locator(".invoice-paper")
      .evaluate((el) => getComputedStyle(el).maxHeight),
  ).toBe("none");
});
