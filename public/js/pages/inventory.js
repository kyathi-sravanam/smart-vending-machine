const user = layout.init('inventory');
const isAdmin = user?.role === 'ADMIN';

let warehouses = [];
let vehicles = [];
let products = [];

// Admins can use every truck; operators only the one assigned to them.
const myVehicles = () => (isAdmin ? vehicles : vehicles.filter((v) => v.assigned_operator_id === user.id));
const $ = (id) => document.getElementById(id);

function run(promise) {
  promise.catch((err) => ui.toast(err.message, 'error'));
}

// ---------------------------------------------------------------------
// Tabs (the active tab is kept in the URL: inventory.html#vehicles)
// ---------------------------------------------------------------------
const loaders = {
  stockouts: loadStockouts,
  overview: loadOverview,
  warehouse: loadWarehouse,
  vehicles: loadVehicle,
  movements: loadMovements,
};
let currentTab = null;

function showTab(name) {
  if (!loaders[name]) name = 'stockouts';
  currentTab = name;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('[data-section]').forEach((s) => s.classList.toggle('hidden', s.dataset.section !== name));
  history.replaceState(null, '', `#${name}`);
  run(loaders[name]());
}
$('tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (tab) showTab(tab.dataset.tab);
});
// Back/forward buttons or a typed #tab change only the URL hash (no page reload).
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
const reloadCurrent = () => loaders[currentTab]();

// ---------------------------------------------------------------------
// Stockout alerts
// ---------------------------------------------------------------------
const STATUS = {
  SOLD_OUT: ['Sold out 売切', 'danger'],
  LOW: ['Low 在庫少', 'warning'],
  AT_RISK: ['At risk 欠品予測', 'neutral'],
};

async function loadStockouts() {
  const { summary, data } = await api.get(`/inventory/stockouts?within_days=${$('within-days').value}`);
  $('stockout-stats').replaceChildren(
    ui.stat('Sold out 売切', summary.sold_out, 'Empty slots now'),
    ui.stat('Low stock 在庫少', summary.low, 'At or below restock level'),
    ui.stat('At risk 欠品予測', summary.at_risk, `Will run out within ${$('within-days').value} day(s)`)
  );
  const canRestock = myVehicles().length > 0;
  ui.renderTable($('stockout-rows'), data, [
    { render: (r) => ui.badge(...STATUS[r.stock_status]) },
    { render: (r) => r.machine_code },
    { render: (r) => r.location_name || '-' },
    { render: (r) => r.slot_code },
    { render: (r) => r.product_name },
    { render: (r) => `${r.current_qty} / ${r.capacity}`, num: true },
    { render: (r) => r.daily_sales, num: true },
    { render: (r) => (r.days_left === null ? '-' : `${r.days_left} d`), num: true },
    { render: (r) => r.refill_qty, num: true },
    { render: (r) => (canRestock ? ui.button('Restock 補充', () => openRestock(r)) : '') },
  ], 'No stockout risks (欠品リスクなし) 🎉');
}
$('within-days').addEventListener('change', () => run(loadStockouts()));

// ---------- Restock dialog ----------
let restockTarget = null;
const restockDialog = ui.formDialog($('restock-dialog'), async (values) => {
  await api.post('/inventory/restock', {
    vehicle_id: values.vehicle_id,
    machine_id: restockTarget.machine_id,
    note: values.note,
    items: [{ slot_code: restockTarget.slot_code, qty: values.qty }],
  });
  ui.toast(`${restockTarget.machine_code} ${restockTarget.slot_code} restocked (補充しました)`);
  await reloadCurrent();
});

function openRestock(row) {
  restockTarget = row;
  ui.fillSelect($('restock-vehicle'), myVehicles().map((v) => ({ value: v.id, label: `${v.name} (${v.plate_no})` })));
  $('restock-info').textContent =
    `${row.machine_code} ${row.slot_code} · ${row.product_name} · stock ${row.current_qty}/${row.capacity}`;
  restockDialog.open('Restock Slot (スロット補充)', { qty: row.refill_qty });
  run(showTruckStock());
}

