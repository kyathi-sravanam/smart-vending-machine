const user = layout.init('visits', ['ADMIN']);
const $ = (id) => document.getElementById(id);
const filters = $('filters');

const STATUS = {
  SCHEDULED: ['Scheduled 予定', 'neutral'],
  IN_PROGRESS: ['In progress 作業中', 'warning'],
  COMPLETED: ['Completed 完了', 'success'],
  CANCELLED: ['Cancelled 中止', 'neutral'],
};

// Default view: today and the next 6 days.
filters.elements.from.value = ui.todayJst();
filters.elements.to.value = ui.todayJst(6);

async function loadOptions() {
  const [operators, machines] = await Promise.all([
    api.get('/users?role=OPERATOR'),
    api.get('/machines?status=ACTIVE'),
  ]);
  const active = operators.filter((o) => o.is_active).map((o) => ({ value: o.id, label: o.name }));
  document.querySelectorAll('.operator-options').forEach((select) => {
    // The filter gets an "All" option; the dialogs need a real operator.
    ui.fillSelect(select, active, select.closest('#filters') ? 'All (すべて)' : undefined);
  });
  ui.fillSelect($('machine-select'), machines.map((m) => ({ value: m.id, label: `${m.machine_code} — ${m.location_name}` })));
}

async function load() {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(filters)) if (value) params.set(key, value);
  const visits = await api.get(`/visits?${params}`);

  const open = visits.filter((v) => v.status !== 'CANCELLED');
  const done = open.filter((v) => v.status === 'COMPLETED');
  $('summary').replaceChildren(
    ui.stat('Visits 訪問', open.length, `${done.length} completed 完了`),
    ui.stat('Tasks 作業', open.reduce((s, v) => s + v.task_count, 0)),
    ui.stat('Units restocked 補充済', open.reduce((s, v) => s + v.restocked_units, 0).toLocaleString(),
      `of ${open.reduce((s, v) => s + v.planned_units, 0).toLocaleString()} planned`)
  );

  ui.renderTable($('rows'), visits, [
    { render: (v) => v.scheduled_date },
    { render: (v) => v.operator_name },
    { render: (v) => v.machine_code },
    { render: (v) => v.location_name || '-' },
    { render: (v) => ui.badge(...STATUS[v.status]) },
    { render: (v) => `${v.done_count + v.skipped_count}/${v.task_count}`, num: true },
    { render: (v) => `${v.restocked_units}/${v.planned_units}`, num: true },
    { render: (v) => (v.completed_at ? v.completed_at.slice(5, 16) : '-') },
    {
      render: (v) => {
        const buttons = [ui.button('Open 開く', () => { window.location.href = `/pages/visit.html?id=${v.id}`; })];
        if (v.status === 'SCHEDULED') {
          buttons.push(ui.button('Cancel 中止', () => cancelVisit(v), 'btn btn-small btn-secondary'));
        }
        return ui.actions(...buttons);
      },
    },
  ], 'No visits in this period (訪問予定なし)');
}

async function cancelVisit(visit) {
  if (!confirm(`Cancel the visit to ${visit.machine_code} on ${visit.scheduled_date}?`)) return;
  try {
    await api.post(`/visits/${visit.id}/cancel`);
    ui.toast('Visit cancelled (中止しました)');
    await load();
  } catch (err) {
    ui.toast(err.message, 'error');
  }
}

const autoDialog = ui.formDialog($('auto-dialog'), async (values) => {
  const result = await api.post('/visits/auto-plan', values);
  const skipped = result.already_planned.length ? ` · already planned: ${result.already_planned.join(', ')}` : '';
  ui.toast(`Created ${result.created.length} visit(s)${skipped}`);
  await load();
});
$('auto-btn').addEventListener('click', () => autoDialog.open('Auto-plan Visits (自動計画)', { scheduled_date: ui.todayJst() }));

const newDialog = ui.formDialog($('new-dialog'), async (values) => {
  const visit = await api.post('/visits', values);
  ui.toast(`Visit created with ${visit.tasks.length} restock task(s)`);
  await load();
});
$('new-btn').addEventListener('click', () => newDialog.open('New Visit (訪問予定の作成)', { scheduled_date: ui.todayJst() }));

filters.addEventListener('change', () => load().catch((err) => ui.toast(err.message, 'error')));

if (user) loadOptions().then(load).catch((err) => ui.toast(err.message, 'error'));
