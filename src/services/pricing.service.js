const priceScheduleModel = require('../models/priceSchedule.model');
const priceChangeModel = require('../models/priceChange.model');
const machineModel = require('../models/machine.model');
const productModel = require('../models/product.model');
const dashboardModel = require('../models/dashboard.model');
const AppError = require('../utils/AppError');
const withTransaction = require('../utils/transaction');
const { resolvePrice, schedulesOverlap } = require('../utils/pricing');
const { validate, requireFields } = require('../utils/validate');

const MAX_SCHEDULES_PER_MACHINE = 3;

const nowJst = () => dashboardModel.now(); // 'YYYY-MM-DD HH:MM:SS' from the DB clock

// ---------------------------------------------------------------------
// Price lookup (used by sales and the slot screen)
// ---------------------------------------------------------------------

// Adds current_price / price_source / schedule_name to each slot, as of `at` (default: now).
exports.priceSlots = async (machineId, slots, at) => {
  const moment = at || (await nowJst());
  const schedules = await priceScheduleModel.findByMachine(machineId);
  return slots.map((slot) => {
    if (!slot.product_id) return { ...slot, current_price: null, price_source: null, schedule_name: null };
    const r = resolvePrice(slot, schedules, moment);
    return { ...slot, current_price: r.price, price_source: r.source, schedule_name: r.schedule_name || null };
  });
};

// The price one slot sells at right now (for recording a sale).
exports.currentPrice = async (machineId, slot) => {
  const [priced] = await exports.priceSlots(machineId, [slot]);
  return priced.current_price;
};

// ---------------------------------------------------------------------
// Time-of-day schedules
// ---------------------------------------------------------------------
const SCHEDULE_SCHEMA = {
  name:           { type: 'string', required: true, maxLength: 100, label: 'Name' },
  start_time:     { type: 'time', required: true, label: 'Start time' },
  end_time:       { type: 'time', required: true, label: 'End time' },
  effective_from: { type: 'date', required: true, label: 'Effective from' },
  effective_to:   { type: 'date', label: 'Effective to' },
  is_active:      { type: 'bool' },
};

async function getSchedule(machineId, scheduleId) {
  const schedule = await priceScheduleModel.findById(scheduleId);
  if (!schedule || schedule.machine_id !== machineId) throw new AppError(404, 'Price schedule not found');
  return schedule;
}

async function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw new AppError(400, 'Add at least one product price');
  const clean = items.map((i) => validate(i || {}, {
    product_id: { type: 'int', required: true, min: 1, label: 'Product' },
    price:      { type: 'int', required: true, min: 0, max: 100000, label: 'Price' },
  }));
  const ids = clean.map((i) => i.product_id);
  if (new Set(ids).size !== ids.length) throw new AppError(400, 'Each product can appear only once');
  for (const item of clean) {
    const product = await productModel.findById(item.product_id);
    if (!product) throw new AppError(400, `Product ${item.product_id} not found`);
  }
  return clean;
}

// Rules shared by create and update: valid window, max 3 live schedules, no overlaps.
async function checkScheduleRules(machineId, schedule, excludeId) {
  if (schedule.start_time === schedule.end_time) throw new AppError(400, 'Start and end time cannot be the same');
  if (schedule.effective_to && schedule.effective_to < schedule.effective_from) {
    throw new AppError(400, 'Effective to must be on or after effective from');
  }
  if (!schedule.is_active) return; // switched-off schedules never clash

  const today = (await nowJst()).slice(0, 10);
  const others = (await priceScheduleModel.findByMachine(machineId)).filter(
    (s) => s.id !== excludeId && s.is_active && (!s.effective_to || s.effective_to >= today) // live = not switched off or expired
  );
  if (others.length >= MAX_SCHEDULES_PER_MACHINE) {
    throw new AppError(400, `A machine can have at most ${MAX_SCHEDULES_PER_MACHINE} active price schedules`);
  }
  const clash = others.find((s) => schedulesOverlap(s, schedule));
  if (clash) {
    throw new AppError(409, `Overlaps with "${clash.name}" (${clash.start_time.slice(0, 5)}-${clash.end_time.slice(0, 5)})`);
  }
}

exports.listSchedules = async (machineId) => {
  if (!(await machineModel.findById(machineId))) throw new AppError(404, 'Machine not found');
  return priceScheduleModel.findByMachine(machineId);
};