// Show how many of this product the chosen truck carries.
async function showTruckStock() {
  const vehicle = await api.get(`/inventory/vehicles/${$('restock-vehicle').value}/stock`);
  const item = vehicle.stock.find((s) => s.product_id === restockTarget.product_id);
  const onTruck = item ? item.qty : 0;
  $('restock-truck-stock').textContent = `On this truck 車載在庫: ${onTruck} × ${restockTarget.product_name}`;
}
$('restock-vehicle').addEventListener('change', () => run(showTruckStock()));

// ---------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------
async function loadOverview() {
  const rows = await api.get('/inventory/overview');
  ui.renderTable($('overview-rows'), rows, [
    { render: (r) => r.sku },
    { render: (r) => r.product_name },
    { render: (r) => r.warehouse_qty.toLocaleString(), num: true },
    { render: (r) => r.vehicle_qty.toLocaleString(), num: true },
    { render: (r) => `${r.machine_qty} / ${r.machine_capacity}`, num: true },
    { render: (r) => r.total_qty.toLocaleString(), num: true },
    { render: (r) => r.sold_7d.toLocaleString(), num: true },
    {
      render: (r) => {
        if (r.days_of_cover === null) return '-';
        const kind = r.days_of_cover < 7 ? 'danger' : r.days_of_cover < 14 ? 'warning' : 'success';
        return ui.badge(`${r.days_of_cover} d`, kind);
      },
      num: true,
    },
  ]);
}

// ---------------------------------------------------------------------
// Warehouse and vehicle stock
// ---------------------------------------------------------------------
function stockColumns(locationType, locationId) {
  const columns = [
    { render: (r) => r.sku },
    { render: (r) => r.product_name },
    { render: (r) => r.category },
    { render: (r) => r.qty.toLocaleString(), num: true },
  ];
  if (isAdmin) {
    columns.push({
      render: (r) => ui.button('Adjust 調整', () => openAdjust(locationType, locationId, r), 'btn btn-small btn-secondary'),
    });
  }
  return columns;
}

async function loadWarehouse() {
  const id = $('warehouse-select').value;
  const warehouse = await api.get(`/inventory/warehouses/${id}/stock`);
  ui.renderTable($('warehouse-rows'), warehouse.stock, stockColumns('WAREHOUSE', id));
}
$('warehouse-select').addEventListener('change', () => run(loadWarehouse()));

async function loadVehicle() {
  const id = $('vehicle-select').value;
  const vehicle = await api.get(`/inventory/vehicles/${id}/stock`);
  $('vehicle-info').textContent = `${vehicle.plate_no} · Driver 担当: ${vehicle.operator_name || '-'} · ${vehicle.total_units} units`;
  const mine = myVehicles().some((v) => String(v.id) === id);
  $('load-btn').disabled = !mine;
  $('return-btn').disabled = !mine;
  // Show only products actually on the truck (an empty truck shows the empty message).
  ui.renderTable($('vehicle-rows'), vehicle.stock.filter((s) => s.qty > 0), stockColumns('VEHICLE', id),
    'Truck is empty (積載なし)');
}
$('vehicle-select').addEventListener('change', () => run(loadVehicle()));

// ---------- Purchase (receive from supplier) ----------
const purchaseDialog = ui.formDialog($('purchase-dialog'), async (values) => {
  await api.post('/inventory/purchase', values);
  ui.toast('Stock received (入荷しました)');
  await reloadCurrent();
});
$('purchase-btn').addEventListener('click', () => {
  purchaseDialog.open('Receive Stock (入荷登録)', { warehouse_id: $('warehouse-select').value });
});

// ---------- Transfer (load / return) ----------
const transferDialog = ui.formDialog($('transfer-dialog'), async (values) => {
  const warehouse = { type: 'WAREHOUSE', id: values.warehouse_id };
  const vehicle = { type: 'VEHICLE', id: values.vehicle_id };
  const [from, to] = values.direction === 'LOAD' ? [warehouse, vehicle] : [vehicle, warehouse];
  const result = await api.post('/inventory/transfer', {
    from_type: from.type, from_id: from.id, to_type: to.type, to_id: to.id,
    note: values.note,
    items: [{ product_id: values.product_id, qty: values.qty }],
  });
  ui.toast(`Moved ${result.moved_units} units (移動しました)`);
  await reloadCurrent();
}, { keepOpen: true }); // loading a truck usually means several products in a row

