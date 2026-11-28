import { test } from "node:test";
import assert from "node:assert/strict";
import { toCSV } from "../src/csv.js";

test("CSV preserves Arabic, commas, quotes and line breaks", () => {
  const csv = toCSV([
    { الاسم: "أحمد، محمد", الوصف: 'طباعة "بنر",\nجديد', القيمة: 1250.5 },
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"أحمد، محمد"'));
  assert.ok(csv.includes('"طباعة ""بنر"",\nجديد"'));
  assert.ok(csv.includes('"1250.5"'));
});

test("CSV prevents user-controlled spreadsheet formulas", () => {
  for (const value of [
    '=HYPERLINK("bad")',
    "+123",
    "-1+1",
    "@SUM(A1)",
    "\t=1+1",
  ]) {
    assert.ok(toCSV([{ value }]).includes("\"'"));
  }
  assert.ok(toCSV([{ number: -12 }]).includes('"-12"'));
  assert.equal(toCSV([]), "\uFEFF");
});
