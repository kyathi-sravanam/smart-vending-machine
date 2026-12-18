const user = layout.init('machines');
const isAdmin = user?.role === 'ADMIN';

const tbody = document.getElementById('rows');
const filterStatus = document.getElementById('filter-status');
const filterLocation = document.getElementById('filter-location');
let editingId = null;

const STATUS_BADGES = {
  ACTIVE: ['Active 稼働中', 'success'],
  MAINTENANCE: ['Maintenance 点検中', 'warning'],
  INACTIVE: ['Inactive 停止', 'neutral'],
};

const dialog = ui.formDialog(document.getElementById('form-dialog'), async (values) => {
  if (editingId) {
    await api.patch(`/machines/${editingId}`, values);
    ui.toast('Machine updated (更新しました)');
  } else {
    const machine = await api.post('/machines', values);
    ui.toast(`Machine added with ${machine.slot_count} slots (登録しました)`);
  }
  await load();
});
const rowsInput = dialog.form.elements.slot_rows;
const colsInput = dialog.form.elements.slot_cols;

async function loadLocations() {
  const locations = await api.get('/locations?active=1');
  const items = locations.map((l) => ({ value: l.id, label: l.name }));
  ui.fillSelect(filterLocation, items, 'All locations (全設置場所)');
  ui.fillSelect(document.getElementById('form-location'), items, '— Not installed (未設置) —');
}

async function load() {
  const params = new URLSearchParams();
  if (filterStatus.value) params.set('status', filterStatus.value);
  if (filterLocation.value) params.set('location_id', filterLocation.value);
  const machines = await api.get(`/machines?${params}`);

  const columns = [
    { render: (m) => detailLink(m) },
    { render: (m) => m.model },
    { render: (m) => m.location_name || '— Not installed (未設置)' },
    { render: (m) => `${m.slot_rows} × ${m.slot_cols}` },
    { render: (m) => (m.total_capacity ? `${Math.round((m.total_qty / m.total_capacity) * 100)}%` : '-') },
    { render: (m) => (m.low_stock_slots ? ui.badge(m.low_stock_slots, 'warning') : '0') },
    { render: (m) => (m.empty_slots ? ui.badge(m.empty_slots, 'danger') : '0') },
    { render: (m) => ui.badge(...STATUS_BADGES[m.status]) },
    { render: (m) => m.installed_at || '-' },
  ];
  if (isAdmin) columns.push({ render: rowActions });
  ui.renderTable(tbody, machines, columns);
  for (const row of tbody.rows) [4, 5, 6].forEach((i) => row.cells[i]?.classList.add('num'));
}

function detailLink(machine) {
  const link = document.createElement('a');
  link.href = `/pages/machine-detail.html?id=${machine.id}`;
  link.textContent = machine.machine_code;
  return link;
}

// The slot layout can only be chosen when creating a machine.
function setLayoutEditable(editable) {
  rowsInput.disabled = !editable;
  colsInput.disabled = !editable;
  document.getElementById('layout-note').textContent = editable
    ? 'Empty slots are created automatically. (スロットは自動作成されます)'
    : 'Change the layout on the Slots screen. (配置は「Slots」画面で変更)';
}

function rowActions(machine) {
  return ui.actions(
    ui.button('Slots 配置', () => {
      window.location.href = `/pages/machine-detail.html?id=${machine.id}`;
    }, 'btn btn-small btn-secondary'),
    ui.button('Edit 編集', () => {
      editingId = machine.id;
      setLayoutEditable(false);
      dialog.open('Edit Machine (自販機の編集)', machine);
    })
  );
}

document.getElementById('add-btn').addEventListener('click', () => {
  editingId = null;
  setLayoutEditable(true);
  dialog.open('Add Machine (自販機の登録)');
});
filterStatus.addEventListener('change', load);
filterLocation.addEventListener('change', load);

if (user) {
  loadLocations()
    .then(load)
    .catch((err) => ui.toast(err.message, 'error'));
}
