const user = layout.init('machines');
const isAdmin = user?.role === 'ADMIN';

// Page URL looks like machine-detail.html?id=3
const machineId = new URLSearchParams(window.location.search).get('id');
const grid = document.getElementById('grid');
const productSelect = document.getElementById('product-select');
const priceInput = document.getElementById('price-input');

let machine = null;
let products = [];
let editingSlot = null;

const STATUS_TEXT = {
  OK: 'OK',
  LOW: 'Low 在庫少',
  SOLD_OUT: 'Sold out 売切',
  UNASSIGNED: 'Unassigned 未割当',
};

// ---------- Slot edit dialog ----------
const slotDialog = ui.formDialog(document.getElementById('slot-dialog'), async (values) => {
  const newProductId = values.product_id ? Number(values.product_id) : null;
  const productChanging = newProductId !== editingSlot.product_id;

  // Changing the product while units are inside: ask before removing them.
  if (productChanging && editingSlot.current_qty > 0) {
    const ok = confirm(
      `${editingSlot.slot_code} still holds ${editingSlot.current_qty} × ${editingSlot.product_name}.\n` +
        'Remove this stock and change the product?\n(在庫を取り出して商品を変更しますか？)'
    );
    if (!ok) throw new Error('Cancelled: stock was not removed (キャンセルしました)');
    values.remove_stock = true;
  }

  await api.patch(`/machines/${machineId}/slots/${editingSlot.id}`, values);
  ui.toast(`Slot ${editingSlot.slot_code} updated (更新しました)`);
  await load();
});

function openSlotDialog(slot) {
  editingSlot = slot;
  // Include the slot's current product even if it was discontinued, so it still shows.
  const options = products.filter((p) => p.is_active || p.id === slot.product_id);
  ui.fillSelect(
    productSelect,
    options.map((p) => ({ value: p.id, label: `${p.sku}  ${p.name}  (${p.temp_type}, ${ui.yen(p.base_price)})` })),
    '— Empty slot (未割当) —'
  );
  document.getElementById('slot-stock').textContent =
    `Current stock 現在庫: ${slot.current_qty} / ${slot.capacity}`;
  slotDialog.open(`Slot ${slot.slot_code} (スロット編集)`, slot);
  updatePricePlaceholder();
}

// Show the product's normal price as a hint inside the empty price box.
function updatePricePlaceholder() {
  const product = products.find((p) => p.id === Number(productSelect.value));
  priceInput.placeholder = product ? `Default ${ui.yen(product.base_price)}` : '';
}
productSelect.addEventListener('change', updatePricePlaceholder);

// ---------- Layout dialog ----------
const layoutDialog = ui.formDialog(document.getElementById('layout-dialog'), async (values) => {
  await api.put(`/machines/${machineId}/layout`, values);
  ui.toast('Layout updated (配置を変更しました)');
  await load();
});
document.getElementById('layout-btn').addEventListener('click', () => {
  layoutDialog.open('Change Layout (配置変更)', machine);
});

// ---------- Rendering ----------
function renderInfo() {
  document.getElementById('title').firstChild.textContent = `${machine.machine_code} `;
  const fill = machine.total_capacity ? Math.round((machine.total_qty / machine.total_capacity) * 100) : 0;
  const items = [
    ['Model 機種', machine.model],
    ['Location 設置場所', machine.location_name || 'Not installed 未設置'],
    ['Status 状態', machine.status],
    ['Layout 配置', `${machine.slot_rows} × ${machine.slot_cols}`],
    ['Fill rate 充填率', `${fill}%`],
    ['Low stock 在庫少', machine.low_stock_slots],
    ['Sold out 売切', machine.empty_slots],
  ];
  const info = document.getElementById('info');
  info.replaceChildren(
    ...items.map(([label, value]) => {
      const div = document.createElement('div');
      const l = document.createElement('span');
      l.className = 'label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'value';
      v.textContent = value;
      div.append(l, v);
      return div;
    })
  );
}

// Builds one slot card. Text is set with textContent (safe from XSS).
function slotCard(slot) {
  const card = document.createElement(isAdmin ? 'button' : 'div');
  card.className = `slot slot-${slot.stock_status.toLowerCase()}`;
  card.title = STATUS_TEXT[slot.stock_status];
  if (isAdmin) {
    card.type = 'button';
    card.classList.add('clickable');
    card.addEventListener('click', () => openSlotDialog(slot));
  }

  const head = document.createElement('div');
  head.className = 'slot-head';
  const code = document.createElement('span');
  code.className = 'slot-code';
  code.textContent = slot.slot_code;
  const temp = document.createElement('span');
  temp.className = `temp temp-${slot.temp_mode}`;
  temp.textContent = slot.temp_mode;
  head.append(code, temp);

  const name = document.createElement('div');
  name.className = 'slot-name';
  name.textContent = slot.product_name || 'Empty 未割当';
  card.append(head, name);

  if (slot.product_id) {
    // current_price = what a customer pays at the chosen moment (schedule > custom > base).
    const price = document.createElement('div');
    price.className = 'slot-price';
    price.textContent = ui.yen(slot.current_price);
    if (slot.price_source === 'SCHEDULE' || slot.price_source === 'SLOT') {
      const tag = document.createElement('span');
      tag.className = slot.price_source === 'SCHEDULE' ? 'scheduled' : 'override';
      tag.textContent = slot.price_source === 'SCHEDULE' ? `⏱ ${slot.schedule_name}` : 'custom';
      price.append(tag);
    }

    const bar = document.createElement('div');
    bar.className = 'qty-bar';
    const fill = document.createElement('span');
    fill.style.width = `${Math.round((slot.current_qty / slot.capacity) * 100)}%`;
    bar.append(fill);

    const qty = document.createElement('div');
    qty.className = 'slot-qty';
    qty.textContent = `${slot.current_qty} / ${slot.capacity}  (min ${slot.par_level})`;
    card.append(price, bar, qty);
  }
  return card;
}

