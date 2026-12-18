const currentUser = auth.getUser();
const user = layout.init(currentUser?.role === 'OPERATOR' ? 'route' : 'visits');
const $ = (id) => document.getElementById(id);
const visitId = new URLSearchParams(location.search).get('id');

const STATUS = {
  SCHEDULED: ['Scheduled 予定', 'neutral'],
  IN_PROGRESS: ['In progress 作業中', 'warning'],
  COMPLETED: ['Completed 完了', 'success'],
  CANCELLED: ['Cancelled 中止', 'neutral'],
};
const TASK_STATUS = { PENDING: ['Pending 未', 'neutral'], DONE: ['Done 完了', 'success'], SKIPPED: ['Skipped スキップ', 'neutral'] };

let visit = null;

// Run an API action, then re-render with the updated visit (every action returns it).
async function act(promise, message) {
  try {
    visit = await promise;
    if (message) ui.toast(message);
    render();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function taskCard(task) {
  const card = el('div', `task ${task.status}`);

  const head = el('div', 'task-head');
  const name = el('div');
  name.append(el('span', 'task-slot', task.slot_code), el('span', 'task-name', task.product_name));
  head.append(name, ui.badge(...TASK_STATUS[task.status]));

  const room = task.capacity - task.current_qty;
  const meta = el('div', 'task-meta',
    task.status === 'DONE'
      ? `Restocked 補充済: ${task.actual_qty} · now ${task.current_qty}/${task.capacity}`
      : `Now 現在: ${task.current_qty}/${task.capacity} · room 空き: ${room} · planned 計画: ${task.planned_qty}`);
  card.append(head, meta);

  if (task.status === 'PENDING' && visit.status === 'IN_PROGRESS') {
    // Suggest filling to capacity, based on the LIVE quantity (sales may have happened since planning).
    const input = el('input');
    input.type = 'number';
    input.min = 1;
    input.max = room;
    input.value = Math.min(task.planned_qty, room);
    input.setAttribute('aria-label', `Quantity for ${task.slot_code}`);

    const done = ui.button('Restock 補充', () =>
      act(api.post(`/visits/${visit.id}/tasks/${task.id}/complete`, { actual_qty: input.value }),
        `${task.slot_code} restocked (補充しました)`), 'btn btn-success');
    const skip = ui.button('Skip', () => {
      if (confirm(`Skip ${task.slot_code} ${task.product_name}?`)) {
        act(api.post(`/visits/${visit.id}/tasks/${task.id}/skip`));
      }
    }, 'btn btn-secondary');

    const actions = el('div', 'task-actions');
    actions.append(input, done, skip);
    card.append(actions);
  }
  return card;
}

function renderActions() {
  const bar = $('actions');
  bar.replaceChildren();
  $('notes-box').classList.toggle('hidden', visit.status !== 'IN_PROGRESS');

  if (visit.status === 'SCHEDULED') {
    bar.append(ui.button('Start visit 作業開始', () => act(api.post(`/visits/${visit.id}/start`), 'Visit started (開始しました)'), 'btn'));
    if (user.role === 'ADMIN') {
      bar.append(ui.button('Cancel visit 中止', () => {
        if (confirm('Cancel this visit?')) act(api.post(`/visits/${visit.id}/cancel`), 'Visit cancelled');
      }, 'btn btn-secondary'));
    }
  }
  if (visit.status === 'IN_PROGRESS') {
    bar.append(ui.button('Complete visit 作業完了', () => {
      const pending = visit.tasks.filter((t) => t.status === 'PENDING').length;
      const body = { notes: $('notes').value };
      if (pending > 0) {
        if (!confirm(`${pending} task(s) are still pending. Skip them and complete the visit?\n(未完了の作業をスキップして完了しますか？)`)) return;
        body.skip_remaining = true;
      }
      act(api.post(`/visits/${visit.id}/complete`, body), 'Visit completed (完了しました)');
    }, 'btn btn-success'));
  }
}

function render() {
  $('title').textContent = `${visit.machine_code} · ${visit.location_name || ''}`;
  $('status').replaceChildren(ui.badge(...STATUS[visit.status]));

  // Address opens in a map app - handy for drivers.
  const address = `${visit.prefecture || ''} ${visit.location_address || ''}`.trim();
  const map = el('a', null, `📍 ${address}`);
  map.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  map.target = '_blank';
  map.rel = 'noopener';
  $('place').replaceChildren(map);

  const times = [visit.started_at && `started ${visit.started_at.slice(11, 16)}`, visit.completed_at && `completed ${visit.completed_at.slice(11, 16)}`]
    .filter(Boolean).join(' · ');
  $('meta').textContent = `${visit.scheduled_date} · ${visit.operator_name} · ${visit.vehicle_name || ''}${times ? ` · ${times}` : ''}${visit.notes ? ` · “${visit.notes}”` : ''}`;

  const finished = visit.done_count + visit.skipped_count;
  $('progress').style.width = `${visit.task_count ? Math.round((finished / visit.task_count) * 100) : 0}%`;

  const tasks = $('tasks');
  tasks.replaceChildren(...visit.tasks.map(taskCard));
  if (visit.tasks.length === 0) tasks.append(el('p', 'hint', 'No restock tasks for this visit. (補充作業なし)'));
  renderActions();
}

if (user) {
  $('back').href = user.role === 'OPERATOR' ? '/pages/operator.html' : '/pages/visits.html';
  if (!visitId) {
    window.location.href = $('back').href;
  } else {
    api.get(`/visits/${visitId}`)
      .then((data) => {
        visit = data;
        if (user.role === 'OPERATOR') $('back').href = `/pages/operator.html?date=${visit.scheduled_date}`;
        render();
      })
      .catch((err) => ui.toast(err.message, 'error'));
  }
}
