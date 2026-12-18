const analyticsModel = require('../models/analytics.model');
const saleModel = require('../models/sale.model');
const dashboardModel = require('../models/dashboard.model');
const AppError = require('../utils/AppError');
const d = require('../utils/dates');
const { validate } = require('../utils/validate');

const MAX_RANGE_DAYS = 366;
const WEEKDAYS = ['Mon 月', 'Tue 火', 'Wed 水', 'Thu 木', 'Fri 金', 'Sat 土', 'Sun 日'];

const FILTER_SCHEMA = {
  from:        { type: 'date', label: 'From date' },
  to:          { type: 'date', label: 'To date' },
  machine_id:  { type: 'int', min: 1 },
  product_id:  { type: 'int', min: 1 },
  location_id: { type: 'int', min: 1 },
};

exports.get = async (query) => {
  const filters = validate(query, FILTER_SCHEMA);

  // Default range: the last 30 days (Japan time).
  const today = d.formatDate(d.parse(await dashboardModel.now()));
  filters.to = filters.to || today;
  filters.from = filters.from || d.formatDate(d.addDays(d.parse(`${filters.to} 00:00:00`), -29));
  if (filters.from > filters.to) throw new AppError(400, 'From date must be before To date');
  const days = d.daysBetween(filters.from, filters.to);
  if (days > MAX_RANGE_DAYS) throw new AppError(400, `Date range can be at most ${MAX_RANGE_DAYS} days`);

  const [summary, daily, products, machines, locations, hours, weekdays] = await Promise.all([
    saleModel.summary(filters),
    analyticsModel.daily(filters),
    analyticsModel.byProduct(filters),
    analyticsModel.byMachine(filters),
    analyticsModel.byLocation(filters),
    analyticsModel.byHour(filters),
    analyticsModel.byWeekday(filters),
  ]);

  // Fill gaps so charts show every day / hour / weekday, even with zero sales.
  const dailyByDate = new Map(daily.map((r) => [r.date, r]));
  const hourMap = new Map(hours.map((r) => [r.hour, r]));
  const weekdayMap = new Map(weekdays.map((r) => [r.weekday, r]));
  const share = (revenue) => (summary.revenue ? Math.round((revenue / summary.revenue) * 1000) / 10 : 0);

  return {
    filters: { ...filters, days },
    summary: { ...summary, revenue_per_day: Math.round(summary.revenue / days) },
    daily: d.dateRange(filters.from, filters.to).map((date) => ({
      date,
      revenue: dailyByDate.get(date)?.revenue || 0,
      transactions: dailyByDate.get(date)?.transactions || 0,
      units: dailyByDate.get(date)?.units || 0,
    })),
    by_product: products.map((p) => ({
      ...p,
      share: share(p.revenue),
      gross_profit: p.revenue - p.cost, // 粗利
    })),
    by_machine: machines.map((m) => ({ ...m, share: share(m.revenue), revenue_per_day: Math.round(m.revenue / days) })),
    by_location: locations.map((l) => ({ ...l, share: share(l.revenue) })),
    by_hour: [...Array(24).keys()].map((hour) => ({
      hour,
      revenue: hourMap.get(hour)?.revenue || 0,
      transactions: hourMap.get(hour)?.transactions || 0,
    })),
    // Average per weekday (a range may contain e.g. 5 Mondays but 4 Sundays).
    by_weekday: WEEKDAYS.map((label, i) => {
      const row = weekdayMap.get(i);
      return { weekday: i, label, avg_revenue: row ? Math.round(row.revenue / row.days) : 0 };
    }),
  };
};
