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
    "\n({newEmployees,newInventory,assertEmployees,addEmployee,updateEmployee,recordAttendanceEntry,employeeByPin,newCustomers,assertCustomers,addCustomer,updateCustomer,customerLookup,newPurchases,assertPurchases,recordPurchase,parsePurchaseLines,resolvePurchaseLine,createPurchaseMaterial,nextMaterialCode,stockPurchase,purchaseTotals,newPricing,assertPricing,dollarPrice,servicePrice,setDollarRate,setMaterialPrice,materialSalePrice,addServicePrice,updateServicePrice,removeServicePrice,newAttendance,assertAttendance,appendAttendanceLog,newExpenses,assertExpenses,addExpense,removeExpense,expenseTotals,EXPENSE_CATEGORIES,revenueTotals,profitSummary,newOutsource,assertOutsource,addOutsource,removeOutsource,setOutsourceStatus,outsourceTotals,OUTSOURCE_STATUSES,newAccounts,assertAccounts,seedAccounts,addUser,updateUser,removeUser,addRole,updateRole,removeRole,userByCredentials,rolePermissions,canAccess,PERMISSIONS,ALL_PERMISSION_KEYS,newSettings,assertSettings,saveSettings,backupSnapshot})",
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
  assert.equal(employee.attendanceDays, 2, "both present and late count as attended");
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

test("purchase lines can define a new material type that is created and stocked", () => {
  const catalog2 = { materials: [{ id: 1, code: "M1", name: "ورق", unit: "م", active: true }] };
  // a line that picks an existing material and a line that defines a new material
  const specs = model.parsePurchaseLines(catalog2, [
    { materialId: "1", quantity: "10", unitPrice: "150" },
    { materialId: "", newName: "ملبس", newUnit: "قطعة", quantity: "5", unitPrice: "200" },
  ]);
  assert.equal(specs.length, 2);
  assert.equal(specs[0].isNew, false);
  assert.equal(specs[1].isNew, true);
  assert.equal(specs[1].materialId, null);
  // creating the new material type in the catalog yields a valid material
  model.createPurchaseMaterial(catalog2, specs[1], now);
  assert.equal(catalog2.materials.length, 2);
  const created = catalog2.materials[1];
  assert.equal(created.name, "ملبس");
  assert.equal(created.unit, "قطعة");
  assert.equal(created.active, true);
  assert.match(created.code, /^\d{4}$/);
  // duplicate names are rejected so the recorded material is chosen instead
  assert.throws(
    () => model.createPurchaseMaterial(catalog2, { newName: "ملبس", newUnit: "قطعة" }, now),
    /اسم الخامة موجود بالفعل/,
  );
  // resolvePurchaseLine links the new material back to its line
  const resolved = model.resolvePurchaseLine(catalog2, specs[1]);
  assert.equal(resolved.materialId, created.id);
  assert.equal(resolved.name, "ملبس");
  // a missing new material (not yet created) fails resolution
  assert.throws(
    () => model.resolvePurchaseLine({ materials: [] }, { isNew: true, newName: "غياب", materialId: null }),
    /غير موجودة في المخزون/,
  );
});

test("recordPurchase accepts resolved line arrays and a new-material purchase stocks automatically", () => {
  const catalog2 = { materials: [{ id: 1, code: "M1", name: "ورق", unit: "م", active: true }] };
  const inventory = model.newInventory();
  const store = model.newPurchases();
  const resolvedLines = [
    { materialId: 1, code: "M1", name: "ورق", unit: "م", quantityMicro: 10000000, unitPriceMinor: 15000 },
  ];
  const purchase = model.recordPurchase(
    store,
    catalog2,
    inventory,
    {
      purchaseDate: "2026-11-27",
      supplier: "مورد",
      notes: "",
      employeeId: null,
      lines: resolvedLines,
    },
    now,
    "أحمد",
  );
  assert.equal(purchase.stocked, false, "recording alone does not stock");
  // auto-stocking the recorded purchase feeds inventory and marks it stocked
  model.stockPurchase(store, catalog2, inventory, purchase, now, "أحمد");
  assert.equal(purchase.stocked, true);
  assert.equal(inventory.movements.length, 1);
  assert.equal(inventory.movements[0].type, "receipt");
  model.assertPurchases(store, catalog2);
});

