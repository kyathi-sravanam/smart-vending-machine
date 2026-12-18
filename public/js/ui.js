// Small reusable UI helpers. User data is always inserted with textContent
// (never innerHTML) so malicious text cannot run as code (XSS protection).
const ui = {
  yenFormat: new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }),

  yen(amount) {
    return amount == null ? '-' : ui.yenFormat.format(amount);
  },

  // Today's date in Japan as 'YYYY-MM-DD' (the browser may be in another timezone).
  // offsetDays = -6 gives the date 6 days ago.
  todayJst(offsetDays = 0) {
    const jst = new Date(Date.now() + 9 * 3600000 + offsetDays * 86400000);
    return jst.toISOString().slice(0, 10);
  },

  // columns: [{ render: (row) => text or DOM node, num: true to right-align }]
  renderTable(tbody, rows, columns, emptyText = 'No records found (データなし)') {
    tbody.replaceChildren();
    if (rows.length === 0) {
      const cell = tbody.insertRow().insertCell();
      cell.colSpan = columns.length;
      cell.className = 'empty';
      cell.textContent = emptyText;
      return;
    }
    for (const row of rows) {
      const tr = tbody.insertRow();
      for (const column of columns) {
        const cell = tr.insertCell();
        if (column.num) cell.className = 'num';
        const content = column.render(row);
        if (content instanceof Node) cell.append(content);
        else cell.textContent = content ?? '';
      }
    }
  },

  // A summary card: label, big value, optional small note underneath.
  stat(label, value, sub) {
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
      if (sub instanceof Node) s.append(sub);
      else s.textContent = sub;
      box.append(s);
    }
    return box;
  },

  button(text, onClick, className = 'btn btn-small') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = text;
    btn.addEventListener('click', onClick);
    return btn;
  },

  actions(...buttons) {
    const wrap = document.createElement('div');
    wrap.className = 'actions';
    wrap.append(...buttons);
    return wrap;
  },

  // "▲ 8.6%" / "▼ 2.7%" with arrow + sign, so the meaning never depends on color alone.
  delta(pct, suffix = '') {
    const span = document.createElement('span');
    if (pct === null || pct === undefined) {
      span.className = 'delta delta-flat';
      span.textContent = '— no comparison';
      return span;
    }
    const up = pct > 0;
    span.className = `delta ${pct === 0 ? 'delta-flat' : up ? 'delta-up' : 'delta-down'}`;
    span.textContent = `${pct === 0 ? '■' : up ? '▲' : '▼'} ${up ? '+' : ''}${pct}%${suffix}`;
    return span;
  },

  badge(text, kind = 'neutral') {
    const span = document.createElement('span');
    span.className = `badge badge-${kind}`;
    span.textContent = text;
    return span;
  },

  activeBadge(isActive) {
    return isActive ? ui.badge('Active 稼働', 'success') : ui.badge('Inactive 停止', 'neutral');
  },

  // Fill <select> options from a list: items [{ value, label }]
  fillSelect(select, items, placeholder) {
    select.replaceChildren();
    if (placeholder !== undefined) select.add(new Option(placeholder, ''));
    for (const item of items) select.add(new Option(item.label, item.value));
  },

  toast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    document.body.append(el);
    setTimeout(() => el.remove(), 3500);
  },

  // Wires a <dialog> containing a <form>. onSubmit(values) runs on save;
  // if it throws, the error is shown inside the dialog and it stays open.
  // keepOpen: true leaves the dialog open after a successful save (for repeated entries).
  formDialog(dialog, onSubmit, { keepOpen = false } = {}) {
    const form = dialog.querySelector('form');
    const errorBox = dialog.querySelector('.form-error');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.classList.add('hidden');
      try {
        // FormData skips disabled fields, so locked inputs are never sent.
        await onSubmit(Object.fromEntries(new FormData(form)));
        if (!keepOpen) dialog.close();
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.classList.remove('hidden');
      }
    });
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());

    return {
      form,
      // data = values to pre-fill (edit); omit for a blank form (create).
      open(title, data = {}) {
        dialog.querySelector('.dialog-title').textContent = title;
        form.reset();
        for (const el of form.elements) {
          if (el.name && el.name in data) el.value = data[el.name] ?? '';
        }
        errorBox.classList.add('hidden');
        dialog.showModal();
      },
    };
  },
};
