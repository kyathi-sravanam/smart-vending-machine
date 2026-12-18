// Date helpers for Japan wall-clock times like '2026-12-18 15:30:00'.
// We store them in Date objects whose *UTC* fields hold the Japan time, so this
// computer's own timezone (e.g. India) can never shift the result.
const DAY_MS = 86400000;

const parse = (text) => new Date(`${text.replace(' ', 'T')}Z`);
const format = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
const formatDate = (date) => date.toISOString().slice(0, 10);
const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);
const startOfDay = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

// Japanese business weeks start on Monday.
const startOfWeek = (date) => addDays(startOfDay(date), -((date.getUTCDay() + 6) % 7));
const startOfMonth = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
const startOfPrevMonth = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));

// Whole days between two 'YYYY-MM-DD' dates, inclusive: ('2026-12-01', '2026-12-03') -> 3
const daysBetween = (from, to) => Math.round((parse(`${to} 00:00:00`) - parse(`${from} 00:00:00`)) / DAY_MS) + 1;

// Every date from `from` to `to` inclusive, as 'YYYY-MM-DD'.
function dateRange(from, to) {
  const dates = [];
  for (let d = parse(`${from} 00:00:00`); formatDate(d) <= to; d = addDays(d, 1)) dates.push(formatDate(d));
  return dates;
}

module.exports = {
  DAY_MS, parse, format, formatDate, addDays, startOfDay, startOfWeek, startOfMonth, startOfPrevMonth,
  daysBetween, dateRange,
};