test("expenses store keeps numbered records and totals by category", () => {
  const store = model.newExpenses();
  model.addExpense(
    store,
    { date: "2026-11-27", category: "رواتب", amount: "5000", note: "" },
    now,
    "أحمد",
  );
  model.addExpense(
    store,
    { date: "2026-11-27", category: "مواد خام", amount: "2500", note: "" },
    now,
    "أحمد",
  );
  assert.equal(store.expenses.length, 2);
  assert.equal(store.expenses[0].number, "E-0001");
  assert.equal(store.expenses[1].number, "E-0002");
  model.assertExpenses(store);
  const totals = model.expenseTotals(store.expenses);
  assert.equal(totals.count, 2);
  assert.equal(totals.totalMinor, 750000);
  assert.equal(totals.byCategory["رواتب"], 500000);
  assert.equal(totals.byCategory["مواد خام"], 250000);
  // invalid category is rejected
  assert.throws(
    () =>
      model.addExpense(
        store,
        { date: "2026-11-27", category: "غير معروف", amount: "100", note: "" },
        now,
        "أحمد",
      ),
    /اختر فئة مصروف صحيحة/,
  );
  // removal drops the record
  model.removeExpense(store, store.expenses[0].id);
  assert.equal(store.expenses.length, 1);
  model.assertExpenses(store);
});

test("reports compute revenue, collection and profit from invoices and expenses", () => {
  const reception = {
    invoices: [
      {
        items: [{ qtyMilli: 1000000, priceMinor: 10000 }],
        discountMinor: 0,
        payments: [{ amountMinor: 10000000 }],
      },
      {
        items: [{ qtyMilli: 2000000, priceMinor: 10000 }],
        discountMinor: 0,
        payments: [],
      },
    ],
  };
  const revenue = model.revenueTotals(reception);
  assert.equal(revenue.invoiceCount, 2);
  assert.equal(revenue.invoicedMinor, 30000000);
  assert.equal(revenue.collectedMinor, 10000000);
  assert.equal(revenue.outstandingMinor, 20000000);
  const expensesStore = model.newExpenses();
  model.addExpense(
    expensesStore,
    { date: "2026-11-27", category: "إيجار", amount: "4000", note: "" },
    now,
    "أحمد",
  );
  const profit = model.profitSummary(reception, expensesStore.expenses);
  assert.equal(profit.expenseTotalMinor, 400000);
  assert.equal(profit.profitMinor, 9600000);
  assert.equal(profit.margin, 96);
});

test("outsource store keeps numbered records, totals and status transitions", () => {
  const store = model.newOutsource();
  model.addOutsource(
    store,
    {
      date: "2026-11-27",
      customerId: "C1",
      customerName: "عميل أ",
      provider: "مطبعة خارجية",
      description: "طباعة ملصقات",
      quantity: "100",
      cost: "2000",
      sale: "5000",
      status: "قيد الطباعة الخارجية",
      note: "",
    },
    now,
    "أحمد",
  );
  model.addOutsource(
    store,
    {
      date: "2026-11-27",
      customerId: "C2",
      customerName: "عميل ب",
      provider: "مطبعة أخرى",
      description: "طباعة لافتات",
      quantity: "50",
      cost: "1500",
      sale: "4000",
      status: "مستلمة",
      note: "",
    },
    now,
    "أحمد",
  );
  assert.equal(store.records.length, 2);
  assert.equal(store.records[0].number, "OS-0001");
  assert.equal(store.records[1].number, "OS-0002");
  model.assertOutsource(store);
  const totals = model.outsourceTotals(store.records);
  assert.equal(totals.count, 2);
  assert.equal(totals.costTotalMinor, 350000);
  assert.equal(totals.saleTotalMinor, 900000);
  assert.equal(totals.profitTotalMinor, 550000);
  assert.equal(totals.byProvider["مطبعة خارجية"], 200000);
  // invalid status is rejected
  assert.throws(
    () =>
      model.addOutsource(
        store,
        {
          date: "2026-11-27",
          customerId: "C3",
          customerName: "عميل ج",
          provider: "مطبعة",
          description: "عمل",
          quantity: "1",
          cost: "1",
          sale: "2",
          status: "غير معروف",
          note: "",
        },
        now,
        "أحمد",
      ),
    /اختر حالة طلب طباعة صحيحة/,
  );
  // status transition to مستلمة stamps a received date
  const first = store.records[0];
  assert.equal(first.receivedDate, null);
  model.setOutsourceStatus(store, first.id, "مستلمة", now);
  assert.equal(first.status, "مستلمة");
  assert.ok(Number.isInteger(first.receivedDate));
  // removal drops the record
  model.removeOutsource(store, store.records[0].id);
  assert.equal(store.records.length, 1);
  model.assertOutsource(store);
});

