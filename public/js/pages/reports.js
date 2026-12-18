const user = layout.init('reports', ['ADMIN']);
const $ = (id) => document.getElementById(id);
const form = $('options');

// Defaults: this month so far; settlement = last month (a finished month).
form.elements.from.value = `${ui.todayJst().slice(0, 8)}01`;
form.elements.to.value = ui.todayJst();
const [year, month] = ui.todayJst().split('-').map(Number);
form.elements.month.value = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;

// Format a value by its column type (the report tells us the type of every column).
function format(value, type) {
  if (value === null || value === undefined || value === '') return '';
  if (type === 'yen') return ui.yen(value);
  if (type === 'number') return value.toLocaleString();
  if (type === 'percent') return `${value}%`;
  return String(value);
}

// Only send the options that matter for the chosen report.
function queryString(extra = {}) {
  const type = $('type').value;
  const params = new URLSearchParams(extra);
  if (type === 'settlement') {
    params.set('month', form.elements.month.value);
  } else {
    params.set('from', form.elements.from.value);
    params.set('to', form.elements.to.value);
  }
  if (type === 'sales') params.set('group_by', form.elements.group_by.value);
  return `/reports/${type}?${params}`;
}

function showFields() {
  const type = $('type').value;
  document.querySelectorAll('.range-field').forEach((el) => el.classList.toggle('hidden', type === 'settlement'));
  document.querySelector('.month-field').classList.toggle('hidden', type !== 'settlement');
  document.querySelector('.group-field').classList.toggle('hidden', type !== 'sales');
}

// Renders any report generically from its column definitions.
function render(report) {
  $('title').textContent = report.title;
  $('period').textContent = report.period.month
    ? `Month ${report.period.month}${report.period.in_progress ? ' (in progress 途中)' : ''}`
    : `${report.period.from} → ${report.period.to}`;

  const head = $('head');
  head.replaceChildren(...report.columns.map((c) => {
    const th = document.createElement('th');
    th.textContent = c.label;
    if (c.type !== 'text') th.className = 'num';
    return th;
  }));

  ui.renderTable($('rows'), report.rows, report.columns.map((c) => ({
    render: (row) => format(row[c.key], c.type),
    num: c.type !== 'text',
  })), 'No data for this period (データなし)');

  const foot = $('foot');
  foot.replaceChildren(...report.columns.map((c) => {
    const td = document.createElement('td');
    td.textContent = report.rows.length ? format(report.totals[c.key], c.type) : '';
    if (c.type !== 'text') td.className = 'num';
    return td;
  }));

  $('notes').replaceChildren(...report.notes.map((n) => {
    const p = document.createElement('p');
    p.className = 'report-notes';
    p.textContent = `※ ${n}`;
    return p;
  }));
}

async function load() {
  render(await api.get(queryString()));
}

form.addEventListener('change', (e) => {
  if (e.target.id === 'type') showFields();
  load().catch((err) => ui.toast(err.message, 'error'));
});

$('download').addEventListener('click', async () => {
  try {
    const name = await api.download(queryString({ format: 'csv' }));
    ui.toast(`Downloaded ${name} (ダウンロードしました)`);
  } catch (err) {
    ui.toast(err.message, 'error');
  }
});

if (user) {
  showFields();
  load().catch((err) => ui.toast(err.message, 'error'));
}
