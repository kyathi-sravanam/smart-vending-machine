const user = layout.init('products');
const isAdmin = user?.role === 'ADMIN';

const tbody = document.getElementById('rows');
const searchInput = document.getElementById('search');
const filterCategory = document.getElementById('filter-category');
const filterActive = document.getElementById('filter-active');
let editingId = null;

const dialog = ui.formDialog(document.getElementById('form-dialog'), async (values) => {
  if (editingId) {
    await api.patch(`/products/${editingId}`, values);
    ui.toast('Product updated (更新しました)');
  } else {
    await api.post('/products', values);
    ui.toast('Product added (登録しました)');
  }
  await Promise.all([loadCategories(), load()]);
});

// Category choices come from existing products (for the filter and the form's suggestions).
async function loadCategories() {
  const all = await api.get('/products');
  const categories = [...new Set(all.map((p) => p.category))].sort();
  const selected = filterCategory.value;
  ui.fillSelect(filterCategory, categories.map((c) => ({ value: c, label: c })), 'All categories (全カテゴリ)');
  filterCategory.value = selected;

  const datalist = document.getElementById('category-list');
  datalist.replaceChildren(...categories.map((c) => new Option(c)));
}

async function load() {
  const params = new URLSearchParams();
  if (filterActive.value) params.set('active', filterActive.value);
  if (filterCategory.value) params.set('category', filterCategory.value);
  if (searchInput.value.trim()) params.set('search', searchInput.value.trim());
  const products = await api.get(`/products?${params}`);

  const columns = [
    { render: (p) => p.sku },
    { render: (p) => p.name },
    { render: (p) => p.category },
    { render: (p) => (p.volume_ml ? `${p.volume_ml} ml` : '-') },
    { render: (p) => ui.yen(p.base_price) },
    { render: (p) => ui.yen(p.cost_price) },
    { render: (p) => (p.base_price ? `${Math.round(((p.base_price - p.cost_price) / p.base_price) * 100)}%` : '-') },
    { render: (p) => ui.badge(p.temp_type, p.temp_type === 'HOT' ? 'danger' : p.temp_type === 'COLD' ? 'neutral' : 'warning') },
    { render: (p) => p.slot_count },
    { render: (p) => ui.activeBadge(p.is_active) },
  ];
  if (isAdmin) columns.push({ render: rowActions });
  ui.renderTable(tbody, products, columns);
  for (const row of tbody.rows) [3, 4, 5, 6, 8].forEach((i) => row.cells[i]?.classList.add('num'));
}

function rowActions(product) {
  return ui.actions(
    ui.button('Edit 編集', () => {
      editingId = product.id;
      dialog.open('Edit Product (商品の編集)', product);
    }),
    ui.button(product.is_active ? 'Deactivate 終了' : 'Activate 再開', () => toggleActive(product), 'btn btn-small btn-secondary')
  );
}

async function toggleActive(product) {
  if (product.is_active && !confirm(`Discontinue "${product.name}"?`)) return;
  try {
    await api.patch(`/products/${product.id}`, { is_active: !product.is_active });
    ui.toast(product.is_active ? 'Product deactivated' : 'Product activated');
    await load();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
}

// Wait until the user stops typing for 300ms before searching ("debounce").
let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(load, 300);
});
filterCategory.addEventListener('change', load);
filterActive.addEventListener('change', load);
document.getElementById('add-btn').addEventListener('click', () => {
  editingId = null;
  dialog.open('Add Product (商品の登録)');
});

if (user) {
  Promise.all([loadCategories(), load()]).catch((err) => ui.toast(err.message, 'error'));
}
