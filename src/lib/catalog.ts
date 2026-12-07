export type Row = Record<string, unknown>;
export type Data = Record<string, Row[]>;
export type Translate = (ar: string, en: string) => string;
export const catalog: Record<string, [string, string, string]> = {
  employees: [
    "الموظفون",
    "Employees",
    "employee_code name_ar name_en department_id job_title hire_date status manager_id email phone user_id notes employee_group",
  ],
  departments: ["الأقسام", "Departments", "name_ar name_en manager_id"],
  leave_types: [
    "أنواع الإجازات",
    "Leave types",
    "name_ar name_en category paid deducts calculation attachment_required approval_required max_days notice_days active",
  ],
  leave_policies: [
    "السياسات",
    "Policies",
    "name_ar name_en leave_type_id active",
  ],
  leave_policy_versions: [
    "إصدارات السياسات",
    "Policy versions",
    "policy_id effective_date expiry_date method rate accrual_start prorate reserve_pending year_start_month carry_limit rest_days employee_group calculation",
  ],
  employee_leave_policies: [
    "سياسات الموظفين",
    "Assignments",
    "employee_id policy_id starts_on",
  ],
  holidays: [
    "العطلات الرسمية",
    "Public holidays",
    "name_ar name_en holiday_date",
  ],
  approval_workflows: [
    "مسارات الاعتماد",
    "Workflows",
    "name_ar name_en department_id leave_type_id min_days priority active",
  ],
  approval_steps: [
    "خطوات الاعتماد",
    "Approval steps",
    "workflow_id position required_role approver_id optional",
  ],
  user_profiles: ["الحسابات", "Accounts", "id email role enabled"],
  leave_requests: [
    "طلبات الإجازة",
    "Leave requests",
    "employee_id leave_type_id start_date end_date days status reason notes",
  ],
  leave_balances: [
    "الأرصدة",
    "Balances",
    "employee_id category available reserved earned used opening adjustments carry_forward pending_reserved approved_reserved",
  ],
  leave_transactions: [
    "الحركات",
    "Transactions",
    "employee_id category kind credit reserved used effective_date reason",
  ],
  notifications: ["الإشعارات", "Notifications", "event is_read created_at"],
  audit_logs: ["سجل التدقيق", "Audit log", "entity event record_id created_at"],
  approval_history: [
    "سجل الطلب",
    "Request history",
    "event comment created_at",
  ],
  request_days: ["أيام الإجازة", "Leave days", "leave_date days"],
  request_steps: [
    "تقدم الاعتماد",
    "Approval progress",
    "position optional decided",
  ],
};
export const fields: Record<string, string> = {
  leave_date: "تاريخ الإجازة",
  year_start_month: "شهر بداية سنة الاستحقاق",
  reserve_pending: "حجز الرصيد عند التقديم",
  id: "المعرّف",
  employee_code: "رقم الموظف",
  name_ar: "الاسم العربي",
  name_en: "الاسم الإنجليزي",
  department_id: "القسم",
  job_title: "المسمى الوظيفي",
  hire_date: "تاريخ التعيين",
  status: "الحالة",
  manager_id: "المدير المباشر",
  email: "البريد الإلكتروني",
  phone: "الهاتف",
  user_id: "حساب المستخدم",
  notes: "ملاحظات",
  employee_group: "مجموعة الموظفين",
  category: "فئة الرصيد",
  paid: "مدفوعة",
  deducts: "تخصم من الرصيد",
  calculation: "طريقة الحساب",
  attachment_required: "يتطلب مرفقًا",
  approval_required: "يتطلب موافقة",
  max_days: "أقصى مدة",
  notice_days: "مهلة الإخطار",
  active: "نشط",
  leave_type_id: "نوع الإجازة",
  policy_id: "السياسة",
  effective_date: "تاريخ السريان",
  expiry_date: "تاريخ الانتهاء",
  method: "طريقة الاستحقاق",
  rate: "أيام الاستحقاق لكل فترة",
  accrual_start: "بداية الاستحقاق",
  prorate: "استحقاق نسبي",
  carry_limit: "حد الترحيل",
  rest_days: "أيام الراحة (الأحد 0، السبت 6)",
  employee_id: "الموظف",
  starts_on: "يسري من",
  holiday_date: "تاريخ العطلة",
  min_days: "أقل مدة",
  priority: "الأولوية",
  workflow_id: "المسار",
  position: "الترتيب",
  required_role: "الدور المطلوب",
  approver_id: "حساب المعتمد",
  optional: "اختيارية",
  role: "الدور",
  enabled: "مفعّل",
  start_date: "من تاريخ",
  end_date: "إلى تاريخ",
  days: "الأيام",
  reason: "السبب",
  available: "المتاح",
  reserved: "المحجوز",
  earned: "المكتسب",
  used: "المستخدم",
  kind: "الحركة",
  credit: "الدائن",
  event: "الحدث",
  is_read: "مقروء",
  created_at: "التاريخ",
  entity: "الجدول",
  record_id: "رقم السجل",
  comment: "التعليق",
  decided: "تمت المراجعة",
  half_day: "نصف يوم",
  attachment: "المرفق",
  amount: "عدد الأيام",
  opening: "افتتاحي",
  adjustments: "التسويات",
  carry_forward: "الرصيد المرحّل",
  pending_reserved: "محجوز للطلبات المعلقة",
  approved_reserved: "محجوز للطلبات المعتمدة",
  version_id: "إصدار السياسة",
};
const words: Record<string, string> = {
  active: "نشط",
  inactive: "غير نشط",
  suspended: "موقوف",
  terminated: "منتهي الخدمة",
  annual: "سنوي",
  monthly: "شهري",
  opening: "افتتاحي",
  adjustment: "تسوية",
  calendar: "أيام تقويمية",
  working: "أيام عمل",
  ADMIN: "مدير النظام",
  HR_MANAGER: "مدير الموارد البشرية",
  DEPARTMENT_MANAGER: "مدير قسم",
  GENERAL_MANAGER: "المدير العام",
  EMPLOYEE: "موظف",
  returned: "معاد للتصحيح",
  draft: "مسودة",
  pending: "قيد الانتظار",
  in_review: "قيد المراجعة",
  approved: "معتمد",
  rejected: "مرفوض",
  cancelled: "ملغي",
  completed: "مكتمل",
  submitted: "تم التقديم",
  approval_required: "مطلوب اعتماد",
  reserve: "حجز",
  release: "فك حجز",
  use: "استخدام",
  carry: "ترحيل",
  expiry: "انتهاء",
};
export const human = (s: string) =>
  s
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (x) => x.toUpperCase());
export const label = (key: string, t: Translate) =>
  t(fields[key] || words[key] || key, human(key.replace(/_id$/, "")));
