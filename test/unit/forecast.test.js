// Unit tests for the 7-day forecast. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { forecastSeries, weeklyGrowth, wape, backtest, BASE_AGE_WEEKS } = require('../../src/utils/forecast');

// Builds `days` consecutive days ending on `lastDate`, value from fn(dayIndex, weekday).
function series(days, fn, lastDate = '2026-12-17') {
  const end = Date.parse(`${lastDate}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const time = end - (days - 1 - i) * 86400000;
    const date = new Date(time).toISOString().slice(0, 10);
    return { date, value: fn(i, new Date(time).getUTCDay()) };
  });
}

test('weighted average is centred 2 weeks in the past', () => {
  assert.equal(BASE_AGE_WEEKS, 2);
});

test('flat history forecasts the same value', () => {
  const result = forecastSeries(series(56, () => 100));
  assert.equal(result.length, 7);
  assert.ok(result.every((r) => r.value === 100));
});

test('forecast dates start the day after the history', () => {
  const result = forecastSeries(series(56, () => 1, '2026-12-17'));
  assert.equal(result[0].date, '2026-12-18');
  assert.equal(result[6].date, '2026-12-24');
});

test('weekly pattern is kept: weekends low, weekdays high', () => {
  const officeLike = series(56, (_, weekday) => (weekday === 0 || weekday === 6 ? 10 : 100));
  const result = forecastSeries(officeLike);
  for (const r of result) {
    const weekday = new Date(`${r.date}T00:00:00Z`).getUTCDay();
    assert.equal(r.value, weekday === 0 || weekday === 6 ? 10 : 100, r.date);
  }
});

test('recent weeks weigh more than older weeks', () => {
  // Older 4 weeks: 100/day, last 4 weeks: 200/day -> growth is capped,
  // but the weighted base itself must already be 200 (all of the last 4 same weekdays are 200).
  const jump = series(56, (i) => (i < 28 ? 100 : 200));
  const value = forecastSeries(jump)[0].value;
  assert.ok(value > 200 && value <= 200 * 1.05 ** 2 + 0.1, `got ${value}`);
});

test('growth is limited to +-5% per week', () => {
  assert.equal(weeklyGrowth(series(56, (i) => (i < 28 ? 10 : 1000)).map((d) => d.value)), 1.05);
  assert.equal(weeklyGrowth(series(56, (i) => (i < 28 ? 1000 : 10)).map((d) => d.value)), 0.95);
  assert.equal(weeklyGrowth(series(20, () => 5).map((d) => d.value)), 1, 'too little data = no growth');
});

test('short history still forecasts (falls back gracefully)', () => {
  const result = forecastSeries(series(3, () => 12));
  assert.equal(result.length, 7);
  assert.ok(result.every((r) => r.value === 12));
});

test('WAPE', () => {
  assert.equal(wape([100, 100], [90, 110]), 0.1);
  assert.equal(wape([0, 0], [1, 1]), null, 'no actual sales -> undefined');
});

test('backtest on a perfectly weekly pattern has zero error', () => {
  const weekly = series(70, (_, weekday) => [5, 50, 50, 50, 50, 60, 8][weekday]);
  const result = backtest(weekly);
  assert.equal(result.wape, 0);
  assert.equal(result.naive_wape, 0);
  assert.equal(result.weeks, 4);
  assert.equal(result.points.length, 7);
  assert.equal(result.points[6].date, weekly[weekly.length - 1].date, 'points = most recent week');
});

test('backtest needs enough history', () => {
  assert.equal(backtest(series(20, () => 1)), null);
  assert.equal(backtest(series(55, () => 1)), null, '4 weeks of tests + 28 days of training = 56');
  assert.notEqual(backtest(series(56, () => 1)), null);
});

test('backtest beats the naive guess on a noisy weekly pattern', () => {
  // Weekly pattern + deterministic pseudo-noise: averaging 4 weeks should smooth the noise
  // better than copying last week.
  let seed = 7;
  const noise = () => { seed = (seed * 9301 + 49297) % 233280; return 0.75 + (seed / 233280) * 0.5; };
  const noisy = series(70, (_, weekday) => Math.round([20, 60, 60, 60, 60, 70, 25][weekday] * noise()));
  const result = backtest(noisy);
  assert.ok(result.wape < result.naive_wape, `method ${result.wape}% vs naive ${result.naive_wape}%`);
});
