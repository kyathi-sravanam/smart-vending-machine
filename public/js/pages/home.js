const user = layout.init('home');
const $ = (id) => document.getElementById(id);

const STATUS_BADGES = {
  ACTIVE: ['Active 稼働中', 'success'],
  MAINTENANCE: ['Maintenance 点検中', 'warning'],
  INACTIVE: ['Inactive 停止', 'neutral'],
};
const ALERT_BADGES = { SOLD_OUT: ['Sold out', 'danger'], LOW: ['Low', 'warning'], AT_RISK: ['At risk', 'neutral'] };

// '2026-12-18' -> '12/18' (Japanese month/day order)
const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

function renderKpis(data) {
  const { today, week, month } = data.kpis;
  const link = (href, tile) => {
    const a = document.createElement('a');
    a.href = href;
    a.append(...tile.childNodes);
    tile.replaceChildren(a);
    return tile;
  };
  $('kpis').replaceChildren(
    ui.stat('Today 本日売上', ui.yen(today.revenue), ui.delta(today.change_pct, ' vs same day last week')),
    ui.stat('This week 今週売上', ui.yen(week.revenue), ui.delta(week.change_pct, ' vs last week, same point')),
    ui.stat('This month 今月売上', ui.yen(month.revenue), ui.delta(month.change_pct, ' vs last month, same point')),
    link('/pages/forecast.html', ui.stat('Next 7 days 7日間予測', ui.yen(data.forecast.next_7d_revenue),
      ui.delta(data.forecast.revenue_change_pct, ' vs last 7 days'))),
    link('/pages/machines.html', ui.stat('Machines 稼働台数', `${data.machines.active} / ${data.machines.total}`,
      `${data.machines.maintenance} maintenance · ${data.machines.inactive} inactive`)),
    link('/pages/inventory.html#stockouts', ui.stat('Stock alerts 欠品', `${data.stock.sold_out + data.stock.low}`,
      `${data.stock.sold_out} sold out · ${data.stock.low} low · ${data.stock.at_risk} at risk`))
  );
}

function renderTrend(trend) {
  // The last point is today, which is still in progress - say so in the label.
  const labels = trend.map((t, i) => (i === trend.length - 1 ? `${shortDate(t.date)} (today)` : shortDate(t.date)));
  charts.line($('trend-chart'), {
    labels,
    series: [
      { label: 'Last 30 days 今期', data: trend.map((t) => t.revenue), color: charts.colors.series },
      { label: '4 weeks earlier 4週前', data: trend.map((t) => t.prev_revenue), color: charts.colors.previous },
    ],
  });
  charts.tableView($('trend-table'), ['Date', 'Revenue', 'Same weekday 4 weeks earlier'],
    trend.map((t) => [t.date, ui.yen(t.revenue), ui.yen(t.prev_revenue)]));
}

function renderProducts(products) {
  charts.bar($('products-chart'), {
    labels: products.map((p) => p.name),
    data: products.map((p) => p.revenue),
    label: 'Revenue',
    horizontal: true,
  });
  charts.tableView($('products-table'), ['Product', 'Units', 'Revenue'],
    products.map((p) => [p.name, p.units.toLocaleString(), ui.yen(p.revenue)]));
}

function renderLocations(locations) {
  charts.bar($('locations-chart'), {
    labels: locations.map((l) => l.name),
    data: locations.map((l) => l.revenue),
    label: 'Revenue',
    horizontal: true,
  });
  charts.tableView($('locations-table'), ['Location', 'Machines', 'Transactions', 'Revenue'],
    locations.map((l) => [l.name, l.machines, l.transactions.toLocaleString(), ui.yen(l.revenue)]));
}

function renderAlerts(alerts) {
  ui.renderTable($('alert-rows'), alerts, [
    { render: (a) => ui.badge(...ALERT_BADGES[a.stock_status]) },
    { render: (a) => a.machine_code },
    { render: (a) => a.slot_code },
    { render: (a) => a.product_name },
    { render: (a) => `${a.current_qty}/${a.capacity}`, num: true },
    { render: (a) => (a.days_left === null ? '-' : `${a.days_left} d`), num: true },
  ], 'No stockout risks (欠品リスクなし)');
}

function renderPerformance(rows) {
  ui.renderTable($('perf-rows'), rows, [
    {
      render: (m) => {
        const a = document.createElement('a');
        a.href = `/pages/machine-detail.html?id=${m.id}`;
        a.textContent = m.machine_code;
        return a;
      },
    },
    { render: (m) => m.location_name || '— Not installed' },
    { render: (m) => ui.badge(...STATUS_BADGES[m.status]) },
    { render: (m) => ui.yen(m.revenue), num: true },
    { render: (m) => ui.delta(m.change_pct), num: true },
    { render: (m) => ui.yen(m.revenue_per_day), num: true },
    { render: (m) => m.transactions.toLocaleString(), num: true },
    { render: (m) => `${m.fill_rate}%`, num: true },
    { render: (m) => `${m.low_stock_slots} / ${m.empty_slots}`, num: true },
  ]);
}

async function load() {
  const data = await api.get('/dashboard');
  $('as-of').textContent = `As of ${data.as_of} JST`;
  renderKpis(data);
  renderTrend(data.trend);
  renderProducts(data.top_products);
  renderLocations(data.locations);
  renderAlerts(data.alerts);
  renderPerformance(data.performance);
}

if (user) {
  charts.setup();
  $('refresh').addEventListener('click', () => load().catch((err) => ui.toast(err.message, 'error')));
  load().catch((err) => ui.toast(err.message, 'error'));
}