test("accounts store seeds roles, manages users and resolves credentials", () => {
  const store = model.newAccounts();
  model.seedAccounts(store);
  assert.equal(store.users.length, 1);
  assert.equal(store.users[0].username, "admin");
  assert.equal(store.users[0].roleKey, "admin");
  model.assertAccounts(store);
  // the default admin role has every permission
  const adminRole = store.roles.find((role) => role.key === "admin");
  for (const key of model.ALL_PERMISSION_KEYS)
    assert.ok(
      adminRole.permissions.includes(key),
      `admin role must include ${key}`,
    );
  assert.equal(
    adminRole.permissions.length,
    model.ALL_PERMISSION_KEYS.length,
  );
  // adding a user validates role and duplicate username
  model.addUser(
    store,
    {
      username: "operator1",
      name: "مشغّل",
      password: "pass1",
      roleKey: "operator",
    },
    now,
  );
  assert.equal(store.users.length, 2);
  assert.throws(
    () =>
      model.addUser(
        store,
        {
          username: "operator1",
          name: "آخر",
          password: "x",
          roleKey: "operator",
        },
        now,
      ),
    /اسم المستخدم مسجل مسبقًا/,
  );
  assert.throws(
    () =>
      model.addUser(
        store,
        {
          username: "bad",
          name: "آخر",
          password: "x",
          roleKey: "غير موجود",
        },
        now,
      ),
    /اختر دورًا صحيحًا/,
  );
  // credentials resolve only with matching username and password
  assert.ok(model.userByCredentials(store, "admin", "admin"));
  assert.equal(model.userByCredentials(store, "admin", "wrong"), null);
  assert.equal(model.userByCredentials(store, "nobody", "admin"), null);
  // access is driven by the role's permission set
  assert.ok(model.canAccess(store, "admin", "settings"));
  assert.ok(model.canAccess(store, "admin", "production"));
  assert.ok(model.canAccess(store, "operator", "reception"));
  assert.ok(!model.canAccess(store, "operator", "settings"));
  assert.ok(!model.canAccess(store, "operator", "expenses"));
  assert.ok(model.canAccess(store, "staff", "attendance"));
  assert.ok(!model.canAccess(store, "staff", "purchases"));
  // the operator role cannot reach the production landing directly but can via children
  assert.ok(model.canAccess(store, "operator", "machine"));
  // editing and removing a user
  const operatorUser = store.users.find((user) => user.username === "operator1");
  model.updateUser(store, operatorUser.id, {
    username: "operator1",
    name: "مشغّل جديد",
    password: "",
    roleKey: "staff",
  });
  assert.equal(operatorUser.roleKey, "staff");
  model.removeUser(store, operatorUser.id);
  assert.equal(store.users.length, 1);
  model.assertAccounts(store);
});

test("roles can be customized and removed only when unused", () => {
  const store = model.newAccounts();
  model.seedAccounts(store);
  model.addRole(store, {
    key: "viewer",
    name: "Viewer",
    permissions: ["dashboard", "customers"],
  });
  const viewer = store.roles.find((role) => role.key === "viewer");
  assert.deepEqual(viewer.permissions, ["dashboard", "customers"]);
  // invalid permission keys are dropped
  model.updateRole(store, "viewer", {
    key: "viewer",
    name: "Viewer Updated",
    permissions: ["dashboard", "غير موجود"],
  });
  assert.deepEqual(store.roles.find((role) => role.key === "viewer").permissions, ["dashboard"]);
  // a role in use cannot be removed
  model.addUser(
    store,
    { username: "v1", name: "Viewer User", password: "p", roleKey: "viewer" },
    now,
  );
  assert.throws(() => model.removeRole(store, "viewer"), /قيد الاستخدام/);
  // removing the user frees the role
  const viewerUser = store.users.find((user) => user.username === "v1");
  model.removeUser(store, viewerUser.id);
  model.removeRole(store, "viewer");
  assert.ok(!store.roles.some((role) => role.key === "viewer"));
  model.assertAccounts(store);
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
    expenses: model.newExpenses(),
    outsource: model.newOutsource(),
    accounts: model.seedAccounts(model.newAccounts()),
    settings: model.newSettings(),
    inventory: model.newInventory(),
    catalog,
  });
  const parsed = JSON.parse(snapshot);
  assert.equal(parsed.employees.employees.length, 1);
  assert.ok(parsed.pricing && parsed.attendance && parsed.settings);
  assert.ok(parsed.outsource && Array.isArray(parsed.outsource.records));
  assert.ok(parsed.accounts && Array.isArray(parsed.accounts.users));
});

