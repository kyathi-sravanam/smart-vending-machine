const user = layout.init('route', ['OPERATOR']);
const $ = (id) => document.getElementById(id);

const STATUS = {
  SCHEDULED: ['Scheduled 予定', 'neutral'],
  IN_PROGRESS: ['In progress 作業中', 'warning'],
  COMPLETED: ['Completed 完了', 'success'],
  CANCELLED: ['Cancelled 中止', 'neutral'],
};
let loadList = null;

// The chosen date is kept in the URL (?date=...) so "back" from a visit returns to the same day.
const params = new URLSearchParams(location.search);
$('date').value = params.get('date') || ui.todayJst();

function visitCard(v) {
  const card = document.createElement('a');
  card.className = `visit-card status-${v.status}`;
  card.href = `/pages/visit.html?id=${v.id}`;

  const top = document.createElement('div');
  top.className = 'row';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = `${v.machine_code} · ${v.location_name || ''}`;
  top.append(title, ui.badge(...STATUS[v.status]));

  const address = document.createElement('div');
  address.className = 'sub';
  address.textContent = `${v.prefecture || ''} ${v.location_address || ''}`;

  const tasks = document.createElement('div');
  tasks.className = 'sub';
  const finished = v.done_count + v.skipped_count;
  tasks.textContent = `Tasks 作業: ${finished}/${v.task_count} · Units 本数: ${v.restocked_units}/${v.planned_units}`;

  const bar = document.createElement('div');
  bar.className = 'progress';
  const fill = document.createElement('span');
  fill.style.width = `${v.task_count ? Math.round((finished / v.task_count) * 100) : 0}%`;
  bar.append(fill);

  card.append(top, address, tasks, bar);
  return card;
}

async function load() {
  const date = $('date').value;
  history.replaceState(null, '', `?date=${date}`);
  const [visits, list] = await Promise.all([
    api.get(`/visits?from=${date}&to=${date}`),
    api.get(`/visits/load-list?date=${date}`),
  ]);
  loadList = list;

  const open = visits.filter((v) => v.status !== 'CANCELLED');
  const remaining = open.filter((v) => v.status !== 'COMPLETED').length;
  $('summary').replaceChildren(
    ui.stat('Visits 訪問', open.length, `${remaining} remaining 残り`),
    ui.stat('Tasks 作業', open.reduce((s, v) => s + v.task_count, 0)),
    ui.stat('Units to fill 補充本数', open.reduce((s, v) => s + v.planned_units, 0).toLocaleString())
  );

  $('truck').textContent = `${list.vehicle.name} (${list.vehicle.plate_no})`;
  ui.renderTable($('load-rows'), list.items, [
    { render: (i) => i.product_name },
    { render: (i) => i.needed, num: true },
    { render: (i) => i.on_truck, num: true },
    { render: (i) => (i.to_load ? ui.badge(i.to_load, 'warning') : '✓'), num: true },
  ], 'Nothing to load (積込不要)');
  $('load-btn').disabled = !list.items.some((i) => i.to_load > 0);

  const container = $('visits');
  container.replaceChildren(...visits.map(visitCard));
  if (visits.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = 'No visits scheduled for this day. (訪問予定なし)';
    container.append(empty);
  }
}

// Move every shortfall from the truck's home warehouse onto the truck in one transfer.
$('load-btn').addEventListener('click', async () => {
  const items = loadList.items.filter((i) => i.to_load > 0).map((i) => ({ product_id: i.product_id, qty: i.to_load }));
  const units = items.reduce((s, i) => s + i.qty, 0);
  if (!confirm(`Load ${units} units (${items.length} products) onto ${loadList.vehicle.name}?\n(積込しますか？)`)) return;
  try {
    await api.post('/inventory/transfer', {
      from_type: 'WAREHOUSE', from_id: loadList.vehicle.home_warehouse_id,
      to_type: 'VEHICLE', to_id: loadList.vehicle.id,
      note: `Loading list ${loadList.date}`,
      items,
    });
    ui.toast(`Loaded ${units} units (積込完了)`);
    await load();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
});

$('date').addEventListener('change', () => load().catch((err) => ui.toast(err.message, 'error')));

if (user) load().catch((err) => ui.toast(err.message, 'error'));
