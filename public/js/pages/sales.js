const user = layout.init('sales');

const filters = document.getElementById('filters');
const tbody = document.getElementById('rows');
const sellMachine = document.getElementById('sell-machine');
const sellSlot = document.getElementById('sell-slot');
let page = 1;
let totalPages = 1;

const PAYMENT_LABELS = { IC_CARD: 'IC card 交通系IC', CASH: 'Cash 現金', QR: 'QR QR決済', CREDIT: 'Credit クレジット' };

// Default range: the last 7 days (Japan time).
filters.elements.from.value = ui.todayJst(-6);
filters.elements.to.value = ui.todayJst();

async function loadFilterOptions() {
  const [machines, products] = await Promise.all([api.get('/machines'), api.get('/products')]);
  ui.fillSelect(document.getElementById('filter-machine'),
    machines.map((m) => ({ value: m.id, label: m.machine_code })), 'All (すべて)');
  ui.fillSelect(document.getElementById('filter-product'),
    products.map((p) => ({ value: p.id, label: `${p.sku} ${p.name}` })), 'All (すべて)');
  ui.fillSelect(sellMachine,
    machines.filter((m) => m.status === 'ACTIVE').map((m) => ({ value: m.id, label: `${m.machine_code} — ${m.location_name}` })));
}

function stat(label, value, sub) {
  const box = document.createElement('div');
  box.className = 'stat';
  const l = document.createElement('div');
  l.className = 'stat-label';
  l.textContent = label;
  const v = document.createElement('div');
  v.className = 'stat-value';
  v.textContent = value;
  box.append(l, v);
  if (sub) {
    const s = document.createElement('div');
    s.className = 'stat-sub';
    s.textContent = sub;
    box.append(s);
  }
  return box;
}

function renderStats(summary) {
  const avg = summary.transactions ? Math.round(summary.revenue / summary.transactions) : 0;
  const topPayment = summary.by_payment[0];
  const share = topPayment && summary.revenue ? Math.round((topPayment.revenue / summary.revenue) * 100) : 0;
  document.getElementById('stats').replaceChildren(
    stat('Revenue 売上金額', ui.yen(summary.revenue)),
    stat('Transactions 取引数', summary.transactions.toLocaleString()),
    stat('Units sold 販売本数', summary.units.toLocaleString()),
    stat('Avg. sale 客単価', ui.yen(avg)),
    stat('Top payment 主な決済', topPayment ? PAYMENT_LABELS[topPayment.payment_method] : '-',
      topPayment ? `${share}% of revenue` : '')
  );
}

async function load() {
  // Only send filters that have a value.
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(filters)) if (value) params.set(key, value);
  params.set('page', page);

  const result = await api.get(`/sales?${params}`);
  totalPages = result.total_pages;
  renderStats(result.summary);

  ui.renderTable(tbody, result.data, [
    { render: (s) => s.sold_at },
    { render: (s) => s.machine_code },
    { render: (s) => s.location_name || '-' },
    { render: (s) => s.slot_code || '-' },
    { render: (s) => s.product_name },
    { render: (s) => s.quantity },
    { render: (s) => ui.yen(s.unit_price) },
    { render: (s) => ui.yen(s.total_amount) },
    { render: (s) => PAYMENT_LABELS[s.payment_method] },
  ]);
  for (const row of tbody.rows) [5, 6, 7].forEach((i) => row.cells[i]?.classList.add('num'));

  document.getElementById('page-info').textContent = `Page ${page} / ${totalPages}`;
  document.getElementById('prev').disabled = page <= 1;
  document.getElementById('next').disabled = page >= totalPages;
}

function reload() {
  load().catch((err) => ui.toast(err.message, 'error'));
}

// Any filter change starts again from page 1.
filters.addEventListener('change', () => {
  page = 1;
  reload();
});
document.getElementById('prev').addEventListener('click', () => { page--; reload(); });
document.getElementById('next').addEventListener('click', () => { page++; reload(); });

// ---------- Test sale ----------
async function loadSellSlots() {
  const slots = await api.get(`/machines/${sellMachine.value}/slots`);
  ui.fillSelect(sellSlot, slots
    .filter((s) => s.product_id)
    .map((s) => ({
      value: s.slot_code,
      label: `${s.slot_code}  ${s.product_name}  ${ui.yen(s.effective_price)}  (stock ${s.current_qty})`,
    })));
}
sellMachine.addEventListener('change', () => loadSellSlots().catch((err) => ui.toast(err.message, 'error')));

const sellDialog = ui.formDialog(document.getElementById('sell-dialog'), async (values) => {
  const sale = await api.post('/sales', values);
  ui.toast(`Sold ${sale.quantity} × ${sale.product_name} for ${ui.yen(sale.total_amount)} (販売しました)`);
  page = 1;
  // Refresh the history and the slot stock numbers; the selected slot stays chosen.
  const selected = sellSlot.value;
  await Promise.all([load(), loadSellSlots()]);
  sellSlot.value = selected;
}, { keepOpen: true }); // stay open so several test sales can be made in a row

document.getElementById('sell-btn').addEventListener('click', async () => {
  sellDialog.open('Test Sale (テスト販売)');
  await loadSellSlots();
});

if (user) {
  loadFilterOptions()
    .then(load)
    .catch((err) => ui.toast(err.message, 'error'));
}
