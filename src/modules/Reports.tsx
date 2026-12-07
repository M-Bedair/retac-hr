import { useState } from "react";
import { Records } from "../components/Records";
import { catalog, type Row, type Data, type Translate } from "../lib/catalog";
import { iso } from "./Calendar";
export function Reports({ data, t }: { data: Data; t: Translate }) {
  const [idx, setIdx] = useState(0);
  const names = [
    t("رصيد الموظفين", "Employee balances"),
    t("تاريخ الإجازات", "Leave history"),
    t("إجازات الأقسام", "Department leave"),
    t("الاستخدام الشهري", "Monthly usage"),
    t("الملخص السنوي", "Annual summary"),
    t("الموافقات المعلقة", "Pending approvals"),
    t("حركات الأرصدة", "Leave transactions"),
    t("في إجازة الآن", "Currently on leave"),
    t("الإجازات القادمة", "Upcoming leave"),
  ];
  const table =
    idx === 0
      ? "leave_balances"
      : idx === 6
        ? "leave_transactions"
        : "leave_requests";
  const today = iso(new Date()),
    orig = data[table].map((r) => ({
      ...r,
      department_id:
        r.department_id ??
        data.employees.find((e) => e.id === r.employee_id)?.department_id,
    })) as Row[];
  let items = orig,
    cols = [...new Set(["department_id", ...catalog[table][2].split(" ")])];
  if (idx === 5)
    items = orig.filter((r) =>
      ["pending", "in_review"].includes(String(r.status)),
    );
  if (idx === 7 || idx === 8)
    items = orig.filter(
      (r) =>
        r.status === "approved" &&
        (idx === 8
          ? String(r.start_date) > today
          : String(r.start_date) <= today && String(r.end_date) >= today),
    );
  if (idx === 3 || idx === 4) {
    const grouped = new Map<string, Row>();
    for (const r of data.request_days) {
      const req = data.leave_requests.find(
        (x) =>
          x.id === r.request_id &&
          x.revision === r.revision &&
          x.status === "completed",
      );
      if (!req) continue;
      const period = String(r.leave_date).slice(0, idx === 3 ? 7 : 4);
      const key = [
        period,
        req.employee_id,
        req?.department_id,
        req?.leave_type_id,
      ].join("/");
      const row = grouped.get(key) || {
        id: key,
        effective_date: period + (idx === 3 ? "-01" : "-01-01"),
        employee_id: req.employee_id,
        department_id: req?.department_id,
        leave_type_id: req?.leave_type_id,
        used: 0,
      };
      row.used = Number(row.used) + Number(r.days);
      grouped.set(key, row);
    }
    items = [...grouped.values()];
    cols = [
      "effective_date",
      "department_id",
      "employee_id",
      "leave_type_id",
      "used",
    ];
  }
  return (
    <>
      <select
        className="reportSelect"
        aria-label={t("التقرير", "Report")}
        value={idx}
        onChange={(e) => setIdx(Number(e.target.value))}
      >
        {names.map((n, i) => (
          <option key={n} value={i}>
            {n}
          </option>
        ))}
      </select>
      <h2>{names[idx]}</h2>
      <Records
        key={idx}
        name={names[idx]}
        columns={cols}
        items={items}
        data={data}
        t={t}
      />
    </>
  );
}
