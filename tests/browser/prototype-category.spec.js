import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";

const file = pathToFileURL(path.resolve("prototype.html")).href;
const catalogKey = "promedia.prototype.catalog.v1";
const dialog = (page) => page.getByRole("dialog");
const confirm = (page) =>
  dialog(page).getByRole("button", { name: "تأكيد وحفظ", exact: true }).click();

async function addCategory(page, name) {
  await page.getByRole("button", { name: "+ فئة", exact: true }).click();
  await dialog(page).getByLabel("اسم الفئة", { exact: true }).fill(name);
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page)).not.toBeVisible();
}

async function addMaterial(page, { name, unit, category }) {
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  await dialog(page).getByLabel("اسم الخامة", { exact: true }).fill(name);
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill(unit);
  if (category)
    await dialog(page)
      .getByLabel("فئة الخامة", { exact: true })
      .selectOption({ label: category });
  await dialog(page).getByLabel("العرض", { exact: true }).fill("70");
  await dialog(page).getByLabel("الطول", { exact: true }).fill("100");
  await dialog(page)
    .getByLabel("وحدة الأبعاد", { exact: true })
    .selectOption("cm");
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page)).not.toBeVisible();
}

test("material categories appear as tabs and filter the materials list with their balances", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await addCategory(page, "خامات اللافتات");
  await addCategory(page, "خامات الورقيات");
  const bar = page.locator("#inventory-category-bar");
  await expect(bar).toBeVisible();
  await expect(
    bar.getByRole("tab", { name: "خامات اللافتات", exact: true }),
  ).toBeVisible();
  await expect(
    bar.getByRole("tab", { name: "خامات الورقيات", exact: true }),
  ).toBeVisible();

  await addMaterial(page, {
    name: "ورق كوشيه",
    unit: "ورقة",
    category: "خامات الورقيات",
  });
  await addMaterial(page, {
    name: "فينيل لافتات",
    unit: "متر مربع",
    category: "خامات اللافتات",
  });

  // Both materials show under «جميع الخامات».
  await expect(page.locator("#inventory-panel")).toContainText("ورق كوشيه");
  await expect(page.locator("#inventory-panel")).toContainText("فينيل لافتات");

  // Filter to the paper category: only the paper material remains.
  await bar.getByRole("tab", { name: "خامات الورقيات", exact: true }).click();
  await expect(page.locator("#inventory-panel")).toContainText("ورق كوشيه");
  await expect(page.locator("#inventory-panel")).not.toContainText(
    "فينيل لافتات",
  );

  // Filter to the banner category: only the banner material remains.
  await bar.getByRole("tab", { name: "خامات اللافتات", exact: true }).click();
  await expect(page.locator("#inventory-panel")).toContainText("فينيل لافتات");
  await expect(page.locator("#inventory-panel")).not.toContainText("ورق كوشيه");
});

test("an opening movement keeps the balance visible inside its material category", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await addCategory(page, "خامات الورقيات");
  await addMaterial(page, {
    name: "ورق كوشيه",
    unit: "ورقة",
    category: "خامات الورقيات",
  });
  await page.getByRole("button", { name: "تسجيل حركة", exact: true }).click();
  await dialog(page).getByLabel("الخامة", { exact: true }).selectOption("1");
  await dialog(page)
    .getByLabel("نوع الحركة", { exact: true })
    .selectOption("opening");
  await dialog(page).getByLabel("الكمية", { exact: true }).fill("12");
  await dialog(page)
    .getByLabel("سبب الحركة / المرجع", { exact: true })
    .fill("رصيد افتتاحي للفئة");
  await confirm(page);
  await expect(dialog(page)).not.toBeVisible();

  await page
    .locator("#inventory-category-bar")
    .getByRole("tab", { name: "خامات الورقيات", exact: true })
    .click();
  const row = page.locator("#inventory-panel tr", { hasText: "ورق كوشيه" });
  await expect(row).toContainText("12");
});

test("renaming a category updates its tab and deletion is blocked while in use", async ({
  page,
}) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(file + "#inventory");
  await addCategory(page, "خامات مؤقتة");
  await addMaterial(page, {
    name: "ورق مؤقت",
    unit: "ورقة",
    category: "خامات مؤقتة",
  });

  // Rename the category from the manager.
  await page.getByRole("button", { name: "إدارة الفئات", exact: true }).click();
  await dialog(page)
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await dialog(page)
    .getByLabel("اسم الفئة", { exact: true })
    .fill("خامات جديدة");
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page)).not.toBeVisible();
  await expect(
    page
      .locator("#inventory-category-bar")
      .getByRole("tab", { name: "خامات جديدة", exact: true }),
  ).toBeVisible();

  // Deleting a category that is in use is blocked.
  await page.getByRole("button", { name: "إدارة الفئات", exact: true }).click();
  await dialog(page)
    .locator("tr", { hasText: "خامات جديدة" })
    .getByRole("button", { name: "إزالة", exact: true })
    .click();
  await dialog(page)
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
  await expect(
    page
      .locator("#inventory-category-bar")
      .getByRole("tab", { name: "خامات جديدة", exact: true }),
  ).toBeVisible();

  // A category with no materials can be deleted.
  await addCategory(page, "فئة فارغة");
  await page.getByRole("button", { name: "إدارة الفئات", exact: true }).click();
  await dialog(page)
    .locator("tr", { hasText: "فئة فارغة" })
    .getByRole("button", { name: "إزالة", exact: true })
    .click();
  await expect(dialog(page)).not.toBeVisible();
  await expect(
    page
      .locator("#inventory-category-bar")
      .getByRole("tab", { name: "فئة فارغة", exact: true }),
  ).toHaveCount(0);
});

test("categories and their material assignments persist across reload", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await addCategory(page, "خامات الورقيات");
  await addMaterial(page, {
    name: "ورق كوشيه",
    unit: "ورقة",
    category: "خامات الورقيات",
  });
  await page.reload();
  await expect(
    page
      .locator("#inventory-category-bar")
      .getByRole("tab", { name: "خامات الورقيات", exact: true }),
  ).toBeVisible();
  await page
    .locator("#inventory-category-bar")
    .getByRole("tab", { name: "خامات الورقيات", exact: true })
    .click();
  await expect(page.locator("#inventory-panel")).toContainText("ورق كوشيه");
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    catalogKey,
  );
  expect(saved.categories).toHaveLength(1);
  expect(saved.materials[0].categoryId).toBe(saved.categories[0].id);
});