test("recordPurchase keeps the selected employee id without numeric coercion", () => {
  const store = model.newPurchases();
  const purchase = model.recordPurchase(
    store,
    catalog,
    model.newInventory(),
    {
      purchaseDate: "2026-11-27",
      supplier: "مورد",
      notes: "",
      employeeId: "E1",
      lines: "1, 10, 150, 1500",
    },
    now,
    "أحمد",
  );
  assert.equal(purchase.employeeId, "E1");
  model.assertPurchases(store, catalog, [{ id: "E1" }]);
  assert.throws(
    () => model.assertPurchases(store, catalog, []),
    /مسجل الشراء غير موجود في الموظفين/,
  );
});

test("every dashboard view section is a direct child of the main landmark", () => {
  const views = [
    "dashboard",
    "reception",
    "catalog",
    "inventory",
    "machine",
    "printing",
    "employees",
    "customers",
    "purchases",
    "pricing",
    "outsource",
    "attendance",
    "settings",
  ];
  assert.equal(
    (html.match(/<section\b/g) || []).length,
    (html.match(/<\/section>/g) || []).length,
    "all <section> tags must be balanced",
  );
  const mainStart = html.indexOf('<main id="dashboard"');
  assert.notEqual(mainStart, -1, "main dashboard landmark exists");
  const mainBlock = html.slice(
    mainStart,
    html.indexOf("</main>", mainStart),
  );
  let depth = 0;
  const atDepthOne = new Set();
  for (const match of mainBlock.matchAll(/<section\b[^>]*>|<\/section>/g)) {
    const tag = match[0];
    if (tag.startsWith("</")) {
      depth -= 1;
      continue;
    }
    depth += 1;
    if (depth === 1) {
      const id = tag.match(/id="([^"]+)"/)?.[1];
      if (id) atDepthOne.add(id);
    }
  }
  assert.equal(depth, 0, "section nesting inside main closes cleanly");
  for (const view of views) {
    assert.ok(
      atDepthOne.has(`${view}-view`),
      `#${view}-view must be a direct child of <main id="dashboard">`,
    );
  }
  const printingOpen = mainBlock.indexOf('id="printing-view"');
  const printingClose = mainBlock.indexOf("</section>", printingOpen);
  const employeesOpen = mainBlock.indexOf('id="employees-view"');
  assert.ok(
    printingClose < employeesOpen,
    "#printing-view closes before #employees-view opens",
  );
});

test("no view section sits inside a hidden section ancestor", () => {
  const mainStart = html.indexOf('<main id="dashboard"');
  const mainBlock = html.slice(
    mainStart,
    html.indexOf("</main>", mainStart),
  );
  const openRe = /<section\b[^>]*>|<\/section>/g;
  const hiddenAncestorDepth = [];
  const currentStack = [];
  for (const match of mainBlock.matchAll(openRe)) {
    const tag = match[0];
    if (tag.startsWith("</")) {
      currentStack.pop();
      continue;
    }
    const hasHidden = /\bhidden\b/.test(tag);
    const id = tag.match(/id="([^"]+)"/)?.[1];
    currentStack.push({ hasHidden, id });
    if (
      id &&
      id.endsWith("-view") &&
      currentStack.slice(0, -1).some((entry) => entry.hasHidden)
    ) {
      hiddenAncestorDepth.push(id);
    }
  }
  assert.deepEqual(
    hiddenAncestorDepth,
    [],
    "no -view section may be nested under a section that carries the hidden attribute",
  );
});
