import type { Row } from "./catalog";
export async function exportSheet(
  name: string,
  columns: string[],
  data: Row[],
) {
  const { Workbook } = (await import("exceljs")).default;
  const book = new Workbook(),
    sheet = book.addWorksheet(name.slice(0, 31));
  sheet.columns = columns.map((key) => ({ header: key, key, width: 24 }));
  data.forEach((r) =>
    sheet.addRow(columns.map((c) => (r[c] == null ? "" : String(r[c])))),
  );
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0B132B" },
  };
  const bytes = await book.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function importEmployees(
  file: File,
  allowed: string[],
  existing: Row[],
  departments: Row[],
  accounts: Row[] = [],
  allowAccountLinks = false,
) {
  const { Workbook } = (await import("exceljs")).default;
  if (file.size > 10 * 1024 * 1024) throw Error("10 MB maximum");
  const book = new Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.worksheets[0];
  if (!sheet) throw Error("Empty workbook");
  const keys = (sheet.getRow(1).values as unknown[]).slice(1).map(String);
  if (
    keys.some((k) => !allowed.includes(k)) ||
    new Set(keys).size !== keys.length
  )
    throw Error("Invalid columns");
  const required = [
    "employee_code",
    "name_ar",
    "name_en",
    "department_id",
    "hire_date",
  ];
  if (required.some((k) => !keys.includes(k))) throw Error(required.join(", "));
  const seen = new Set(existing.map((r) => r.employee_code));
  const result: Row[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const r: Row = {};
    keys.forEach((key, i) => {
      const v = row.getCell(i + 1).value;
      if (v instanceof Date) r[key] = v.toISOString().slice(0, 10);
      else if (v != null && typeof v === "object")
        throw Error("Row " + index + " · " + key);
      else if (v != null && String(v).trim()) r[key] = String(v).trim();
    });
    if (
      required.some((k) => !r[k]) ||
      seen.has(r.employee_code) ||
      !departments.some((d) => d.id === r.department_id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(r.hire_date)) ||
      (r.status &&
        !["active", "inactive", "suspended", "terminated"].includes(
          String(r.status),
        ))
    )
      throw Error("Invalid employee row " + index);
    const date = new Date(String(r.hire_date) + "T00:00:00Z");
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== r.hire_date
    )
      throw Error("Invalid hire date · " + index);
    if (r.manager_id && !existing.some((e) => e.id === r.manager_id))
      throw Error("Unknown manager · " + index);
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.email)))
      throw Error("Invalid email · " + index);
    if (
      r.user_id &&
      (!allowAccountLinks ||
        !accounts.some((a) => a.id === r.user_id) ||
        [...existing, ...result].some((e) => e.user_id === r.user_id))
    )
      throw Error("Invalid account link · " + index);
    seen.add(r.employee_code);
    result.push(r);
  });
  return result;
}
