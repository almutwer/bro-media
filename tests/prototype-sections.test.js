import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile("prototype.html", "utf8");
const extract = (name) =>
  html.match(
    new RegExp(
      `/\\* ${name} model start \\*/([\\s\\S]*?)/\\* ${name} model end \\*/`,
    ),
  )[1];
const model = vm.runInNewContext(
  ["Reception", "Inventory", "System sections"].map(extract).join("\n") +
    "\n({newEmployees,newInventory,assertEmployees,addEmployee,updateEmployee,recordAttendanceEntry,employeeByPin,newCustomers,assertCustomers,addCustomer,updateCustomer,customerLookup,newPurchases,assertPurchases,recordPurchase,parsePurchaseLines,stockPurchase,purchaseTotals,newPricing,assertPricing,dollarPrice,servicePrice,setDollarRate,setMaterialPrice,materialSalePrice,addServicePrice,updateServicePrice,removeServicePrice,newAttendance,assertAttendance,appendAttendanceLog,newSettings,assertSettings,saveSettings,backupSnapshot})",
);
const now = "2026-11-27T10:00:00.000Z";

const catalogWith = (name = "ورق", unit = "م") => ({
  materials: [{ id: 1, code: "M1", name, unit, active: true }],
});
const catalog = catalogWith();

const employeeStore = () => {
  const store = model.newEmployees();
  model.addEmployee(
    store,
    catalog,
    { name: "أحمد", pin: "1234", role: "مشغّل", phone: "0912", salary: "5000" },
    now,
  );
  return store;
};

test("employee store keeps unique PINs and valid records", () => {
  const store = model.newEmployees();
  model.addEmployee(
    store,
    catalog,
    { name: "أحمد", pin: "1234", role: "مشغّل", phone: "", salary: "5000" },
    now,
  );
  assert.equal(store.employees.length, 1);
  assert.equal(store.employees[0].pin, "1234");
  assert.equal(store.employees[0].salaryMinor, 500000);
  assert.throws(
    () =>
      model.addEmployee(
        store,
        catalog,
        { name: "علي", pin: "1234", role: "مشغّل", phone: "", salary: "100" },
        now,
      ),
    /رمز PIN مستخدم من قبل/,
  );
  assert.throws(
    () =>
      model.addEmployee(
        store,
        catalog,
        { name: "علي", pin: "12", role: "مشغّل", phone: "", salary: "100" },
        now,
      ),
    /من 4 إلى 6 أرقام/,
  );
  model.assertEmployees(store);
});

test("employee update validates PIN uniqueness against other employees", () => {
  const store = employeeStore();
  model.addEmployee(
    store,
    catalog,
    { name: "علي", pin: "5678", role: "مشغّل", phone: "", salary: "100" },
    now,
  );
  assert.throws(
    () =>
      model.updateEmployee(
        store,
        store.employees[1].id,
        { name: "علي", pin: "1234", role: "مشغّل", phone: "", salary: "100" },
        now,
      ),
    /رمز PIN مستخدم من قبل/,
  );
  model.updateEmployee(
    store,
    store.employees[1].id,
    { name: "علي", pin: "9999", role: "مشغّل", phone: "0911", salary: "200" },
    now,
  );
  assert.equal(store.employees[1].pin, "9999");
  model.assertEmployees(store);
});

test("attendance is recorded on the employee and appended to the log", () => {
  const employees = employeeStore();
  const attendance = model.newAttendance();
  const employee = employees.employees[0];
  model.recordAttendanceEntry(employees, employee.id, "2026-11-27", "present", now);
  model.recordAttendanceEntry(employees, employee.id, "2026-11-28", "late", now);
  assert.equal(employee.attendanceDays, 1);
  assert.deepEqual(
    JSON.parse(JSON.stringify(employee.attendance.map((entry) => entry.date))),
    ["2026-11-27", "2026-11-28"],
  );
  const log = model.appendAttendanceLog(
    attendance,
    employee,
    "2026-11-27",
    "present",
    now,
  );
  assert.equal(attendance.logs.length, 1);
  assert.equal(log.employeeId, employee.id);
  model.assertAttendance(attendance, employees.employees);
  const broken = model.newAttendance();
  broken.logs.push({
    id: "A9",
    timestamp: Date.parse(now),
    employeeId: "E99",
    employeeName: "غير موجود",
    date: "2026-11-27",
    status: "present",
  });
  assert.throws(
    () => model.assertAttendance(broken, employees.employees),
    /صيغة سجلات أقسام النظام/,
  );
});

test("employeeByPin resolves the bound employee or fails the lookup", () => {
  const store = employeeStore();
  assert.equal(model.employeeByPin(store, "1234").name, "أحمد");
  assert.equal(model.employeeByPin(store, "12345"), undefined);
});

