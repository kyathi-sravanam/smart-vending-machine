const forecastModel = require('../models/forecast.model');
const stockModel = require('../models/stock.model');
const dashboardModel = require('../models/dashboard.model');
const d = require('../utils/dates');
const { forecastSeries, backtest } = require('../utils/forecast');
const { validate } = require('../utils/validate');

const HISTORY_DAYS = 63;      // 56 days for the forecast + 7 so the backtest also has 56
const CHART_HISTORY_DAYS = 28;
const HORIZON = 7;
const ORDER_COVER_DAYS = 14;  // reorder target: stock for the next 2 weeks of forecast demand

const sum = (values) => values.reduce((a, b) => a + b, 0);
const round = (n) => Math.round(n);
const changePct = (next, last) => (last > 0 ? Math.round(((next - last) / last) * 1000) / 10 : null);

// Turns rows [{ date, <key>, value }] into one complete daily series per key (missing days = 0).
function seriesBy(rows, keyOf, valueOf, dates) {
  const map = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!map.has(key)) map.set(key, new Map());
    const byDate = map.get(key);
    byDate.set(row.date, (byDate.get(row.date) || 0) + valueOf(row));
  }
  const result = new Map();
  for (const [key, byDate] of map) {
    result.set(key, dates.map((date) => ({ date, value: byDate.get(date) || 0 })));
  }
  return result;
}

exports.get = async (query) => {
  const filters = validate(query, {
    machine_id:  { type: 'int', min: 1 },
    product_id:  { type: 'int', min: 1 },
    location_id: { type: 'int', min: 1 },
  });

  // History = complete days only (up to yesterday). Today is still in progress,
  // so it is forecast like the other 6 days.
  const today = d.startOfDay(d.parse(await dashboardModel.now()));
  const to = d.formatDate(d.addDays(today, -1));
  const from = d.formatDate(d.addDays(today, -HISTORY_DAYS));
  const dates = d.dateRange(from, to);
  const range = { ...filters, from, to };

  const [productRows, machineRows] = await Promise.all([
    forecastModel.dailyByProduct(range),
    forecastModel.dailyByMachine(range),
  ]);

  // ---- Totals ----
  const all = () => 'all';
  const revenueSeries = seriesBy(productRows, all, (r) => r.revenue, dates).get('all')
    || dates.map((date) => ({ date, value: 0 }));
  const unitSeries = seriesBy(productRows, all, (r) => r.units, dates).get('all')
    || dates.map((date) => ({ date, value: 0 }));

  const revenueForecast = forecastSeries(revenueSeries, HORIZON);
  const unitForecast = forecastSeries(unitSeries, HORIZON);
  const last7Revenue = sum(revenueSeries.slice(-7).map((p) => p.value));
  const next7Revenue = round(sum(revenueForecast.map((f) => f.value)));
  const last7Units = sum(unitSeries.slice(-7).map((p) => p.value));
  const next7Units = round(sum(unitForecast.map((f) => f.value)));

  // ---- Per product (with reorder suggestion when looking at the whole company) ----
  const companyWide = !filters.machine_id && !filters.location_id;
  const stock = companyWide ? new Map((await stockModel.overview()).map((s) => [s.product_id, s])) : null;
  const productInfo = new Map(productRows.map((r) => [r.product_id, r]));
  const byProduct = [...seriesBy(productRows, (r) => r.product_id, (r) => r.units, dates)].map(([productId, series]) => {
    const forecast7 = round(sum(forecastSeries(series, HORIZON).map((f) => f.value)));
    const last7 = sum(series.slice(-7).map((p) => p.value));
    const row = {
      product_id: productId,
      sku: productInfo.get(productId).sku,
      product_name: productInfo.get(productId).product_name,
      last_7d_units: last7,
      forecast_7d_units: forecast7,
      change_pct: changePct(forecast7, last7),
    };
    if (stock) {
      const s = stock.get(productId);
      const totalStock = s ? s.warehouse_qty + s.vehicle_qty + s.machine_qty : 0;
      const daily = forecast7 / HORIZON;
      row.total_stock = totalStock;
      row.days_of_cover = daily > 0 ? Math.round((totalStock / daily) * 10) / 10 : null;
      // Order enough to cover the next ORDER_COVER_DAYS of forecast demand.
      row.suggested_order = Math.max(0, Math.ceil(daily * ORDER_COVER_DAYS - totalStock));
    }
    return row;
  }).sort((a, b) => (b.suggested_order ?? 0) - (a.suggested_order ?? 0) || b.forecast_7d_units - a.forecast_7d_units);

  // ---- Per machine ----
  const machineInfo = new Map(machineRows.map((r) => [r.machine_id, r]));
  const byMachine = [...seriesBy(machineRows, (r) => r.machine_id, (r) => r.revenue, dates)].map(([machineId, series]) => {
    const forecast7 = round(sum(forecastSeries(series, HORIZON).map((f) => f.value)));
    const last7 = sum(series.slice(-7).map((p) => p.value));
    return {
      machine_id: machineId,
      machine_code: machineInfo.get(machineId).machine_code,
      location_name: machineInfo.get(machineId).location_name,
      last_7d_revenue: last7,
      forecast_7d_revenue: forecast7,
      change_pct: changePct(forecast7, last7),
    };
  }).sort((a, b) => b.forecast_7d_revenue - a.forecast_7d_revenue);

  return {
    generated_for: d.formatDate(today),
    method: 'Weighted same-weekday average (40/30/20/10% of the last 4 weeks) with a growth adjustment (max ±5%/week)',
    summary: {
      next_7d_revenue: next7Revenue,
      last_7d_revenue: last7Revenue,
      revenue_change_pct: changePct(next7Revenue, last7Revenue),
      next_7d_units: next7Units,
      last_7d_units: last7Units,
    },
    accuracy: backtest(revenueSeries, HORIZON),
    history: revenueSeries.slice(-CHART_HISTORY_DAYS).map((p, i) => ({
      date: p.date, revenue: p.value, units: unitSeries.slice(-CHART_HISTORY_DAYS)[i].value,
    })),
    forecast: revenueForecast.map((f, i) => ({ date: f.date, revenue: round(f.value), units: round(unitForecast[i].value) })),
    by_product: byProduct,
    by_machine: byMachine,
  };
};
