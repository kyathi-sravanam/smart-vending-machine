// CSV export that opens correctly in Japanese Excel. Pure function - see test/csv.test.js.
//
// - UTF-8 with a BOM: without the BOM, Excel (ja-JP) guesses Shift_JIS and Japanese text is garbled.
// - CRLF line endings (Windows/Excel standard).
// - Numbers are written raw (no ¥ or commas) so Excel can calculate with them.
// - CSV injection guard: text starting with = + - @ would run as a formula in Excel,
//   so it is prefixed with ' (shown as plain text).

const BOM = '﻿';
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`; // quote, and double any "
  return text;
}

// columns: [{ key, label }]; rows: objects; totals: optional object shown as a last row.
function toCsv(columns, rows, totals) {
  const lines = [columns.map((c) => cell(c.label)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(row[c.key])).join(','));
  if (totals) lines.push(columns.map((c) => cell(totals[c.key])).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}

module.exports = { toCsv, cell, BOM };
