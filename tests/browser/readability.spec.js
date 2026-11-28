import { test, expect } from "@playwright/test";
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

test("Arabic text uses local Noto fonts with readable sizes and sufficient contrast", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page
      .locator("body")
      .evaluate((el) => getComputedStyle(el).fontFamily),
  ).toContain("Noto Sans Arabic");
  expect(
    await page.evaluate(() =>
      document.fonts.check('500 14px "Noto Sans Arabic"', "المبيعات برو ميديا"),
    ),
  ).toBe(true);
  const sizes = await page
    .locator(
      "th, td, .badge, .stat-note, .table-footer, .page-heading p, .section-heading p, .nav-item, .inline-search input",
    )
    .evaluateAll((elements) =>
      elements
        .filter((el) => el.getClientRects().length)
        .map((el) => ({
          selector: el.className || el.tagName,
          size: parseFloat(getComputedStyle(el).fontSize),
        })),
    );
  expect(
    sizes.every((el) => el.size >= 14),
    JSON.stringify(sizes.filter((el) => el.size < 14)),
  ).toBe(true);
  expect(
    await page
      .locator("td")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(17);
  expect(
    await page
      .locator("body")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBe(18);
  expect(
    await page
      .locator("body")
      .evaluate((el) => Number(getComputedStyle(el).fontWeight)),
  ).toBeGreaterThanOrEqual(500);
  expect(
    await page
      .locator(".nav-item")
      .first()
      .evaluate((el) => Number(getComputedStyle(el).fontWeight)),
  ).toBeGreaterThanOrEqual(600);
  const ratios = await page.evaluate(() => {
    const luminance = (color) => {
      const rgb = color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number)
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    return [
      [".featured .stat-note", ".featured"],
      [".stat-card:not(.featured) .stat-note", ".stat-card:not(.featured)"],
      [".primary", ".primary"],
      ["th", "th"],
    ].map(([text, background]) => {
      const fg = luminance(
        getComputedStyle(document.querySelector(text)).color,
      );
      const bg = luminance(
        getComputedStyle(document.querySelector(background)).backgroundColor,
      );
      return {
        text,
        ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
      };
    });
  });
  for (const result of ratios)
    expect(result.ratio, result.text).toBeGreaterThanOrEqual(
      result.text === ".primary" ? 4.5 : 7,
    );
});

test("larger type keeps all phone pages and input forms within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  const fits = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  for (const name of [
    "المبيعات والفواتير",
    "المخزون",
    "الطلبات والمشاريع",
    "المنتجات والخدمات",
    "العملاء",
    "الحسابات المالية",
    "التقارير والإحصائيات",
    "الإعدادات",
    "المساعدة والدعم",
  ]) {
    await page.getByRole("button", { name: "فتح القائمة" }).click();
    await go(page, name);
    await expect(page.locator("h1")).toHaveText(
      name === "الإعدادات" ? "إعدادات النظام" : name,
    );
    expect(await fits(), name).toBe(true);
  }
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await go(page, "الطلبات والمشاريع");
  await page
    .getByRole("button", { name: "إضافة طلب جديد", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(
    await dialog
      .getByLabel(/عنوان الطلب/)
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  expect(await fits()).toBe(true);
  await dialog.getByRole("button", { name: "إلغاء", exact: true }).click();
  await page.getByRole("button", { name: "فتح القائمة" }).click();
  await go(page, "المبيعات والفواتير");
  await page
    .getByRole("button", { name: "فاتورة بيع جديدة", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await fits()).toBe(true);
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
