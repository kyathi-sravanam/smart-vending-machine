// Shared chart styling on top of Chart.js (public/vendor/chart.umd.min.js, loaded by each page that draws charts).
// Rules: one measure per chart (never two y-axes), thin lines, bars rounded only at the
// data end, solid hairline grid, a legend only when there are 2+ series, and every chart
// has a "View as table" twin so no value is only readable by hovering.
const charts = {
  // Colors by ROLE. `series` passed the palette validator (contrast >= 3:1 on white).
  colors: {
    series: '#2a78d6',   // the main data series
    forecast: '#eb6834', // forecast line (second categorical slot; blue/orange pair validated for colour-blindness)
    previous: '#b4b2a9', // comparison period: recessive gray, so "now" stands out
    grid: '#e1e0d9',
    baseline: '#c3c2b7',
    axis: '#898781',
    text: '#52514e',
  },
  instances: new Map(), // canvas -> Chart, so re-rendering replaces the old chart

  yenCompact: new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', notation: 'compact' }),

  setup() {
    Chart.defaults.font.family = 'system-ui, "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif';
    Chart.defaults.font.size = 12;
    Chart.defaults.color = charts.colors.text;
  },

  render(canvas, config) {
    charts.instances.get(canvas)?.destroy();
    charts.instances.set(canvas, new Chart(canvas, config));
  },

  // Value axis + tooltip formatting. format: 'yen' | 'number'
  valueFormat(format) {
    return format === 'yen'
      ? { tick: (v) => charts.yenCompact.format(v), full: (v) => ui.yen(v) }
      : { tick: (v) => v.toLocaleString(), full: (v) => v.toLocaleString() };
  },

  baseOptions({ format, legend, horizontal = false }) {
    const fmt = charts.valueFormat(format);
    const valueAxis = {
      beginAtZero: true,
      grid: { color: charts.colors.grid },
      border: { display: false },
      ticks: { color: charts.colors.axis, callback: fmt.tick, maxTicksLimit: 6 },
    };
    const categoryAxis = {
      grid: { display: false },
      border: { color: charts.colors.baseline },
      ticks: { color: charts.colors.axis, autoSkip: true, maxRotation: 0 },
    };
    if (horizontal) {
      // Long names would be clipped on phones; shorten them (tooltip + table keep the full name).
      categoryAxis.ticks.callback = function shorten(value) {
        const label = this.getLabelForValue(value);
        return label.length > 20 ? `${label.slice(0, 19)}…` : label;
      };
    }
    return {
      responsive: true,
      maintainAspectRatio: false, // the .chart-box CSS decides the height (axis labels included)
      indexAxis: horizontal ? 'y' : 'x',
      interaction: { mode: 'index', intersect: false, axis: horizontal ? 'y' : 'x' }, // hover anywhere in the column
      plugins: {
        legend: {
          display: legend,
          position: 'top',
          align: 'end',
          labels: { usePointStyle: true, pointStyle: 'line', boxWidth: 18, color: charts.colors.text },
        },
        tooltip: {
          callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${fmt.full(horizontal ? ctx.parsed.x : ctx.parsed.y)}` },
        },
      },
      scales: horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis },
    };
  },

  // series: [{ label, data, color }]
  line(canvas, { labels, series, format = 'yen' }) {
    charts.render(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: series.map((s) => ({
          label: s.label,
          data: s.data,
          borderColor: s.color,
          backgroundColor: s.color,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBorderColor: '#fff',
          pointHoverBorderWidth: 2,
          tension: 0.25,
        })),
      },
      options: charts.baseOptions({ format, legend: series.length > 1 }),
    });
  },

  // A single series of bars, one color for every bar (categories have no order to encode).
  bar(canvas, { labels, data, label, format = 'yen', horizontal = false }) {
    charts.render(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label,
          data,
          backgroundColor: charts.colors.series,
          borderRadius: 4,
          borderSkipped: 'start', // round only the data end, square at the baseline
          barPercentage: 0.8,
          categoryPercentage: 0.9,
          maxBarThickness: 36,
        }],
      },
      options: charts.baseOptions({ format, legend: false, horizontal }),
    });
  },

  // Fills a <details> element with an accessible table of the same numbers.
  tableView(details, headers, rows) {
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    headers.forEach((h, i) => {
      const th = document.createElement('th');
      th.textContent = h;
      if (i > 0) th.className = 'num';
      head.append(th);
    });
    const body = table.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      row.forEach((value, i) => {
        const td = tr.insertCell();
        td.textContent = value;
        if (i > 0) td.className = 'num';
      });
    }
    let summary = details.querySelector('summary');
    if (!summary) {
      summary = document.createElement('summary');
      summary.textContent = 'View as table (表で表示)';
    }
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    wrap.append(table);
    details.replaceChildren(summary, wrap);
  },
};