test("customer store rejects duplicate names and keeps records valid", () => {
  const store = model.newCustomers();
  model.addCustomer(store, { name: "عميل", phone: "0912", notes: "" }, now);
  assert.throws(
    () => model.addCustomer(store, { name: "عميل", phone: "", notes: "" }, now),
    /العميل مسجل مسبقًا/,
  );
  model.updateCustomer(
    store,
    store.customers[0].id,
    { name: "عميل جديد", phone: "0913", notes: "ملاحظة" },
    now,
  );
  assert.equal(store.customers[0].name, "عميل جديد");
  assert.equal(store.customers[0].notes, "ملاحظة");
  assert.equal(model.customerLookup(store, "0913").name, "عميل جديد");
  assert.equal(model.customerLookup(store, "غير موجود"), null);
  model.assertCustomers(store);
});

test("purchase lines parse against catalog materials and totals add up", () => {
  const lines = model.parsePurchaseLines(catalog, "1, 10, 150, 1500");
  assert.equal(lines.length, 1);
  assert.equal(lines[0].materialId, 1);
  assert.equal(lines[0].quantityMicro, 10000000);
  assert.equal(lines[0].unitPriceMinor, 15000);
  assert.throws(
    () => model.parsePurchaseLines(catalog, "99, 10, 150, 1500"),
    /الخامة غير موجودة/,
  );
  const purchase = {
    lines,
  };
  assert.equal(model.purchaseTotals(purchase), 150000);
});

test("recordPurchase appends a numbered purchase and stocking feeds inventory", () => {
  const inventory = model.newInventory();
  const store = model.newPurchases();
  const purchase = model.recordPurchase(
    store,
    catalog,
    inventory,
    {
      purchaseDate: "2026-11-27",
      supplier: "مورد",
      notes: "",
      employeeId: null,
      lines: "1, 10, 150, 1500",
    },
    now,
    "أحمد",
  );
  assert.equal(purchase.number, "P-0001");
  assert.equal(purchase.totalMinor, 150000);
  assert.equal(purchase.stocked, false);
  model.assertPurchases(store, catalog);
  assert.equal(inventory.movements.length, 0, "stocking only happens explicitly");
  model.stockPurchase(store, catalog, inventory, purchase, now, "أحمد");
  assert.equal(purchase.stocked, true);
  assert.equal(inventory.movements.length, 1);
  assert.equal(inventory.movements[0].type, "receipt");
  assert.equal(inventory.movements[0].reason, "شراء P-0001");
  assert.equal(inventory.movements[0].lines[0].deltaMicro, 10000000);
  assert.throws(
    () => model.stockPurchase(store, catalog, inventory, purchase, now, "أحمد"),
    /تم إدخال هذه المشتريات/,
  );
});

test("pricing stores dollar amounts and recomputes prices with the exchange rate", () => {
  const store = model.newPricing();
  assert.equal(store.dollarRate, 1500);
  model.setMaterialPrice(store, catalog, 1, "2", now);
  assert.equal(model.materialSalePrice(store, 1), 300000);
  model.setDollarRate(store, catalog, "1600", now);
  assert.equal(store.dollarRate, 1600);
  assert.equal(
    model.materialSalePrice(store, 1),
    320000,
    "material price follows the new rate",
  );
  const service = model.addServicePrice(
    store,
    catalog,
    { name: "طباعة لافتة", category: "خدمات", baseDollars: "5", notes: "" },
    now,
  );
  assert.equal(model.servicePrice(store, service), 800000);
  model.setDollarRate(store, catalog, "2000", now);
  assert.equal(
    model.servicePrice(store, service),
    1000000,
    "service price follows the new rate",
  );
  model.updateServicePrice(
    store,
    catalog,
    service.id,
    { name: "طباعة لافتة كبيرة", category: "خدمات", baseDollars: "8", notes: "" },
    now,
  );
  assert.equal(store.services[0].name, "طباعة لافتة كبيرة");
  assert.throws(
    () =>
      model.addServicePrice(
        store,
        catalog,
        { name: "طباعة لافتة كبيرة", category: "خدمات", baseDollars: "1", notes: "" },
        now,
      ),
    /مسجل مسبقًا/,
  );
  model.removeServicePrice(store, service.id);
  assert.equal(store.services.length, 0);
  model.assertPricing(store, catalog);
});

test("settings store keeps company name and default department valid", () => {
  const store = model.newSettings();
  model.saveSettings(store, { companyName: "برو ميديا", defaultDepartment: "paper" }, now);
  assert.equal(store.defaultDepartment, "paper");
  model.saveSettings(store, { companyName: "استوديو", defaultDepartment: "banner" }, now);
  assert.equal(store.companyName, "استوديو");
  model.assertSettings(store);
  assert.throws(
    () =>
      model.saveSettings(
        store,
        { companyName: "استوديو", defaultDepartment: "غير موجود" },
        now,
      ),
    /القسم الافتراضي للطلبات غير صالح/,
  );
});

test("backup snapshot covers every new store", () => {
  const employees = employeeStore();
  const snapshot = model.backupSnapshot({
    employees,
    customers: model.newCustomers(),
    purchases: model.newPurchases(),
    pricing: model.newPricing(),
    attendance: model.newAttendance(),
    settings: model.newSettings(),
    inventory: model.newInventory(),
    catalog,
  });
  const parsed = JSON.parse(snapshot);
  assert.equal(parsed.employees.employees.length, 1);
  assert.ok(parsed.pricing && parsed.attendance && parsed.settings);
});
