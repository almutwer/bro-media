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

async function addEmployee(page, { name, pin, role = "مشغّل", salary = "5000", workStartTime = "23:59" }) {
  await page.getByRole("button", { name: "إضافة موظف", exact: true }).click();
  const dialog = sectionsDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("اسم الموظف", { exact: true }).fill(name);
  await dialog.getByLabel("رمز PIN الخاص بالموظف", { exact: true }).fill(pin);
  await dialog.getByLabel("المسمى الوظيفي", { exact: true }).fill(role);
  await dialog.getByLabel("الراتب (ج.س)", { exact: true }).fill(salary);
  await dialog.getByLabel("ساعة بداية العمل", { exact: true }).fill(workStartTime);
  await dialog.getByRole("button", { name: "إضافة الموظف", exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function login(page) {
  await page.goto(file);
  await expect(page.locator("#login-panel")).toBeVisible();
  await page.fill("#login-username", "admin");
  await page.fill("#login-password", "admin");
  await page.click("#login-form button[type=submit]");
  await expect(page.locator("#login-panel")).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("six system sections route from the sidebar with correct titles", async ({
  page,
}) => {
  await page.goto(file);
  await expect(
    page.getByRole("heading", { name: "لوحة المعلومات." }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "أقسام النظام" });
  await expect(nav.getByRole("link")).toHaveCount(15);
  for (const [hash, title] of [
    ["employees", "الموظفين"],
    ["customers", "العملاء"],
    ["purchases", "المشتريات"],
    ["pricing", "التسعير"],
    ["expenses", "المصروفات"],
    ["outsource", "الطباعة الخارجية"],
    ["reports", "التقارير والارباح"],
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

test("main section button descends the list without opening, and closes on a second click", async ({
  page,
}) => {
  await page.goto(file);
  const nav = page.getByRole("navigation", { name: "أقسام النظام" });
  // sub-section links are collapsed by default on the dashboard
  await expect(page.locator("#nav-sub-production")).toBeHidden();
  await expect(page.locator("#nav-sub-hr")).toBeHidden();
  // clicking the main production button descends its list but opens no section
  await page.getByRole("button", { name: "الانتاج", exact: true }).click();
  await expect(page.locator("#nav-sub-production")).toBeVisible();
  await expect(page.locator("#page-title")).toHaveText("لوحة المعلومات");
  await expect(page.locator("#production-view")).toBeHidden();
  // clicking the same button again closes the list
  await page.getByRole("button", { name: "الانتاج", exact: true }).click();
  await expect(page.locator("#nav-sub-production")).toBeHidden();
  // expanding then clicking a sub-item navigates to it, leaving the list open
  await page.getByRole("button", { name: "الانتاج", exact: true }).click();
  await page.getByRole("link", { name: "المكينة", exact: true }).click();
  await expect(page.locator("#page-title")).toHaveText("المكينة");
  await expect(page.locator("#machine-view")).toBeVisible();
  await expect(page.locator("#production-view")).toBeHidden();
  await expect(page.locator("#nav-sub-production")).toBeVisible();
  // the HR button behaves the same: descend, then close on a second click
  await page.getByRole("button", { name: "موارد البشرية", exact: true }).click();
  await expect(page.locator("#nav-sub-hr")).toBeVisible();
  await expect(page.locator("#page-title")).toHaveText("المكينة");
  await page.getByRole("button", { name: "موارد البشرية", exact: true }).click();
  await expect(page.locator("#nav-sub-hr")).toBeHidden();
});

test("expenses are recorded and summarized, and reports reflect profit", async ({
  page,
}) => {
  await page.goto(file);
  await navigate(page, "expenses");
  await page.getByRole("button", { name: "إضافة مصروف", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("تاريخ المصروف", { exact: true }).fill("2026-11-27");
  await dialog.getByLabel("الفئة", { exact: true }).selectOption("إيجار");
  await dialog.getByLabel("المبلغ (ج.س)", { exact: true }).fill("4000");
  await dialog.getByRole("button", { name: "تسجيل المصروف", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#expenses-panel")).toContainText("E-0001");
  await expect(page.locator("#expenses-stats")).toContainText("إجمالي المصروفات");
  await expect(page.locator("#expenses-stats")).toContainText("4,000.00");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    "promedia.prototype.expenses.v1",
  );
  expect(stored.expenses).toHaveLength(1);
  expect(stored.expenses[0]).toMatchObject({ number: "E-0001", category: "إيجار" });
  // the reports section computes revenue/expenses/profit summary
  await navigate(page, "reports");
  await expect(page.locator("#reports-stats")).toContainText("المصروفات");
  await expect(page.locator("#reports-stats")).toContainText("الربح الصافي");
  await expect(page.locator("#reports-panel")).toContainText("إيجار");
});

test("outsource printing requests are recorded, summarized, and status advances", async ({
  page,
}) => {
  await page.goto(file);
  // a customer is required to bind the request
  await navigate(page, "customers");
  await page.getByRole("button", { name: "إضافة عميل", exact: true }).click();
  const cDialog = sectionsDialog(page);
  await cDialog.getByLabel("اسم العميل", { exact: true }).fill("عميل الطباعة");
  await cDialog.getByLabel("رقم التواصل", { exact: true }).fill("0912");
  await cDialog.getByRole("button", { name: "إضافة العميل", exact: true }).click();
  await expect(cDialog).toBeHidden();
  // record an outsource printing request
  await navigate(page, "outsource");
  await page.getByRole("button", { name: "إضافة طلب طباعة", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("تاريخ الطلب", { exact: true }).fill("2026-11-27");
  await dialog.getByLabel("العميل", { exact: true }).selectOption({ label: "عميل الطباعة" });
  await dialog.getByLabel("المزوّد الخارجي", { exact: true }).fill("مطبعة خارجية");
  await dialog.getByLabel("وصف العمل", { exact: true }).fill("طباعة ملصقات");
  await dialog.getByLabel("الكمية", { exact: true }).fill("100");
  await dialog.getByLabel("تكلفة الطباعة الخارجية (ج.س)", { exact: true }).fill("2000");
  await dialog.getByLabel("سعر البيع للعميل (ج.س)", { exact: true }).fill("5000");
  await dialog.getByRole("button", { name: "تسجيل الطلب", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#outsource-panel")).toContainText("OS-0001");
  await expect(page.locator("#outsource-stats")).toContainText("تكلفة الطباعة الخارجية");
  await expect(page.locator("#outsource-stats")).toContainText("5,000.00");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    "promedia.prototype.outsource.v1",
  );
  expect(stored.records).toHaveLength(1);
  expect(stored.records[0]).toMatchObject({
    number: "OS-0001",
    provider: "مطبعة خارجية",
    status: "قيد الطباعة الخارجية",
  });
  // advancing the status to مستلمة stamps a received date and updates the row
  await page.getByRole("button", { name: "استلام", exact: true }).click();
  const updated = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    "promedia.prototype.outsource.v1",
  );
  expect(updated.records[0].status).toBe("مستلمة");
  expect(typeof updated.records[0].receivedDate).toBe("number");
  await expect(page.locator("#outsource-panel")).toContainText("مستلمة");
  // the reports section reflects the outsource cost and profit
  await navigate(page, "reports");
  await expect(page.locator("#reports-stats")).toContainText("تكلفة الطباعة الخارجية");
  await expect(page.locator("#reports-stats")).toContainText("ربح الطباعة الخارجية");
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
  // date and time are computed automatically from the device clock and read-only
  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate(),
    ).padStart(2, "0")}`;
  });
  await expect(page.locator("#attendance-datetime")).toContainText(today);
  await expect(page.locator("#attendance-datetime")).not.toHaveAttribute(
    "contenteditable",
    "true",
  );
  expect(await page.locator("#attendance-date").count()).toBe(0);
  await page.locator("#attendance-pin").fill("1234");
  await page.getByRole("button", { name: "تسجيل حضور", exact: true }).click();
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
  // the attendance confirmation toast names the employee
  await expect(page.locator("#app-toast")).toContainText("أحمد");
  // only presence and departure buttons exist; late/absent buttons are removed
  expect(await page.getByRole("button", { name: "حضور متأخر", exact: true }).count()).toBe(0);
  expect(await page.getByRole("button", { name: "غياب", exact: true }).count()).toBe(0);
  // departure is recorded and coexists with the arrival on the same day
  await page.locator("#attendance-pin").fill("1234");
  await page.getByRole("button", { name: "تسجيل انصراف", exact: true }).click();
  await expect(page.locator("#attendance-result")).toContainText("انصراف");
  const afterDeparture = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    employeesKey,
  );
  const dayEntries = afterDeparture.employees[0].attendance.filter(
    (entry) => entry.date === today,
  );
  expect(dayEntries.map((entry) => entry.status).sort()).toEqual([
    "departure",
    "present",
  ]);
  // attendance data now shows in the employee profile dialog
  await navigate(page, "employees");
  await page.getByRole("button", { name: "الملف الشخصي", exact: true }).click();
  await expect(page.locator("#sections-dialog")).toContainText("أحمد");
  await expect(page.locator("#sections-dialog")).toContainText("انصراف");
  await expect(page.locator("#sections-dialog")).toContainText("23:59");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  // wrong PIN shows an error toast and records nothing
  await page.locator("#attendance-pin").fill("9999");
  await page.getByRole("button", { name: "تسجيل حضور", exact: true }).click();
  await expect(page.locator("#app-toast")).toContainText("رمز PIN");
  const after = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    attendanceKey,
  );
  expect(after.logs).toHaveLength(2);
});

test("attendance lateness is determined automatically from the employee work start time", async ({
  page,
}) => {
  await page.goto(file);
  // an employee whose work starts at 00:00 is always late when recording presence
  await navigate(page, "employees");
  await addEmployee(page, { name: "late Employee", pin: "1111", workStartTime: "00:00" });
  await navigate(page, "attendance");
  await page.locator("#attendance-pin").fill("1111");
  await page.getByRole("button", { name: "تسجيل حضور", exact: true }).click();
  await expect(page.locator("#attendance-result")).toContainText("حضور متأخر");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    employeesKey,
  );
  expect(stored.employees[0].attendance[0].status).toBe("late");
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

test("customer profile shows details and sales history", async ({ page }) => {
  await page.goto(file);
  // add the customer first
  await navigate(page, "customers");
  await page.getByRole("button", { name: "إضافة عميل", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("اسم العميل", { exact: true }).fill("عميل المبيعات");
  await dialog.getByLabel("رقم التواصل", { exact: true }).fill("0911223344");
  await dialog.getByRole("button", { name: "إضافة العميل", exact: true }).click();
  await expect(dialog).toBeHidden();
  // create an order for that customer through the reception
  await navigate(page, "reception");
  await page.getByRole("button", { name: "طلب جديد", exact: true }).click();
  const orderDialog = page.getByRole("dialog");
  await orderDialog.getByLabel("اسم العميل", { exact: true }).fill("عميل المبيعات");
  await orderDialog.getByLabel("رقم الهاتف", { exact: true }).fill("0911223344");
  await orderDialog.getByLabel("اسم العمل", { exact: true }).fill("لافتة إعلانية");
  await orderDialog
    .getByLabel("وصف البند 1", { exact: true })
    .fill("طباعة لافتة");
  await orderDialog.getByLabel("الكمية 1", { exact: true }).fill("1");
  await orderDialog.getByLabel("سعر الوحدة 1", { exact: true }).fill("500");
  await orderDialog
    .getByRole("button", { name: "حفظ الطلب", exact: true })
    .click();
  await expect(
    orderDialog.getByRole("heading", { name: /تفاصيل الطلب ORD-/ }),
  ).toBeVisible();
  await orderDialog
    .getByRole("button", { name: "إغلاق النافذة", exact: true })
    .click();
  // open the customer profile and verify details + sales history
  await navigate(page, "customers");
  await page.getByRole("button", { name: "الملف الشخصي", exact: true }).click();
  const profile = sectionsDialog(page);
  await expect(profile).toContainText("عميل المبيعات");
  await expect(profile).toContainText("0911223344");
  await expect(profile).toContainText("تاريخ المبيعات");
  await expect(profile).toContainText("ORD-0001");
  await expect(profile).toContainText("لافتة إعلانية");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await expect(profile).toBeHidden();
});

test("purchases stock into inventory automatically when a recorded material is chosen", async ({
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
  // choose the recorded material in the first line (index 1 is the only material)
  await dialog.locator('select[name="material"]').first().selectOption({ index: 1 });
  await dialog.locator('input[name="quantity"]').first().fill("10");
  await dialog.locator('input[name="unitPrice"]').first().fill("150");
  await dialog.getByRole("button", { name: "تسجيل الشراء", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#purchases-panel")).toContainText("P-0001");
  // auto-stocking is on by default: the receipt movement lands immediately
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
  // an already-stocked purchase no longer offers a manual stocking button
  await expect(
    page.getByRole("button", { name: "إدخال للمخزون" }),
  ).toHaveCount(0);
});

test("a purchase can add a new material type and stock it automatically", async ({
  page,
}) => {
  await page.goto(file);
  await navigate(page, "purchases");
  await page.getByRole("button", { name: "شراء جديد", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("تاريخ الشراء", { exact: true }).fill("2026-11-27");
  await dialog.getByLabel("المورد", { exact: true }).fill("مورد");
  // define a new material type on the first line
  await dialog.locator('select[name="material"]').first().selectOption("new");
  await dialog.locator('input[name="newName"]').fill("ملبس");
  await dialog.locator('input[name="newUnit"]').fill("قطعة");
  await dialog.locator('input[name="quantity"]').first().fill("5");
  await dialog.locator('input[name="unitPrice"]').first().fill("200");
  await dialog.getByRole("button", { name: "تسجيل الشراء", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#purchases-panel")).toContainText("P-0001");
  // the new material type is persisted in the catalog
  const catalogState = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    catalogKey,
  );
  expect(catalogState.materials).toHaveLength(1);
  expect(catalogState.materials[0]).toMatchObject({ name: "ملبس", unit: "قطعة", active: true });
  // and it is stocked automatically as a receipt movement
  const inventoryState = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    inventoryKey,
  );
  expect(inventoryState.movements).toHaveLength(1);
  expect(inventoryState.movements[0]).toMatchObject({ type: "receipt" });
  const purchase = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    purchasesKey,
  );
  expect(purchase.purchases[0].stocked).toBe(true);
  expect(purchase.purchases[0].lines[0].name).toBe("ملبس");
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

test("each new section shows summary cards and purchases filter by status", async ({
  page,
}) => {
  await page.goto(file);
  // employees section summary reflects an added employee
  await navigate(page, "employees");
  await addEmployee(page, { name: "أحمد", pin: "1234", salary: "5000" });
  await expect(page.locator("#employees-stats")).toContainText("عدد الموظفين");
  await expect(page.locator("#employees-stats")).toContainText("مجموع الرواتب");
  await expect(page.locator("#employees-stats")).toContainText("5,000.00");

  // customers section summary reflects an added customer
  await navigate(page, "customers");
  await page.getByRole("button", { name: "إضافة عميل", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("اسم العميل", { exact: true }).fill("عميل");
  await dialog.getByLabel("رقم التواصل", { exact: true }).fill("0912");
  await dialog.getByRole("button", { name: "إضافة العميل", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#customers-stats")).toContainText("عدد العملاء");

  // purchases summary and status filter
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
  const purchaseDialog = sectionsDialog(page);
  await purchaseDialog
    .getByLabel("تاريخ الشراء", { exact: true })
    .fill("2026-11-27");
  await purchaseDialog.getByLabel("المورد", { exact: true }).fill("مورد");
  // leave auto-stock off so the purchase stays pending for the status filter
  await purchaseDialog.locator('[data-field="autoStock"]').uncheck();
  await purchaseDialog
    .locator('select[name="material"]')
    .first()
    .selectOption({ index: 1 });
  await purchaseDialog.locator('input[name="quantity"]').first().fill("10");
  await purchaseDialog.locator('input[name="unitPrice"]').first().fill("150");
  await purchaseDialog
    .getByRole("button", { name: "تسجيل الشراء", exact: true })
    .click();
  await expect(purchaseDialog).toBeHidden();
  await expect(page.locator("#purchases-stats")).toContainText("إجمالي المشتريات");
  await expect(page.locator("#purchases-stats")).toContainText("بانتظار الإدخال");

  // filtering by stocked status hides the still-pending purchase
  await page.locator("#purchases-status-filter").selectOption("stocked");
  await expect(page.locator("#purchases-panel")).not.toContainText("P-0001");
  await page.locator("#purchases-status-filter").selectOption("pending");
  await expect(page.locator("#purchases-panel")).toContainText("P-0001");

  // attendance kiosk screen renders with the registration field
  await navigate(page, "attendance");
  await expect(
    page.getByRole("heading", { name: "تسجيل الحضور والانصراف" }),
  ).toBeVisible();
  await expect(page.locator("#attendance-pin")).toBeVisible();
  // pricing summary cards render
  await navigate(page, "pricing");
  await expect(page.locator("#pricing-stats")).toContainText("سعر صرف الدولار");
});

test("login gates the app and roles/permissions are managed in settings", async ({
  page,
}) => {
  // start unauthenticated by clearing the session
  await page.evaluate(() => localStorage.removeItem("promedia.prototype.session.v1"));
  await page.goto(file);
  await expect(page.locator("#login-panel")).toBeVisible();
  // wrong credentials show an error and keep the gate closed
  await page.fill("#login-username", "admin");
  await page.fill("#login-password", "wrong");
  await page.click("#login-form button[type=submit]");
  await expect(page.locator("#login-error")).toBeVisible();
  await expect(page.locator("#login-error")).toContainText("غير صحيحة");
  // correct credentials open the app
  await page.fill("#login-password", "admin");
  await page.click("#login-form button[type=submit]");
  await expect(page.locator("#login-panel")).toBeHidden();
  await expect(page.locator("#user-chip-name")).toHaveText("أحمد محمد");
  // the admin sees the roles and permissions panel in settings
  await navigate(page, "settings");
  await expect(page.locator("#settings-roles-block")).toBeVisible();
  await expect(page.locator("#settings-roles")).toContainText("مدير");
  await expect(page.locator("#settings-roles")).toContainText("مشغّل");
  // adding a user assigns a role and lists it
  await page.getByRole("button", { name: "إضافة مستخدم", exact: true }).click();
  const dialog = sectionsDialog(page);
  await dialog.getByLabel("اسم المستخدم", { exact: true }).fill("staff1");
  await dialog.getByLabel("الاسم الكامل", { exact: true }).fill("موظف جديد");
  await dialog.getByLabel("كلمة المرور", { exact: true }).fill("pass1");
  await dialog.getByLabel("الدور", { exact: true }).selectOption("staff");
  await dialog.getByRole("button", { name: "إضافة المستخدم", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#settings-roles")).toContainText("موظف جديد");
  await expect(page.locator("#settings-roles")).toContainText("موظف");
});
