// 7-day demand forecasting as PURE functions (no database) - see test/forecast.test.js.
//
// Method: "weighted same-weekday average with a growth adjustment"
//   1. For the day to forecast (e.g. a Monday), take the last 4 Mondays.
//      Weight recent weeks more: 40% / 30% / 20% / 10%.
//      -> captures the weekly pattern (quiet weekends at offices, busy parks ...).
//   2. That weighted average sits on average 2 weeks in the past
//      (0.4x1 + 0.3x2 + 0.2x3 + 0.1x4 = 2.0 weeks), so move it forward by
//      2 weeks of recent growth. Growth per week = (last 4 weeks / previous 4 weeks)^(1/4),
//      limited to +-5%/week so one unusual month cannot explode the forecast.
//
// Simple, explainable, and good with ~2 months of history. Needs 56 days for growth;
// with less it falls back to the plain weighted weekday average.

const WEIGHTS = [0.4, 0.3, 0.2, 0.1]; // most recent same-weekday first
const BASE_AGE_WEEKS = WEIGHTS.reduce((sum, w, i) => sum + w * (i + 1), 0); // 2.0
const MAX_WEEKLY_GROWTH = 0.05;

const DAY_MS = 86400000;
const toTime = (date) => Date.parse(`${date}T00:00:00Z`);
const addDays = (date, n) => new Date(toTime(date) + n * DAY_MS).toISOString().slice(0, 10);

const sum = (values) => values.reduce((a, b) => a + b, 0);
const round1 = (n) => Math.round(n * 10) / 10;

// Weekly growth factor from the last 56 days of values (1 = flat).
function weeklyGrowth(values) {
  if (values.length < 56) return 1;
  const recent = sum(values.slice(-28));
  const previous = sum(values.slice(-56, -28));
  if (previous <= 0 || recent <= 0) return 1;
  const growth = (recent / previous) ** (1 / 4); // 4 weeks between the two windows
  return Math.min(1 + MAX_WEEKLY_GROWTH, Math.max(1 - MAX_WEEKLY_GROWTH, growth));
}

// history: [{ date: 'YYYY-MM-DD', value }] - consecutive days, oldest first, complete days only.
// Returns `days` forecasts starting the day after the last history date.
function forecastSeries(history, days = 7) {
  if (history.length === 0) return [];
  const values = history.map((h) => h.value);
  const lastDate = history[history.length - 1].date;
  const indexByDate = new Map(history.map((h, i) => [h.date, i]));
  const growthAdjust = weeklyGrowth(values) ** BASE_AGE_WEEKS;

  const result = [];
  for (let h = 1; h <= days; h++) {
    const date = addDays(lastDate, h);
    // The same weekday 1, 2, 3, 4 weeks before `date` (only those inside the history).
    let weighted = 0;
    let weightUsed = 0;
    WEIGHTS.forEach((weight, k) => {
      const i = indexByDate.get(addDays(date, -7 * (k + 1)));
      if (i !== undefined) {
        weighted += weight * values[i];
        weightUsed += weight;
      }
    });
    // Not even one same weekday in history: use the overall average instead.
    const base = weightUsed > 0 ? weighted / weightUsed : sum(values) / values.length;
    result.push({ date, value: round1(base * growthAdjust) });
  }
  return result;
}

// WAPE = total absolute error / total actual. 0.08 means "8% off overall".
// Better than average % error when some days have very small (or zero) actuals.
function wape(actual, predicted) {
  const total = sum(actual);
  if (total === 0) return null;
  return sum(actual.map((a, i) => Math.abs(a - predicted[i]))) / total;
}

// Backtest: pretend it is `days` days earlier, forecast those days using only older data,
// and compare with what really happened. Repeated for `rounds` consecutive weeks
// (rolling-origin) because a single week is too noisy to judge a method by.
// Also scores the naive guess "same as the same day last week" - the method should beat it.
function backtest(history, days = 7, rounds = 4) {
  if (history.length < days * rounds + 28) return null; // not enough data for a fair test
  const actual = [];
  const predicted = [];
  const naive = [];
  let latest = null;
  for (let r = rounds - 1; r >= 0; r--) {
    const end = history.length - days * r; // test window = [end - days, end)
    const train = history.slice(0, end - days);
    const test = history.slice(end - days, end);
    const forecast = forecastSeries(train, days).map((f) => f.value);
    test.forEach((t, i) => {
      actual.push(t.value);
      predicted.push(forecast[i]);
      naive.push(history[end - days - 7 + i].value); // same day, one week earlier
    });
    if (r === 0) latest = test.map((t, i) => ({ date: t.date, actual: t.value, forecast: forecast[i] }));
  }
  const error = wape(actual, predicted);
  const naiveError = wape(actual, naive);
  return {
    weeks: rounds,
    wape: error === null ? null : round1(error * 100),
    naive_wape: naiveError === null ? null : round1(naiveError * 100),
    points: latest, // the most recent week, for a forecast-vs-actual table
  };
}

module.exports = { forecastSeries, weeklyGrowth, wape, backtest, BASE_AGE_WEEKS };
