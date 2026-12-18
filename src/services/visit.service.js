const visitModel = require('../models/visit.model');
const taskModel = require('../models/restockTask.model');
const machineModel = require('../models/machine.model');
const userModel = require('../models/user.model');
const vehicleModel = require('../models/vehicle.model');
const stockModel = require('../models/stock.model');
const dashboardModel = require('../models/dashboard.model');
const inventoryService = require('./inventory.service');
const AppError = require('../utils/AppError');
const withTransaction = require('../utils/transaction');
const d = require('../utils/dates');
const { validate } = require('../utils/validate');

const STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const DEFAULT_WITHIN_DAYS = 2;

const todayJst = async () => d.formatDate(d.parse(await dashboardModel.now()));

// ---------------------------------------------------------------------
// Lookups and permission checks
// ---------------------------------------------------------------------
async function getVisit(id, user) {
  const visit = await visitModel.findById(id);
  if (!visit) throw new AppError(404, 'Visit not found');
  // Operators may only see and work on their own visits.
  if (user.role === 'OPERATOR' && visit.operator_id !== user.id) {
    throw new AppError(403, 'This visit is assigned to another operator');
  }
  return visit;
}

async function getOperator(id) {
  const operator = await userModel.findById(id);
  if (!operator || operator.role !== 'OPERATOR') throw new AppError(400, 'Operator not found');
  if (!operator.is_active) throw new AppError(400, `${operator.name} is not active`);
  return operator;
}

async function truckFor(operatorId) {
  const vehicle = (await vehicleModel.findAll()).find((v) => v.assigned_operator_id === operatorId && v.is_active);
  if (!vehicle) throw new AppError(400, 'This operator has no truck assigned');
  return vehicle;
}

function requireStatus(visit, ...allowed) {
  if (!allowed.includes(visit.status)) {
    throw new AppError(409, `Visit is ${visit.status}; this action needs ${allowed.join(' or ')}`);
  }
}

// Restock tasks for one machine: every slot that is low, sold out, or will run out
// within `withinDays` at its current sales rate. Planned qty = fill the slot to capacity.
function tasksFrom(stockoutRows, machineId) {
  return stockoutRows
    .filter((r) => r.machine_id === machineId && r.capacity > r.current_qty)
    .map((r) => ({ slot_id: r.slot_id, product_id: r.product_id, planned_qty: r.capacity - r.current_qty }));
}

async function createVisitWithTasks(conn, { operatorId, machineId, vehicleId, date, notes, tasks }) {
  const visitId = await visitModel.create(
    { operator_id: operatorId, machine_id: machineId, vehicle_id: vehicleId, scheduled_date: date, notes: notes || null },
    conn
  );
  await taskModel.createMany(visitId, tasks, conn);
  return visitId;
}

// ---------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------
exports.list = async (query, user) => {
  const filters = validate(query, {
    from:        { type: 'date', label: 'From date' },
    to:          { type: 'date', label: 'To date' },
    operator_id: { type: 'int', min: 1 },
    status:      { type: 'enum', values: STATUSES, label: 'Status' },
  });
  if (user.role === 'OPERATOR') filters.operator_id = user.id; // operators only see their own
  return visitModel.findAll(filters);
};

exports.get = async (id, user) => {
  const visit = await getVisit(id, user);
  return { ...visit, tasks: await taskModel.findByVisit(id) };
};

// 積込リスト: what to load onto the truck before leaving the warehouse.
exports.loadList = async (query, user) => {
  const f = validate(query, {
    date:        { type: 'date', label: 'Date' },
    operator_id: { type: 'int', min: 1 },
  });
  const date = f.date || (await todayJst());
  const operatorId = user.role === 'OPERATOR' ? user.id : f.operator_id;
  if (!operatorId) throw new AppError(400, 'operator_id is required');
  await getOperator(operatorId);
  const vehicle = await truckFor(operatorId);

  const [needed, truckStock] = await Promise.all([
    visitModel.neededProducts(date, operatorId),
    stockModel.listFor('VEHICLE', vehicle.id),
  ]);
  const onTruck = new Map(truckStock.map((s) => [s.product_id, s.qty]));
  return {
    date,
    vehicle: { id: vehicle.id, name: vehicle.name, plate_no: vehicle.plate_no, home_warehouse_id: vehicle.home_warehouse_id },
    items: needed.map((n) => {
      const qty = onTruck.get(n.product_id) || 0;
      return { ...n, on_truck: qty, to_load: Math.max(0, n.needed - qty) };
    }),
  };
};

// ---------------------------------------------------------------------
// Planning (admin)
// ---------------------------------------------------------------------
exports.create = async (body) => {
  const f = validate(body, {
    operator_id:    { type: 'int', required: true, min: 1, label: 'Operator' },
    machine_id:     { type: 'int', required: true, min: 1, label: 'Machine' },
    scheduled_date: { type: 'date', required: true, label: 'Date' },
    notes:          { type: 'string', maxLength: 500 },
  });
  if (f.scheduled_date < (await todayJst())) throw new AppError(400, 'Date cannot be in the past');

  await getOperator(f.operator_id);
  const machine = await machineModel.findById(f.machine_id);
  if (!machine) throw new AppError(404, 'Machine not found');
  if (machine.status !== 'ACTIVE') throw new AppError(400, `${machine.machine_code} is not active`);
  if (await visitModel.findOpenForMachineDate(machine.id, f.scheduled_date)) {
    throw new AppError(409, `${machine.machine_code} already has a visit on ${f.scheduled_date}`);
  }
  const vehicle = await truckFor(f.operator_id);
  const tasks = tasksFrom(await stockModel.stockouts(DEFAULT_WITHIN_DAYS), machine.id);

  const id = await withTransaction((conn) =>
    createVisitWithTasks(conn, {
      operatorId: f.operator_id, machineId: machine.id, vehicleId: vehicle.id,
      date: f.scheduled_date, notes: f.notes, tasks,
    })
  );
  return exports.get(id, { role: 'ADMIN' });
};

