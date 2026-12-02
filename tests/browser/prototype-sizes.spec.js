import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";

const file = pathToFileURL(path.resolve("prototype.html")).href;
const catalogKey = "promedia.prototype.catalog.v1";
const dialog = (page) => page.getByRole("dialog");

async function openMaterialEditor(page) {
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
}

test("a plain material records its available sizes inside the definition without listing them in the materials screen", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await openMaterialEditor(page);
  await dialog(page).getByLabel("اسم الخامة", { exact: true }).fill("ورق أبيض");
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill("ورقة");

  // Record two sizes inside the definition.
  await dialog(page)
    .getByRole("button", { name: "+ حجم", exact: true })
    .click();
  await dialog(page).getByLabel("اسم الحجم 1", { exact: true }).fill("A4");
  await dialog(page)
    .getByLabel("عرض الحجم 1 (مم)", { exact: true })
    .fill("210");
  await dialog(page)
    .getByLabel("طول الحجم 1 (مم)", { exact: true })
    .fill("297");
  await dialog(page)
    .getByRole("button", { name: "+ حجم", exact: true })
    .click();
  await dialog(page).getByLabel("اسم الحجم 2", { exact: true }).fill("A5");
  await dialog(page)
    .getByLabel("عرض الحجم 2 (مم)", { exact: true })
    .fill("148");
  await dialog(page)
    .getByLabel("طول الحجم 2 (مم)", { exact: true })
    .fill("210");
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page)).not.toBeVisible();

  // The material appears, but its sizes do not clutter the materials screen.
  await expect(page.locator("#inventory-panel")).toContainText("ورق أبيض");
  await expect(page.locator("#inventory-panel")).not.toContainText("A4");
  await expect(page.locator("#inventory-panel")).not.toContainText("A5");

  // Sizes are persisted inside the material record.
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    catalogKey,
  );
  expect(saved.materials).toHaveLength(1);
  expect(saved.materials[0].sizes).toEqual([
    { name: "A4", width: 210, length: 297 },
    { name: "A5", width: 148, length: 210 },
  ]);

  // Reopening the definition shows the recorded sizes.
  await page
    .locator("#inventory-panel tr", { hasText: "ورق أبيض" })
    .getByRole("button", { name: "تعديل", exact: true })
    .click();
  await expect(
    dialog(page).getByLabel("اسم الحجم 1", { exact: true }),
  ).toHaveValue("A4");
  await expect(
    dialog(page).getByLabel("عرض الحجم 1 (مم)", { exact: true }),
  ).toHaveValue("210");
  await expect(
    dialog(page).getByLabel("طول الحجم 1 (مم)", { exact: true }),
  ).toHaveValue("297");
  await expect(
    dialog(page).getByLabel("اسم الحجم 2", { exact: true }),
  ).toHaveValue("A5");
  await dialog(page)
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
});

test("sizes can be removed from the material editor before saving", async ({
  page,
}) => {
  await page.goto(file + "#inventory");
  await openMaterialEditor(page);
  await dialog(page)
    .getByLabel("اسم الخامة", { exact: true })
    .fill("ورق مقصوص");
  await dialog(page)
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill("ورقة");
  await dialog(page)
    .getByRole("button", { name: "+ حجم", exact: true })
    .click();
  await dialog(page).getByLabel("اسم الحجم 1", { exact: true }).fill("A4");
  await dialog(page)
    .getByLabel("عرض الحجم 1 (مم)", { exact: true })
    .fill("210");
  await dialog(page)
    .getByLabel("طول الحجم 1 (مم)", { exact: true })
    .fill("297");
  // Remove the size before saving.
  await dialog(page)
    .getByRole("button", { name: "حذف الحجم 1", exact: true })
    .click();
  await expect(dialog(page).locator("[data-size]")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(dialog(page)).not.toBeVisible();
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    catalogKey,
  );
  expect(saved.materials[0].sizes).toEqual([]);
});