let slotsCache = [];

async function load() {
  const at = previewAt.value ? `?at=${previewAt.value}` : '';
  const [machineData, slots, schedules] = await Promise.all([
    api.get(`/machines/${machineId}`),
    api.get(`/machines/${machineId}/slots${at}`),
    api.get(`/machines/${machineId}/price-schedules`),
  ]);
  machine = machineData;
  slotsCache = slots;
  renderInfo();
  grid.style.setProperty('--cols', machine.slot_cols);
  grid.replaceChildren(...slots.map(slotCard));
  renderSchedules(schedules);
}

// ---------- Price preview ----------
// Empty = "now". Picking a time shows the prices customers would pay at that moment.
const previewAt = document.getElementById('preview-at');
previewAt.addEventListener('change', () => load().catch((err) => ui.toast(err.message, 'error')));
document.getElementById('preview-now').addEventListener('click', () => {
  previewAt.value = '';
  load().catch((err) => ui.toast(err.message, 'error'));
});

// ---------- Price schedules ----------
const hhmm = (time) => time.slice(0, 5);
let editingSchedule = null;

function renderSchedules(schedules) {
  const today = ui.todayJst();
  const columns = [
    { render: (s) => s.name },
    { render: (s) => `${hhmm(s.start_time)} – ${hhmm(s.end_time)}${s.end_time < s.start_time ? ' (overnight 翌)' : ''}` },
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
  ];
  if (isAdmin) {
    columns.push({
      render: (s) => ui.actions(
        ui.button('Edit 編集', () => openScheduleDialog(s)),
        ui.button(s.is_active ? 'Turn off 停止' : 'Turn on 有効化', () => toggleSchedule(s), 'btn btn-small btn-secondary')
      ),
    });
  }
  ui.renderTable(document.getElementById('schedule-rows'), schedules, columns, 'No price schedules (時間帯価格なし)');
}

async function toggleSchedule(schedule) {
  try {
    await api.patch(`/machines/${machineId}/price-schedules/${schedule.id}`, { is_active: !schedule.is_active });
    ui.toast(schedule.is_active ? 'Schedule turned off' : 'Schedule turned on');
    await load();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
}

// One price box per product currently in this machine.
function renderScheduleItems(schedule) {
  const products = new Map();
  for (const s of slotsCache) {
    if (s.product_id && !products.has(s.product_id)) {
      products.set(s.product_id, { id: s.product_id, name: s.product_name, normal: s.price ?? s.base_price });
    }
  }
  const prices = new Map((schedule?.items || []).map((i) => [i.product_id, i.price]));
  const tbody = document.getElementById('schedule-items');
  ui.renderTable(tbody, [...products.values()], [
    { render: (p) => p.name },
    { render: (p) => ui.yen(p.normal), num: true },
    {
      render: (p) => {
        const input = document.createElement('input');
        input.type = 'number';
        input.min = 0;
        input.className = 'schedule-input';
        input.name = `item_${p.id}`;
        input.value = prices.get(p.id) ?? '';
        input.placeholder = '—';
        return input;
      },
      num: true,
    },
  ], 'Assign products to slots first (商品未割当)');
}

const scheduleDialog = ui.formDialog(document.getElementById('schedule-dialog'), async (values) => {
  // Turn the item_<productId> boxes that have a value into [{ product_id, price }].
  const items = Object.entries(values)
    .filter(([key, value]) => key.startsWith('item_') && value !== '')
    .map(([key, value]) => ({ product_id: Number(key.slice(5)), price: Number(value) }));
  const body = {
    name: values.name,
    start_time: values.start_time,
    end_time: values.end_time,
    effective_from: values.effective_from,
    effective_to: values.effective_to,
    items,
  };
  if (editingSchedule) {
    await api.patch(`/machines/${machineId}/price-schedules/${editingSchedule.id}`, body);
    ui.toast('Schedule updated (更新しました)');
  } else {
    await api.post(`/machines/${machineId}/price-schedules`, body);
    ui.toast('Schedule added (登録しました)');
  }
  await load();
});

function openScheduleDialog(schedule) {
  editingSchedule = schedule || null;
  scheduleDialog.open(
    schedule ? 'Edit Price Schedule (時間帯価格の編集)' : 'Add Price Schedule (時間帯価格の追加)',
    schedule
      ? { ...schedule, start_time: hhmm(schedule.start_time), end_time: hhmm(schedule.end_time) }
      : { effective_from: ui.todayJst() }
  );
  renderScheduleItems(schedule); // after open(), because open() resets the form
}
document.getElementById('add-schedule-btn').addEventListener('click', () => openScheduleDialog(null));

if (user) {
  if (!machineId) {
    window.location.href = '/pages/machines.html';
  } else {
    // Products are only needed for the edit dialog (admins).
    const productsLoad = isAdmin ? api.get('/products').then((list) => (products = list)) : null;
    Promise.all([load(), productsLoad]).catch((err) => ui.toast(err.message, 'error'));
  }
}
