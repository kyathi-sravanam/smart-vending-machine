const user = layout.init('analytics');
const $ = (id) => document.getElementById(id);
const filters = $('filters');
const preset = $('preset');

const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const pct = (n) => `${n}%`;

// Preset periods fill the date boxes; editing a date switches the preset to "Custom".
function applyPreset() {
  if (preset.value === 'custom') return;
  filters.elements.to.value = ui.todayJst();
  filters.elements.from.value = ui.todayJst(-(Number(preset.value) - 1));
}

async function loadFilterOptions() {
  const [locations, machines, products] = await Promise.all([
    api.get('/locations'), api.get('/machines'), api.get('/products'),
  ]);
  ui.fillSelect($('f-location'), locations.map((l) => ({ value: l.id, label: l.name })), 'All (すべて)');
  ui.fillSelect($('f-machine'), machines.map((m) => ({ value: m.id, label: m.machine_code })), 'All (すべて)');
  ui.fillSelect($('f-product'), products.map((p) => ({ value: p.id, label: `${p.sku} ${p.name}` })), 'All (すべて)');
}

function renderKpis(summary, days) {
  const avgTicket = summary.transactions ? Math.round(summary.revenue / summary.transactions) : 0;
  $('kpis').replaceChildren(
    ui.stat('Revenue 売上', ui.yen(summary.revenue), `${days} days`),
    ui.stat('Per day 日販', ui.yen(summary.revenue_per_day)),
    ui.stat('Transactions 取引数', summary.transactions.toLocaleString()),
    ui.stat('Units sold 販売本数', summary.units.toLocaleString()),
    ui.stat('Avg. sale 客単価', ui.yen(avgTicket))
  );
}

function render(data) {
  renderKpis(data.summary, data.filters.days);

  // Daily trend (single series: the title names it, so no legend)
  charts.line($('daily-chart'), {
    labels: data.daily.map((d) => shortDate(d.date)),
    series: [{ label: 'Revenue', data: data.daily.map((d) => d.revenue), color: charts.colors.series }],
  });
  charts.tableView($('daily-table'), ['Date', 'Revenue', 'Transactions', 'Units'],
    data.daily.map((d) => [d.date, ui.yen(d.revenue), d.transactions.toLocaleString(), d.units.toLocaleString()]));

  // Hour of day
  charts.bar($('hour-chart'), {
    labels: data.by_hour.map((h) => `${h.hour}時`),
    data: data.by_hour.map((h) => h.revenue),
    label: 'Revenue',
  });
  charts.tableView($('hour-table'), ['Hour', 'Revenue', 'Transactions'],
    data.by_hour.map((h) => [`${h.hour}:00`, ui.yen(h.revenue), h.transactions.toLocaleString()]));

  // Weekday averages
  charts.bar($('weekday-chart'), {
    labels: data.by_weekday.map((w) => w.label),
    data: data.by_weekday.map((w) => w.avg_revenue),
    label: 'Avg. revenue per day',
  });
  charts.tableView($('weekday-table'), ['Weekday', 'Avg. revenue per day'],
    data.by_weekday.map((w) => [w.label, ui.yen(w.avg_revenue)]));

  // Products: top 10 chart + full table
  const top = data.by_product.slice(0, 10);
  charts.bar($('product-chart'), {
    labels: top.map((p) => p.name),
    data: top.map((p) => p.revenue),
    label: 'Revenue',
    horizontal: true,
  });
  ui.renderTable($('product-rows'), data.by_product, [
    { render: (p) => p.sku },
    { render: (p) => p.name },
    { render: (p) => p.category },
    { render: (p) => p.units.toLocaleString(), num: true },
    { render: (p) => ui.yen(p.revenue), num: true },
    { render: (p) => pct(p.share), num: true },
    { render: (p) => ui.yen(p.gross_profit), num: true },
    { render: (p) => (p.revenue ? pct(Math.round((p.gross_profit / p.revenue) * 100)) : '-'), num: true },
  ]);

  ui.renderTable($('machine-rows'), data.by_machine, [
    { render: (m) => m.machine_code },
    { render: (m) => m.location_name || '-' },
    { render: (m) => ui.yen(m.revenue), num: true },
    { render: (m) => ui.yen(m.revenue_per_day), num: true },
    { render: (m) => pct(m.share), num: true },
  ]);
  ui.renderTable($('location-rows'), data.by_location, [
    { render: (l) => l.name },
    { render: (l) => l.location_type },
    { render: (l) => l.machines, num: true },
    { render: (l) => ui.yen(l.revenue), num: true },
    { render: (l) => pct(l.share), num: true },
  ]);
}

async function load() {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(filters)) if (value) params.set(key, value);
  // Keep the previous charts visible (dimmed) while new data loads - no layout jump.
  document.querySelector('main').style.opacity = 0.6;
  try {
    render(await api.get(`/analytics?${params}`));
  } finally {
    document.querySelector('main').style.opacity = 1;
  }
}

function reload() {
  load().catch((err) => ui.toast(err.message, 'error'));
}

preset.addEventListener('change', () => {
  applyPreset();
  reload();
});
filters.addEventListener('change', (e) => {
  if (e.target === preset) return; // handled above
  if (e.target.name === 'from' || e.target.name === 'to') preset.value = 'custom';
  reload();
});

if (user) {
  charts.setup();
  applyPreset();
  loadFilterOptions().then(load).catch((err) => ui.toast(err.message, 'error'));
}