export const term = (key: string, t: Translate) =>
  t(words[key] || key, human(key));
export const relations: Record<string, string> = {
  employee_id: "employees",
  manager_id: "employees",
  department_id: "departments",
  leave_type_id: "leave_types",
  policy_id: "leave_policies",
  workflow_id: "approval_workflows",
  approver_id: "user_profiles",
  user_id: "user_profiles",
  version_id: "leave_policy_versions",
};
export const roles = [
  "EMPLOYEE",
  "DEPARTMENT_MANAGER",
  "HR_MANAGER",
  "GENERAL_MANAGER",
  "ADMIN",
];
export const options: Record<string, string[]> = {
  role: roles,
  required_role: roles,
  status: ["active", "inactive", "suspended", "terminated"],
  calculation: ["calendar", "working"],
  method: ["annual", "monthly", "opening"],
  kind: ["opening", "adjustment"],
};
export const bools =
  "reserve_pending paid deducts attachment_required approval_required active prorate optional enabled half_day is_read".split(
    " ",
  );
export const numbers =
  "year_start_month max_days notice_days rate carry_limit min_days priority position amount".split(
    " ",
  );
export const dates =
  "start_date end_date hire_date effective_date expiry_date accrual_start starts_on holiday_date".split(
    " ",
  );
export const title = (r: Row, t: Translate) =>
  String(
    t(String(r.name_ar || ""), String(r.name_en || "")) ||
      r.email ||
      r.employee_code ||
      r.effective_date ||
      r.id,
  );
export function display(key: string, value: unknown, data: Data, t: Translate) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean")
    return value ? t("نعم", "Yes") : t("لا", "No");
  const target = data[relations[key]]?.find((r) => r.id === value);
  if (target) return title(target, t);
  if (typeof value === "string" && value in words) return term(value, t);
  return String(value);
}
