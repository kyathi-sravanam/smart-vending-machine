const user = layout.init('forecast');
const $ = (id) => document.getElementById(id);
const filters = $('filters');

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
// '2026-12-18' -> '12/18(金)' - the usual Japanese short date with weekday
const shortDate = (date) => {
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}(${weekday})`;
};

async function loadFilterOptions() {
  const [locations, machines, products] = await Promise.all([
    api.get('/locations'), api.get('/machines'), api.get('/products'),
  ]);
  ui.fillSelect($('f-location'), locations.map((l) => ({ value: l.id, label: l.name })), 'All (すべて)');
  ui.fillSelect($('f-machine'), machines.map((m) => ({ value: m.id, label: m.machine_code })), 'All (すべて)');
  ui.fillSelect($('f-product'), products.map((p) => ({ value: p.id, label: `${p.sku} ${p.name}` })), 'All (すべて)');
}

function renderKpis(data) {
  const { summary, accuracy } = data;
  const accuracyTile = accuracy
    ? ui.stat('Forecast error 予測誤差', `${accuracy.wape}%`,
      `vs ${accuracy.naive_wape}% for "same as last week" (${accuracy.weeks}-week backtest)`)
    : ui.stat('Forecast error 予測誤差', '-', 'Not enough history yet');
  $('kpis').replaceChildren(
    ui.stat('Next 7 days revenue 予測売上', ui.yen(summary.next_7d_revenue),
      ui.delta(summary.revenue_change_pct, ' vs last 7 days')),
    ui.stat('Next 7 days units 予測販売数', summary.next_7d_units.toLocaleString(),
      `last 7 days: ${summary.last_7d_units.toLocaleString()}`),
    accuracyTile
  );
}

function renderChart(data) {
  // One x-axis: 28 days of history followed by 7 forecast days.
  // The forecast line starts at the last actual point so the two lines connect.
  const labels = [...data.history, ...data.forecast].map((p) => shortDate(p.date));
  const n = data.history.length;
  const actual = [...data.history.map((p) => p.revenue), ...data.forecast.map(() => null)];
  const forecast = [
    ...data.history.map((p, i) => (i === n - 1 ? p.revenue : null)),
    ...data.forecast.map((p) => p.revenue),
  ];
  charts.line($('forecast-chart'), {
    labels,
    series: [
      { label: 'Actual 実績', data: actual, color: charts.colors.series },
      { label: 'Forecast 予測', data: forecast, color: charts.colors.forecast },
    ],
  });
  charts.tableView($('forecast-table'), ['Date', 'Actual', 'Forecast'], [
    ...data.history.map((p) => [p.date, ui.yen(p.revenue), '']),
    ...data.forecast.map((p) => [p.date, '', ui.yen(p.revenue)]),
  ]);
  $('method').textContent = `Method 予測方法: ${data.method}. Today (${data.generated_for}) is forecast too, because it is not finished yet.`;
}

function renderTables(data) {
  const companyWide = data.by_product.length > 0 && data.by_product[0].total_stock !== undefined;
  // Reorder columns only make sense company-wide (stock is not split by location).
  document.querySelectorAll('.reorder').forEach((th) => th.classList.toggle('hidden', !companyWide));
  $('reorder-hint').classList.toggle('hidden', !companyWide);

  const columns = [
    { render: (p) => `${p.sku} ${p.product_name}` },
    { render: (p) => p.last_7d_units.toLocaleString(), num: true },
    { render: (p) => p.forecast_7d_units.toLocaleString(), num: true },
    { render: (p) => ui.delta(p.change_pct), num: true },
  ];
  if (companyWide) {
    columns.push(
      { render: (p) => p.total_stock.toLocaleString(), num: true },
      {
        render: (p) => {
          if (p.days_of_cover === null) return '-';
          const kind = p.days_of_cover < 7 ? 'danger' : p.days_of_cover < 14 ? 'warning' : 'success';
          return ui.badge(`${p.days_of_cover} d`, kind);
        },
        num: true,
      },
      { render: (p) => (p.suggested_order ? ui.badge(`Order ${p.suggested_order.toLocaleString()}`, 'warning') : '✓'), num: true }
    );
  }
  ui.renderTable($('product-rows'), data.by_product, columns, 'No sales in this selection (販売なし)');

  ui.renderTable($('machine-rows'), data.by_machine, [
    { render: (m) => m.machine_code },
    { render: (m) => m.location_name || '-' },
    { render: (m) => ui.yen(m.last_7d_revenue), num: true },
    { render: (m) => ui.yen(m.forecast_7d_revenue), num: true },
    { render: (m) => ui.delta(m.change_pct), num: true },
  ], 'No sales in this selection (販売なし)');

  const points = data.accuracy?.points || [];
  ui.renderTable($('backtest-rows'), points, [
    { render: (p) => shortDate(p.date) },
    { render: (p) => ui.yen(Math.round(p.forecast)), num: true },
    { render: (p) => ui.yen(p.actual), num: true },
    {
      render: (p) => (p.actual ? `${Math.round(((p.forecast - p.actual) / p.actual) * 1000) / 10}%` : '-'),
      num: true,
    },
  ], 'Not enough history yet');
}

async function load() {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(filters)) if (value) params.set(key, value);
  document.querySelector('main').style.opacity = 0.6; // keep the old view, dimmed, while loading
  try {
    const data = await api.get(`/forecast?${params}`);
    renderKpis(data);
    renderChart(data);
    renderTables(data);
  } finally {
    document.querySelector('main').style.opacity = 1;
  }
}

filters.addEventListener('change', () => load().catch((err) => ui.toast(err.message, 'error')));

if (user) {
  charts.setup();
  loadFilterOptions().then(load).catch((err) => ui.toast(err.message, 'error'));
}
