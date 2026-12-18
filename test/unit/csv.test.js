// Unit tests for CSV export. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { toCsv, cell, BOM } = require('../../src/utils/csv');

test('starts with a UTF-8 BOM and uses CRLF line endings', () => {
  const csv = toCsv([{ key: 'a', label: 'A' }], [{ a: 1 }]);
  assert.ok(csv.startsWith(BOM));
  assert.equal(csv, `${BOM}A\r\n1\r\n`);
});

test('Japanese text is kept as-is', () => {
  assert.equal(cell('品川駅'), '品川駅');
});

test('commas, quotes and newlines are quoted correctly', () => {
  assert.equal(cell('Tokyo, Minato-ku'), '"Tokyo, Minato-ku"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell('line1\nline2'), '"line1\nline2"');
});

test('formula injection is neutralised for text, not for numbers', () => {
  assert.equal(cell('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"');
  assert.equal(cell('+81 3 1234'), "'+81 3 1234");
  assert.equal(cell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(cell(-5), '-5', 'a real negative number stays a number');
});

test('empty values become empty cells', () => {
  assert.equal(cell(null), '');
  assert.equal(cell(undefined), '');
  assert.equal(cell(0), '0');
});

test('totals row is appended', () => {
  const columns = [{ key: 'name', label: 'Name' }, { key: 'revenue', label: 'Revenue (売上)' }];
  const csv = toCsv(columns, [{ name: 'A', revenue: 100 }, { name: 'B', revenue: 50 }], { name: 'Total', revenue: 150 });
  assert.equal(csv, `${BOM}Name,Revenue (売上)\r\nA,100\r\nB,50\r\nTotal,150\r\n`);
});
