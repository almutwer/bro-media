// One role-to-module registry shared by the API and the module launcher.
// Module visibility does not replace endpoint/record-level authorization.
export const roleNames = {
  admin: "مدير النظام",
  reception: "الاستقبال والمحاسبة",
  banner: "مسؤول ماكينة طباعة اللافتات",
  paper: "مسؤول الطباعة الورقية",
};
export const moduleDefinitions = [
  {
    id: "dashboard",
    title: "لوحة التحكم",
    description: "ملخص العمل والتنبيهات المتاحة لدورك",
    icon: "dashboard",
    roles: ["admin", "reception", "banner", "paper"],
  },
  {
    id: "orders",
    title: "الاستقبال والطلبات",
    description: "استقبال الأعمال وتسعيرها وإرسالها للإنتاج والتسليم",
    icon: "orders",
    roles: ["admin", "reception"],
  },
  {
    id: "paper",
    title: "الطباعة الورقية",
    description: "طلبات الورق والكتب واستهلاك الأوراق والتالف والتشطيب",
    icon: "paper",
    roles: ["admin", "paper"],
  },
  {
    id: "banner",
    title: "ماكينة طباعة اللافتات",
    description: "طلبات اللافتات والرولات واستهلاك المتر الطولي",
    icon: "banner",
    roles: ["admin", "banner"],
  },
  {
    id: "inventory",
    title: "المخزون",
    description: "الخامات والأرصدة الفعلية وحركات المخزون",
    icon: "inventory",
    roles: ["admin", "reception", "banner", "paper"],
  },
  {
    id: "sales",
    title: "المبيعات والفواتير",
    description: "الفواتير والتحصيل والمبيعات المباشرة",
    icon: "sales",
    roles: ["admin", "reception"],
  },
  {
    id: "customers",
    title: "العملاء",
    description: "دليل العملاء وبيانات الاتصال",
    icon: "customers",
    roles: ["admin", "reception"],
  },
  {
    id: "catalog",
    title: "الخدمات والمنتجات",
    description: "دليل الخدمات والأسعار وأصناف البيع الجاهزة",
    icon: "catalog",
    roles: ["admin", "reception"],
  },
  {
    id: "finance",
    title: "المالية والتقارير",
    description: "المستحقات والتحصيل والمصروفات دون مضاعفة الفواتير",
    icon: "finance",
    roles: ["admin", "reception"],
  },
  {
    id: "employees",
    title: "الموظفون",
    description: "ملفات الموظفين وربط الحسابات وإدارة الإجازات",
    icon: "employees",
    roles: ["admin"],
  },
  {
    id: "attendance",
    title: "الحضور والإجازات",
    description: "الحضور والانصراف وطلبات الإجازة حسب الصلاحية",
    icon: "attendance",
    roles: ["admin", "reception", "banner", "paper"],
  },
  {
    id: "users",
    title: "المستخدمون والصلاحيات",
    description: "حسابات الدخول وأدوارها والموديولات المسموحة",
    icon: "users",
    roles: ["admin"],
  },
  {
    id: "settings",
    title: "الإعدادات والنسخ الاحتياطي",
    description: "إعدادات المحل والنسخ الاحتياطي والشبكة",
    icon: "settings",
    roles: ["admin"],
  },
];
export const modulesForRole = (role) =>
  moduleDefinitions
    .filter((module) => module.roles.includes(role))
    .map(({ roles, ...module }) => module);
