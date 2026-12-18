const user = layout.init('pricing', ['ADMIN']);
const $ = (id) => document.getElementById(id);

const CHANGE_STATUS = {
  PENDING: ['Pending 予約中', 'warning'],
  APPLIED: ['Applied 適用済', 'success'],
  CANCELLED: ['Cancelled 取消', 'neutral'],
};
const hhmm = (time) => time.slice(0, 5);

async function loadChanges() {
  const status = $('status-filter').value;
  const changes = await api.get(`/price-changes${status ? `?status=${status}` : ''}`);
  ui.renderTable($('change-rows'), changes, [
    { render: (c) => c.effective_at.slice(0, 16) },
    { render: (c) => `${c.sku} ${c.product_name}` },
    { render: (c) => c.machine_code || 'All machines 全台' },
    // Before applying, "old" is today's base price (all machines) - after, the recorded old price.
    { render: (c) => ui.yen(c.old_price ?? (c.machine_id ? null : c.current_base_price)), num: true },
    { render: (c) => ui.yen(c.new_price), num: true },
    { render: (c) => ui.badge(...CHANGE_STATUS[c.status]) },
    { render: (c) => c.note || '' },
    { render: (c) => (c.status === 'PENDING' ? ui.button('Cancel 取消', () => cancelChange(c), 'btn btn-small btn-secondary') : '') },
  ], 'No price changes (価格改定なし)');
}

async function loadSchedules() {
  const today = ui.todayJst();
  const schedules = await api.get('/price-schedules');
  ui.renderTable($('schedule-rows'), schedules, [
    {
      render: (s) => {
        const a = document.createElement('a');
        a.href = `/pages/machine-detail.html?id=${s.machine_id}`;
        a.textContent = s.machine_code;
        return a;
      },
    },
    { render: (s) => s.name },
    { render: (s) => `${hhmm(s.start_time)} – ${hhmm(s.end_time)}${s.end_time < s.start_time ? ' (overnight)' : ''}` },
    { render: (s) => `${s.effective_from} → ${s.effective_to || 'no end'}` },
    { render: (s) => s.items.map((i) => `${i.product_name} ${ui.yen(i.price)}`).join(', ') },
    {
      render: (s) => {
        if (!s.is_active) return ui.badge('Off 停止', 'neutral');
        if (s.effective_to && s.effective_to < today) return ui.badge('Expired 終了', 'neutral');
        if (s.effective_from > today) return ui.badge('Upcoming 予定', 'warning');
        return ui.badge('Active 有効', 'success');
      },
    },
  ], 'No schedules (時間帯価格なし)');
}

async function cancelChange(change) {
  if (!confirm(`Cancel the change of ${change.product_name} to ${ui.yen(change.new_price)}?`)) return;
  try {
    await api.post(`/price-changes/${change.id}/cancel`);
    ui.toast('Price change cancelled (取消しました)');
    await loadChanges();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
}

const changeDialog = ui.formDialog($('change-dialog'), async (values) => {
  await api.post('/price-changes', values);
  ui.toast('Price change scheduled (予約しました)');
  await loadChanges();
});

$('add-btn').addEventListener('click', () => {
  // Default: next 1st of the month at 00:00 (price revisions usually start on a month boundary).
  const [y, m] = ui.todayJst().split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  changeDialog.open('Schedule a Price Change (価格改定の予約)', { effective_at: `${next}T00:00` });
});

$('apply-btn').addEventListener('click', async () => {
  try {
    const { applied } = await api.post('/price-changes/apply-due');
    ui.toast(applied ? `Applied ${applied} change(s)` : 'Nothing is due yet (適用対象なし)');
    await loadChanges();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
});
$('status-filter').addEventListener('change', () => loadChanges().catch((err) => ui.toast(err.message, 'error')));

async function init() {
  const [products, machines] = await Promise.all([api.get('/products?active=1'), api.get('/machines')]);
  ui.fillSelect($('product-select'), products.map((p) => ({ value: p.id, label: `${p.sku} ${p.name} (now ${ui.yen(p.base_price)})` })));
  ui.fillSelect($('machine-select'), machines.map((m) => ({ value: m.id, label: m.machine_code })), 'All machines (全台・基本価格)');
  await Promise.all([loadChanges(), loadSchedules()]);
}

if (user) init().catch((err) => ui.toast(err.message, 'error'));
