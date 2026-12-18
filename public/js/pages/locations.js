const user = layout.init('locations');
const isAdmin = user?.role === 'ADMIN';

const tbody = document.getElementById('rows');
const filterActive = document.getElementById('filter-active');
let editingId = null; // null = creating a new location

const dialog = ui.formDialog(document.getElementById('form-dialog'), async (values) => {
  if (editingId) {
    await api.patch(`/locations/${editingId}`, values);
    ui.toast('Location updated (更新しました)');
  } else {
    await api.post('/locations', values);
    ui.toast('Location added (登録しました)');
  }
  await load();
});

async function load() {
  const query = filterActive.value ? `?active=${filterActive.value}` : '';
  const locations = await api.get(`/locations${query}`);

  const columns = [
    { render: (l) => l.name },
    { render: (l) => l.location_type },
    { render: (l) => `${l.prefecture} ${l.address}` },
    { render: (l) => ui.yen(l.fee_fixed_monthly) },
    { render: (l) => `${l.fee_percent}%` },
    { render: (l) => l.machine_count },
    { render: (l) => ui.activeBadge(l.is_active) },
  ];
  if (isAdmin) columns.push({ render: rowActions });
  ui.renderTable(tbody, locations, columns);

  // Right-align number columns (4th-6th)
  for (const row of tbody.rows) [3, 4, 5].forEach((i) => row.cells[i]?.classList.add('num'));
}

function rowActions(location) {
  return ui.actions(
    ui.button('Edit 編集', () => {
      editingId = location.id;
      dialog.open('Edit Location (設置場所の編集)', location);
    }),
    ui.button(location.is_active ? 'Deactivate 停止' : 'Activate 再開', () => toggleActive(location), 'btn btn-small btn-secondary')
  );
}

async function toggleActive(location) {
  if (location.is_active && !confirm(`Deactivate "${location.name}"?`)) return;
  try {
    await api.patch(`/locations/${location.id}`, { is_active: !location.is_active });
    ui.toast(location.is_active ? 'Location deactivated' : 'Location activated');
    await load();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
}

document.getElementById('add-btn').addEventListener('click', () => {
  editingId = null;
  dialog.open('Add Location (設置場所の登録)');
});
filterActive.addEventListener('change', load);

if (user) load().catch((err) => ui.toast(err.message, 'error'));