function openTransfer(direction) {
  ui.fillSelect($('transfer-vehicle'), myVehicles().map((v) => ({ value: v.id, label: v.name })));
  const vehicleId = currentTab === 'vehicles' ? $('vehicle-select').value : myVehicles()[0]?.id;
  transferDialog.open(direction === 'LOAD' ? 'Load Truck (積込)' : 'Return to Warehouse (返却)', {
    direction,
    warehouse_id: $('warehouse-select').value,
    vehicle_id: vehicleId,
  });
}
$('load-btn').addEventListener('click', () => openTransfer('LOAD'));
$('load-btn-wh').addEventListener('click', () => openTransfer('LOAD'));
$('return-btn').addEventListener('click', () => openTransfer('RETURN'));

// ---------- Adjust (stock count) ----------
const adjustDialog = ui.formDialog($('adjust-dialog'), async (values) => {
  await api.post('/inventory/adjust', values);
  ui.toast('Stock adjusted (調整しました)');
  await reloadCurrent();
});

function openAdjust(locationType, locationId, row) {
  $('adjust-info').textContent = `${row.sku} ${row.product_name} · system quantity 帳簿在庫: ${row.qty}`;
  adjustDialog.open('Stock Count Adjustment (棚卸調整)', {
    location_type: locationType,
    location_id: locationId,
    product_id: row.product_id,
    counted_qty: row.qty,
  });
}

// ---------------------------------------------------------------------
// Movements (ledger)
// ---------------------------------------------------------------------
const REASON_LABELS = {
  PURCHASE: ['Purchase 入荷', 'success'],
  TRANSFER: ['Transfer 移動', 'neutral'],
  RESTOCK: ['Restock 補充', 'success'],
  ADJUSTMENT: ['Adjust 調整', 'warning'],
  DISPOSAL: ['Disposal 廃棄', 'danger'],
};
let movementPage = 1;

async function loadMovements() {
  const params = new URLSearchParams({ page: movementPage });
  for (const [key, value] of new FormData($('movement-filters'))) if (value) params.set(key, value);
  const result = await api.get(`/inventory/movements?${params}`);
  ui.renderTable($('movement-rows'), result.data, [
    { render: (m) => m.created_at },
    { render: (m) => ui.badge(...REASON_LABELS[m.reason]) },
    { render: (m) => m.product_name },
    { render: (m) => m.qty, num: true },
    { render: (m) => m.from_name || '-' },
    { render: (m) => m.to_name || '-' },
    { render: (m) => m.user_name || 'System' },
    { render: (m) => m.note || '' },
  ]);
  $('mv-page').textContent = `Page ${result.page} / ${result.total_pages} (${result.total} records)`;
  $('mv-prev').disabled = result.page <= 1;
  $('mv-next').disabled = result.page >= result.total_pages;
}
$('movement-filters').addEventListener('change', () => {
  movementPage = 1;
  run(loadMovements());
});
$('mv-prev').addEventListener('click', () => { movementPage--; run(loadMovements()); });
$('mv-next').addEventListener('click', () => { movementPage++; run(loadMovements()); });

// ---------------------------------------------------------------------
// Start-up: load the lists every tab needs, then open the tab from the URL.
// ---------------------------------------------------------------------
async function init() {
  [warehouses, vehicles, products] = await Promise.all([
    api.get('/inventory/warehouses'),
    api.get('/inventory/vehicles'),
    api.get('/products?active=1'),
  ]);
  const warehouseItems = warehouses.map((w) => ({ value: w.id, label: w.name }));
  ui.fillSelect($('warehouse-select'), warehouseItems);
  document.querySelectorAll('.warehouse-options').forEach((s) => ui.fillSelect(s, warehouseItems));
  document.querySelectorAll('.product-options').forEach((s) =>
    ui.fillSelect(s, products.map((p) => ({ value: p.id, label: `${p.sku} ${p.name}` }))));
  ui.fillSelect($('movement-product'), products.map((p) => ({ value: p.id, label: `${p.sku} ${p.name}` })),
    'All products (全商品)');

  // Operators see their own truck first.
  const sorted = [...myVehicles(), ...vehicles.filter((v) => !myVehicles().includes(v))];
  ui.fillSelect($('vehicle-select'), sorted.map((v) => ({ value: v.id, label: `${v.name} — ${v.operator_name || 'unassigned'}` })));

  showTab(location.hash.slice(1));
}

if (user) run(init());
