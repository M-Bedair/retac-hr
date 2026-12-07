import { useState } from "react";
import { display, type Data, type Translate } from "../lib/catalog";
export const iso = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export function Calendar({ data, t }: { data: Data; t: Translate }) {
  const [date, setDate] = useState(iso(new Date())),
    [mode, setMode] = useState("month"),
    [filters, setFilters] = useState<Record<string, string>>({});
  const first = new Date(date + "T12:00:00");
  if (mode === "month") first.setDate(1);
  else if (mode === "week") first.setDate(first.getDate() - first.getDay());
  const days =
    mode === "month"
      ? new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
      : mode === "week"
        ? 7
        : 1;
  const items = data.leave_requests.filter(
    (r) =>
      r.status !== "draft" &&
      Object.entries(filters).every(([k, v]) => !v || r[k] === v),
  );
  return (
    <section className="panel">
      <div className="tools">
        <input
          aria-label={t("التاريخ", "Date")}
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        {["month", "week", "day"].map((m, i) => (
          <button
            className={mode === m ? "selected" : ""}
            key={m}
            onClick={() => setMode(m)}
          >
            {t(["شهر", "أسبوع", "يوم"][i], m)}
          </button>
        ))}
      </div>
      <div className="filters">
        {["department_id", "employee_id", "leave_type_id", "status"].map(
          (k) => (
            <select
              key={k}
              aria-label={k}
              value={filters[k] || ""}
              onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
            >
              <option value="">
                {t(
                  {
                    department_id: "كل الأقسام",
                    employee_id: "كل الموظفين",
                    leave_type_id: "كل الأنواع",
                    status: "كل الحالات",
                  }[k]!,
                  k.replace("_id", ""),
                )}
              </option>
              {[...new Set(data.leave_requests.map((r) => String(r[k])))].map(
                (v) => (
                  <option key={v} value={v}>
                    {display(k, v, data, t)}
                  </option>
                ),
              )}
            </select>
          ),
        )}
      </div>
      <div className={"calendar " + mode}>
        {Array.from({ length: days }, (_, i) => {
          const d = new Date(first);
          d.setDate(d.getDate() + i);
          const s = iso(d);
          return (
            <article
              key={s}
              style={
                i === 0 && mode === "month"
                  ? { gridColumnStart: first.getDay() + 1 }
                  : undefined
              }
            >
              <small>
                {d.toLocaleDateString(t("ar-EG", "en-GB"), {
                  weekday: "short",
                })}
              </small>
              <strong>{d.getDate()}</strong>
              {items
                .filter(
                  (r) => String(r.start_date) <= s && String(r.end_date) >= s,
                )
                .map((r) => (
                  <div className="entry" key={String(r.id)}>
                    {display("employee_id", r.employee_id, data, t)} ·{" "}
                    {display("status", r.status, data, t)}
                  </div>
                ))}
            </article>
          );
        })}
      </div>
    </section>
  );
}
