const dashboardModel = require('../models/dashboard.model');
const machineModel = require('../models/machine.model');
const inventoryService = require('./inventory.service');
const forecastService = require('./forecast.service');
const d = require('../utils/dates');

const TREND_DAYS = 30;

// % change from previous to current; null when there is nothing to compare against.
const changePct = (current, previous) =>
  previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null;

// "Period to date" vs the same elapsed time in the previous period.
// e.g. this week Mon 00:00 -> now (Thu 15:00) vs last week Mon 00:00 -> Thu 15:00.
// Comparing full last week against a half-finished week would always look like a drop.
async function periodKpi(now, start, prevStart) {
  const elapsed = now - start;
  const prevEnd = new Date(Math.min(prevStart.getTime() + elapsed, start.getTime()));
  const [current, previous] = await Promise.all([
    dashboardModel.totalsBetween(d.format(start), d.format(now)),
    dashboardModel.totalsBetween(d.format(prevStart), d.format(prevEnd)),
  ]);
  return {
    revenue: current.revenue,
    transactions: current.transactions,
    prev_revenue: previous.revenue,
    change_pct: changePct(current.revenue, previous.revenue),
  };
}

exports.get = async () => {
  const now = d.parse(await dashboardModel.now());
  const today = d.startOfDay(now);
  const tomorrow = d.addDays(today, 1);
  const trendStart = d.addDays(today, -(TREND_DAYS - 1)); // last 30 days including today
  const prevTrendStart = d.addDays(trendStart, -TREND_DAYS);
  // The chart compares each day with the same weekday 4 weeks earlier, so weekly
  // patterns (quiet weekends) line up instead of zig-zagging against each other.
  const compareStart = d.addDays(trendStart, -28);

  const [todayKpi, weekKpi, monthKpi, daily, machineCounts, topProducts, locations, machines, machineRevenue, stockouts, forecast] =
    await Promise.all([
      // Today vs the same weekday last week (前週同曜日比) - fairer than vs yesterday.
      periodKpi(now, today, d.addDays(today, -7)),
      periodKpi(now, d.startOfWeek(now), d.addDays(d.startOfWeek(now), -7)),
      periodKpi(now, d.startOfMonth(now), d.startOfPrevMonth(now)),
      dashboardModel.dailyRevenue(d.format(prevTrendStart), d.format(tomorrow)),
      dashboardModel.machineCounts(),
      dashboardModel.topProducts(d.format(trendStart), d.format(tomorrow), 5),
      dashboardModel.revenueByLocation(d.format(trendStart), d.format(tomorrow)),
      machineModel.findAll(),
      dashboardModel.machineRevenue(d.format(prevTrendStart), d.format(trendStart), d.format(tomorrow)),
      inventoryService.stockouts({ within_days: 1 }),
      forecastService.get({}),
    ]);

  // Daily trend: 30 days, each paired with the same weekday 4 weeks earlier. Missing days = 0.
  const revenueByDate = new Map(daily.map((r) => [r.date, r.revenue]));
  const trend = [];
  for (let i = 0; i < TREND_DAYS; i++) {
    const date = d.formatDate(d.addDays(trendStart, i));
    const prevDate = d.formatDate(d.addDays(compareStart, i));
    trend.push({ date, revenue: revenueByDate.get(date) || 0, prev_revenue: revenueByDate.get(prevDate) || 0 });
  }

  const counts = Object.fromEntries(machineCounts.map((r) => [r.status, r.count]));
  const revenueByMachine = new Map(machineRevenue.map((r) => [r.machine_id, r]));
  const performance = machines
    .map((m) => {
      const r = revenueByMachine.get(m.id) || { revenue: 0, transactions: 0, prev_revenue: 0 };
      return {
        id: m.id,
        machine_code: m.machine_code,
        location_name: m.location_name,
        status: m.status,
        revenue: r.revenue,
        transactions: r.transactions,
        revenue_per_day: Math.round(r.revenue / TREND_DAYS),
        change_pct: changePct(r.revenue, r.prev_revenue),
        fill_rate: m.total_capacity ? Math.round((m.total_qty / m.total_capacity) * 100) : 0,
        low_stock_slots: m.low_stock_slots,
        empty_slots: m.empty_slots,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  return {
    as_of: d.format(now),
    kpis: { today: todayKpi, week: weekKpi, month: monthKpi },
    machines: {
      total: machines.length,
      active: counts.ACTIVE || 0,
      maintenance: counts.MAINTENANCE || 0,
      inactive: counts.INACTIVE || 0,
    },
    stock: stockouts.summary,
    forecast: forecast.summary,
    alerts: stockouts.data.slice(0, 5),
    trend,
    top_products: topProducts,
    locations,
    performance,
  };
};