exports.listAllSchedules = () => priceScheduleModel.findAll();

exports.createSchedule = async (machineId, body) => {
  if (!(await machineModel.findById(machineId))) throw new AppError(404, 'Machine not found');
  const fields = validate(body, SCHEDULE_SCHEMA);
  const items = await validateItems(body.items);
  await checkScheduleRules(machineId, { ...fields, is_active: fields.is_active ?? 1 });

  const id = await withTransaction(async (conn) => {
    const scheduleId = await priceScheduleModel.create({ ...fields, machine_id: machineId }, conn);
    await priceScheduleModel.replaceItems(scheduleId, items, conn);
    return scheduleId;
  });
  return priceScheduleModel.findById(id);
};

exports.updateSchedule = async (machineId, scheduleId, body) => {
  const existing = await getSchedule(machineId, scheduleId);
  const fields = validate(body, SCHEDULE_SCHEMA, { partial: true });
  const items = body.items !== undefined ? await validateItems(body.items) : null;
  if (!items) requireFields(fields);

  await checkScheduleRules(machineId, { ...existing, ...fields }, scheduleId);
  await withTransaction(async (conn) => {
    if (Object.keys(fields).length) await priceScheduleModel.update(scheduleId, fields, conn);
    if (items) await priceScheduleModel.replaceItems(scheduleId, items, conn);
  });
  return priceScheduleModel.findById(scheduleId);
};

// ---------------------------------------------------------------------
// Scheduled price changes (applied by the background job)
// ---------------------------------------------------------------------
exports.listChanges = (query) =>
  priceChangeModel.findAll(validate(query, { status: { type: 'enum', values: ['PENDING', 'APPLIED', 'CANCELLED'] } }));

exports.createChange = async (body, user) => {
  const f = validate(body, {
    product_id:   { type: 'int', required: true, min: 1, label: 'Product' },
    machine_id:   { type: 'int', min: 1, label: 'Machine' }, // empty = all machines (base price)
    new_price:    { type: 'int', required: true, min: 0, max: 100000, label: 'New price' },
    effective_at: { type: 'datetime', required: true, label: 'Effective at' },
    note:         { type: 'string', maxLength: 255 },
  });
  if (f.effective_at <= (await nowJst())) throw new AppError(400, 'Effective time must be in the future');
  if (!(await productModel.findById(f.product_id))) throw new AppError(404, 'Product not found');
  if (f.machine_id && !(await machineModel.findById(f.machine_id))) throw new AppError(404, 'Machine not found');

  const id = await priceChangeModel.create({ ...f, created_by: user.id });
  return priceChangeModel.findById(id);
};

exports.cancelChange = async (id) => {
  const change = await priceChangeModel.findById(id);
  if (!change) throw new AppError(404, 'Price change not found');
  if (!(await priceChangeModel.cancel(id))) throw new AppError(409, `Price change is already ${change.status}`);
  return priceChangeModel.findById(id);
};

// Applies every due change. Each change is its own transaction, so one failure
// does not block the others. Returns how many were applied.
exports.applyDueChanges = async () => {
  const due = await priceChangeModel.findDue();
  let applied = 0;
  for (const change of due) {
    await withTransaction(async (conn) => {
      if (change.machine_id) {
        // One machine: set the slot price for this product on that machine.
        const [[row]] = await conn.query(
          `SELECT COALESCE(s.price, p.base_price) AS old_price FROM machine_slots s JOIN products p ON p.id = s.product_id
           WHERE s.machine_id = ? AND s.product_id = ? LIMIT 1`,
          [change.machine_id, change.product_id]
        );
        if (!(await priceChangeModel.markApplied(change.id, row?.old_price ?? null, conn))) return;
        await conn.query('UPDATE machine_slots SET price = ? WHERE machine_id = ? AND product_id = ?',
          [change.new_price, change.machine_id, change.product_id]);
      } else {
        // All machines: change the product's base price.
        const [[product]] = await conn.query('SELECT base_price FROM products WHERE id = ? FOR UPDATE', [change.product_id]);
        if (!(await priceChangeModel.markApplied(change.id, product.base_price, conn))) return;
        await conn.query('UPDATE products SET base_price = ? WHERE id = ?', [change.new_price, change.product_id]);
      }
      applied++;
    });
  }
  return applied;
};
