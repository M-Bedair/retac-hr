import { test } from "node:test";
import assert from "node:assert/strict";
import { importEmployees, exportSheet } from "../src/lib/workbook.ts";
import ExcelJS from "exceljs";
const keys = [
  "employee_code",
  "name_ar",
  "name_en",
  "department_id",
  "hire_date",
];
const fake = {
  employee_code: "001",
  name_ar: "منى",
  name_en: "Mona",
  department_id: "department-a",
  hire_date: "2026-01-02",
};
async function workbook(rows) {
  const book = new ExcelJS.Workbook();
  const s = book.addWorksheet("employees");
  s.addRows([keys, ...rows]);
  return new File([await book.xlsx.writeBuffer()], "employees.xlsx");
}
test("Excel export/import round trip preserves bilingual names, dates and leading zeros", async () => {
  let blob;
  const old = URL.createObjectURL;
  URL.createObjectURL = (b) => {
    blob = b;
    return "blob:test";
  };
  global.document = { createElement: () => ({ click() {} }) };
  try {
    await exportSheet("employees", keys, [fake]);
    const data = await importEmployees(
      new File([blob], "employees.xlsx"),
      keys,
      [],
      [{ id: "department-a" }],
    );
    assert.deepEqual(data, [fake]);
  } finally {
    URL.createObjectURL = old;
    delete global.document;
  }
});
test("Excel validation rejects duplicate IDs, unknown departments, formulas and missing fields", async () => {
  const row = keys.map((k) => fake[k]);
  for (const values of [
    [row, row],
    [[...row.slice(0, 3), "unknown", row[4]]],
    [[{ formula: "1+1" }, ...row.slice(1)]],
    [[row[0], null, ...row.slice(2)]],
  ]) {
    const file = await workbook(values);
    await assert.rejects(
      importEmployees(file, keys, [], [{ id: "department-a" }]),
    );
  }
});
