import { test, expect } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";

const file = pathToFileURL(path.resolve("prototype.html")).href;
const employeesKey = "promedia.prototype.employees.v1",
  customersKey = "promedia.prototype.customers.v1",
  purchasesKey = "promedia.prototype.purchases.v1",
  pricingKey = "promedia.prototype.pricing.v1",
  attendanceKey = "promedia.prototype.attendance.v1",
  settingsKey = "promedia.prototype.settings.v1",
  inventoryKey = "promedia.prototype.inventory.v1",
  catalogKey = "promedia.prototype.catalog.v1";
const sectionsDialog = (page) => page.locator("#sections-dialog");

async function navigate(page, hash) {
  await page.evaluate((hash) => {
    location.hash = hash;
  }, hash);
  await expect(page.locator(`#${hash}-view`)).toBeVisible();
}

async function addEmployee(page, { name, pin, role = "مشغّل", salary = "5000" }) {
  await page.getByRole("button", { name: "إضافة موظف", exact: true }).click();
  const dialog = sectionsDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("اسم الموظف", { exact: true }).fill(name);
  await dialog.getByLabel("رمز PIN الخاص بالموظف", { exact: true }).fill(pin);
  await dialog.getByLabel("المسمى الوظيفي", { exact: true }).fill(role);
  await dialog.getByLabel("الراتب (ج.س)", { exact: true }).fill(salary);
  await dialog.getByRole("button", { name: "إضافة الموظف", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("six system sections route from the sidebar with correct titles", async ({
  page,
}) => {
  await page.goto(file);
  await expect(
    page.getByRole("heading", { name: "لوحة المعلومات." }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "أقسام النظام" });
  await expect(nav.getByRole("link")).toHaveCount(12);
  for (const [hash, title] of [
    ["employees", "الموظفين"],
    ["customers", "العملاء"],
    ["purchases", "المشتريات"],
    ["pricing", "التسعير"],
    ["attendance", "الحضور والانصراف"],
    ["settings", "الاعدادات"],
  ]) {
    await navigate(page, hash);
    await expect(page.locator("#page-title")).toHaveText(title);
    await expect(nav.getByRole("link", { name: title, exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
});

test("employees are added, validated by unique PIN, and persisted", async ({
  page,
}) => {
  await page.goto(file);
  await navigate(page, "employees");
  await addEmployee(page, { name: "أحمد", pin: "1234" });
  await expect(page.locator("#employees-panel")).toContainText("أحمد");
  await expect(page.locator("#employees-count")).toHaveText("1 موظف");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    employeesKey,
  );
  expect(stored.employees).toHaveLength(1);
  expect(stored.employees[0]).toMatchObject({ name: "أحمد", pin: "1234" });
  // duplicate PIN is rejected inside the dialog
  await page.getByRole("button", { name: "إضافة موظف", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("اسم الموظف", { exact: true }).fill("علي");
  await dialog.getByLabel("رمز PIN الخاص بالموظف", { exact: true }).fill("1234");
  await dialog.getByRole("button", { name: "إضافة الموظف", exact: true }).click();
  await expect(page.locator("#sections-dialog-error")).toBeVisible();
  await expect(page.locator("#sections-dialog-error")).toContainText("رمز PIN");
  await dialog.getByRole("button", { name: "إلغاء" }).click();
  await expect(dialog).toBeHidden();
});

test("attendance records the date on the employee via the bound PIN", async ({
  page,
}) => {
  await page.goto(file);
  await navigate(page, "employees");
  await addEmployee(page, { name: "أحمد", pin: "1234" });
  await navigate(page, "attendance");
  await page.locator("#attendance-pin").fill("1234");
  await page.getByRole("button", { name: "تسجيل حضور", exact: true }).click();
  await expect(page.locator("#attendance-log")).toContainText("أحمد");
  await expect(page.locator("#attendance-result")).toContainText("أحمد");
  const employees = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    employeesKey,
  );
  expect(employees.employees[0].attendance).toHaveLength(1);
  expect(employees.employees[0].attendanceDays).toBe(1);
  const logs = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    attendanceKey,
  );
  expect(logs.logs).toHaveLength(1);
  expect(logs.logs[0]).toMatchObject({ employeeId: employees.employees[0].id, status: "present" });
  // late and absent statuses also register
  await page.locator("#attendance-pin").fill("1234");
  await page.getByRole("button", { name: "حضور متأخر", exact: true }).click();
  await page.locator("#attendance-pin").fill("1234");
  await page.getByRole("button", { name: "غياب", exact: true }).click();
  await expect(page.locator("#attendance-log")).toContainText("غياب");
  // wrong PIN shows an error toast and records nothing
  await page.locator("#attendance-pin").fill("9999");
  await page.getByRole("button", { name: "تسجيل حضور", exact: true }).click();
  await expect(page.locator("#app-toast")).toContainText("رمز PIN");
  const after = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    attendanceKey,
  );
  expect(after.logs).toHaveLength(3);
});

test("customers are added and edited in their own section", async ({ page }) => {
  await page.goto(file);
  await navigate(page, "customers");
  await page.getByRole("button", { name: "إضافة عميل", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("اسم العميل", { exact: true }).fill("عميل");
  await dialog.getByLabel("رقم التواصل", { exact: true }).fill("0912");
  await dialog.getByRole("button", { name: "إضافة العميل", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#customers-panel")).toContainText("عميل");
  await page.getByRole("button", { name: "تعديل" }).click();
  await dialog.getByLabel("اسم العميل", { exact: true }).fill("عميل جديد");
  await dialog.getByRole("button", { name: "حفظ التعديلات", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#customers-panel")).toContainText("عميل جديد");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    customersKey,
  );
  expect(stored.customers[0].name).toBe("عميل جديد");
});

test("purchases link to inventory through an explicit stocking step", async ({
  page,
}) => {
  await page.goto(file);
  // define one active material through the inventory section
  await navigate(page, "inventory");
  await page
    .getByRole("button", { name: "تعريف خامة", exact: true })
    .first()
    .click();
  const catalogDialog = page.getByRole("dialog");
  await catalogDialog.getByLabel("اسم الخامة", { exact: true }).fill("ورق");
  await catalogDialog
    .getByLabel("وحدة استهلاك الخامة", { exact: true })
    .fill("م");
  await catalogDialog.getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(catalogDialog).toBeHidden();
  await navigate(page, "purchases");
  await page.getByRole("button", { name: "شراء جديد", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("تاريخ الشراء", { exact: true }).fill("2026-11-27");
  await dialog.getByLabel("المورد", { exact: true }).fill("مورد");
  await dialog.getByLabel("بنود الشراء", { exact: true }).fill("1, 10, 150, 1500");
  await dialog.getByRole("button", { name: "تسجيل الشراء", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#purchases-panel")).toContainText("P-0001");
  const before = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || "null"),
    inventoryKey,
  );
  expect(before).toBeNull();
  await page.getByRole("button", { name: "إدخال للمخزون" }).click();
  const after = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    inventoryKey,
  );
  expect(after.movements).toHaveLength(1);
  expect(after.movements[0]).toMatchObject({ type: "receipt" });
  expect(after.movements[0].lines[0].deltaMicro).toBe(10000000);
  const purchase = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    purchasesKey,
  );
  expect(purchase.purchases[0].stocked).toBe(true);
});

test("pricing has two tabs and product prices follow the dollar rate", async ({
  page,
}) => {
  await page.goto(file);
  await navigate(page, "pricing");
  // services tab: add a service priced in dollars
  await page
    .getByRole("button", { name: "تسعير الخدمات والمنتجات" })
    .click();
  await page.getByRole("button", { name: "إضافة خدمة أو منتج" }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("اسم الخدمة أو المنتج", { exact: true }).fill("طباعة لافتة");
  await dialog.getByLabel("السعر الأساسي (دولار)", { exact: true }).fill("5");
  await dialog.getByRole("button", { name: "إضافة الخدمة", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#pricing-panel")).toContainText("طباعة لافتة");
  await expect(page.locator("#pricing-panel")).toContainText("7,500.00");
  // change the exchange rate: the price recomputes
  await page.locator("#pricing-rate").fill("1600");
  await page.getByRole("button", { name: "تحديث السعر" }).click();
  await expect(page.locator("#pricing-panel")).toContainText("8,000.00");
  const pricing = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    pricingKey,
  );
  expect(pricing.dollarRate).toBe(1600);
  // materials tab lists the material with its current sale price
  await page.getByRole("button", { name: "تسعير الخامات" }).click();
  await expect(page.locator("#pricing-panel")).toContainText("سعر البيع");
  // the dashboard pricing summary reflects the configured rate
  await navigate(page, "dashboard");
  await expect(page.locator("#dashboard-pricing")).toBeVisible();
  await expect(page.locator("#dashboard-pricing")).toContainText("1,600");
});

test("settings save company data and dashboard summarizes every new section", async ({
  page,
}) => {
  await page.goto(file);
  await navigate(page, "settings");
  await page.locator("#settings-company").fill("استوديو برو");
  await page.locator("#settings-department").selectOption("paper");
  await page.getByRole("button", { name: "حفظ الاعدادات" }).click();
  await expect(page.locator("#app-toast")).toContainText("تم حفظ الاعدادات");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    settingsKey,
  );
  expect(stored).toMatchObject({ companyName: "استوديو برو", defaultDepartment: "paper" });
  // the settings summary is always available on the dashboard
  await navigate(page, "dashboard");
  await expect(page.locator("#dashboard-settings")).toBeVisible();
  await expect(page.locator("#dashboard-settings")).toContainText("استوديو برو");
});
