import { useState, type ReactNode } from "react";
import {
  Search,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  label,
  display,
  type Row,
  type Data,
  type Translate,
} from "../lib/catalog";
import { exportSheet } from "../lib/workbook";
export function Records({
  name,
  columns,
  items,
  data,
  t,
  action,
  extras,
}: {
  name: string;
  columns: string[];
  items: Row[];
  data: Data;
  t: Translate;
  action?: (r: Row) => ReactNode;
  extras?: ReactNode;
}) {
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState(""),
    [desc, setDesc] = useState(false),
    [page, setPage] = useState(0),
    [filters, setFilters] = useState<Record<string, string>>({}),
    [error, setError] = useState("");
  const dayKey = columns.find((c) =>
    [
      "start_date",
      "effective_date",
      "created_at",
      "hire_date",
      "holiday_date",
    ].includes(c),
  );
  const matches = items
    .filter(
      (r) =>
        columns.some((c) =>
          display(c, r[c], data, t).toLowerCase().includes(query.toLowerCase()),
        ) &&
        Object.entries(filters).every(
          ([k, v]) =>
            !v ||
            (k === "from"
              ? String(r.end_date || r[dayKey || ""]) >= v
              : k === "to"
                ? String(r[dayKey || ""]).slice(0, 10) <= v
                : r[k] === v),
        ),
    )
    .sort(
      (a, b) =>
        String(a[sort] ?? "").localeCompare(String(b[sort] ?? ""), undefined, {
          numeric: true,
        }) * (desc ? -1 : 1),
    );
  const pages = Math.max(1, Math.ceil(matches.length / 15)),
    current = Math.min(page, pages - 1);
  return (
    <section className="panel">
      <div className="tools">
        <label className="search">
          <Search size={16} />
          <input
            aria-label={t("بحث", "Search")}
            value={query}
            placeholder={t("بحث في السجلات", "Search records")}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </label>
        {extras}
        <button
          onClick={() =>
            exportSheet(name, columns, matches).catch((e) =>
              setError(e.message),
            )
          }
        >
          <Download size={15} /> Excel
        </button>
        <button onClick={() => window.print()}>
          <Printer size={15} />
          {t("طباعة / PDF", "Print / PDF")}
        </button>
      </div>
      <div className="filters">
        {["department_id", "employee_id", "leave_type_id", "status"]
          .filter((k) => columns.includes(k))
          .map((k) => (
            <select
              aria-label={label(k, t)}
              key={k}
              value={filters[k] || ""}
              onChange={(e) => {
                setFilters({ ...filters, [k]: e.target.value });
                setPage(0);
              }}
            >
              <option value="">{label(k, t)}</option>
              {[...new Set(items.map((r) => r[k]).filter(Boolean))].map((v) => (
                <option key={String(v)} value={String(v)}>
                  {display(k, v, data, t)}
                </option>
              ))}
            </select>
          ))}
        {dayKey &&
          ["from", "to"].map((k) => (
            <label key={k}>
              {k === "from" ? t("من", "From") : t("إلى", "To")}{" "}
              <input
                type="date"
                value={filters[k] || ""}
                onChange={(e) =>
                  setFilters({ ...filters, [k]: e.target.value })
                }
              />
            </label>
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>
                  <button
                    onClick={() => {
                      setSort(c);
                      setDesc(sort === c && !desc);
                    }}
                  >
                    {label(c, t)} {c === sort ? (desc ? "↓" : "↑") : ""}
                  </button>
                </th>
              ))}
              {action && <th />}
            </tr>
          </thead>
          <tbody>
            {matches.map((r, i) => (
              <tr
                className={
                  i < current * 15 || i >= (current + 1) * 15 ? "printOnly" : ""
                }
                key={String(r.id || i)}
              >
                {columns.map((c) => (
                  <td key={c}>
                    {c === "status" ? (
                      <span className={"pill " + String(r[c])}>
                        {display(c, r[c], data, t)}
                      </span>
                    ) : (
                      display(c, r[c], data, t)
                    )}
                  </td>
                ))}
                {action && <td>{action(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!matches.length && (
        <p className="empty">
          {t("لا توجد سجلات تطابق الاختيار", "No matching records")}
        </p>
      )}
      <footer>
        {matches.length} {t("سجل", "records")}
        <span />
        <button
          aria-label={t("السابق", "Previous")}
          disabled={!current}
          onClick={() => setPage(current - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        {current + 1} / {pages}
        <button
          aria-label={t("التالي", "Next")}
          disabled={current + 1 >= pages}
          onClick={() => setPage(current + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </footer>
    </section>
  );
}