// One click: create visits for every machine that needs restocking on that date.
exports.autoPlan = async (body) => {
  const f = validate(body, {
    operator_id:    { type: 'int', required: true, min: 1, label: 'Operator' },
    scheduled_date: { type: 'date', required: true, label: 'Date' },
    within_days:    { type: 'number', min: 0, max: 7, label: 'Days' },
  });
  if (f.scheduled_date < (await todayJst())) throw new AppError(400, 'Date cannot be in the past');
  await getOperator(f.operator_id);
  const vehicle = await truckFor(f.operator_id);

  const stockouts = await stockModel.stockouts(f.within_days ?? DEFAULT_WITHIN_DAYS);
  const machineIds = [...new Set(stockouts.map((r) => r.machine_id))];
  const plans = [];
  const alreadyPlanned = [];
  for (const machineId of machineIds) {
    const code = stockouts.find((r) => r.machine_id === machineId).machine_code;
    if (await visitModel.findOpenForMachineDate(machineId, f.scheduled_date)) {
      alreadyPlanned.push(code);
      continue;
    }
    const tasks = tasksFrom(stockouts, machineId);
    if (tasks.length) plans.push({ machineId, code, tasks });
  }

  // All visits are created together, or none are.
  const ids = await withTransaction(async (conn) => {
    const created = [];
    for (const plan of plans) {
      created.push(await createVisitWithTasks(conn, {
        operatorId: f.operator_id, machineId: plan.machineId, vehicleId: vehicle.id,
        date: f.scheduled_date, tasks: plan.tasks,
      }));
    }
    return created;
  });

  return {
    created: await Promise.all(ids.map((id) => visitModel.findById(id))),
    already_planned: alreadyPlanned,
  };
};

exports.cancel = async (id, user) => {
  const visit = await getVisit(id, user);
  requireStatus(visit, 'SCHEDULED');
  await visitModel.setStatus(id, 'CANCELLED');
  return exports.get(id, user);
};

// ---------------------------------------------------------------------
// Field work (operator on site)
// ---------------------------------------------------------------------
exports.start = async (id, user) => {
  const visit = await getVisit(id, user);
  requireStatus(visit, 'SCHEDULED');
  await visitModel.setStatus(id, 'IN_PROGRESS');
  return exports.get(id, user);
};

// Restock one slot: moves stock truck -> slot AND marks the task done, in ONE transaction.
exports.completeTask = async (visitId, taskId, body, user) => {
  const visit = await getVisit(visitId, user);
  requireStatus(visit, 'IN_PROGRESS');
  const { actual_qty: qty } = validate(body, {
    actual_qty: { type: 'int', required: true, min: 1, max: 100, label: 'Quantity' },
  });

  await withTransaction(async (conn) => {
    const task = await taskModel.findByIdForUpdate(taskId, conn);
    if (!task || task.visit_id !== visitId) throw new AppError(404, 'Task not found');
    if (task.status !== 'PENDING') throw new AppError(409, `Task is already ${task.status}`);

    await inventoryService.restockInTransaction(conn, {
      vehicleId: visit.vehicle_id,
      machine: { id: visit.machine_id, machine_code: visit.machine_code },
      items: [{ slot_code: task.slot_code, qty, product_id: task.product_id }],
      note: `Visit #${visitId}`,
      userId: user.id,
    });
    await taskModel.update(taskId, { status: 'DONE', actual_qty: qty }, conn);
  });
  return exports.get(visitId, user);
};

exports.skipTask = async (visitId, taskId, user) => {
  const visit = await getVisit(visitId, user);
  requireStatus(visit, 'IN_PROGRESS');
  await withTransaction(async (conn) => {
    const task = await taskModel.findByIdForUpdate(taskId, conn);
    if (!task || task.visit_id !== visitId) throw new AppError(404, 'Task not found');
    if (task.status !== 'PENDING') throw new AppError(409, `Task is already ${task.status}`);
    await taskModel.update(taskId, { status: 'SKIPPED' }, conn);
  });
  return exports.get(visitId, user);
};

exports.complete = async (id, body, user) => {
  const visit = await getVisit(id, user);
  requireStatus(visit, 'IN_PROGRESS');
  const f = validate(body, {
    notes:          { type: 'string', maxLength: 500 },
    skip_remaining: { type: 'bool' },
  });

  const pending = await taskModel.countPending(id);
  if (pending > 0 && !f.skip_remaining) {
    throw new AppError(409, `${pending} task(s) still pending. Finish them or confirm skipping them.`);
  }
  await withTransaction(async (conn) => {
    if (pending > 0) await taskModel.skipPending(id, conn);
    if (f.notes !== undefined) await visitModel.update(id, { notes: f.notes }, conn);
    await visitModel.setStatus(id, 'COMPLETED', conn);
  });
  return exports.get(id, user);
};
