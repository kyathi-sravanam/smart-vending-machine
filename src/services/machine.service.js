const machineModel = require('../models/machine.model');
const locationModel = require('../models/location.model');
const slotModel = require('../models/slot.model');
const AppError = require('../utils/AppError');
const withTransaction = require('../utils/transaction');
const { validate, requireFields } = require('../utils/validate');

const STATUSES = ['ACTIVE', 'MAINTENANCE', 'INACTIVE'];

// Slot layout (rows/cols) is only set on creation; it is edited in the slot screen (Phase 4).
const UPDATE_SCHEMA = {
  machine_code: { type: 'string', required: true, maxLength: 20, label: 'Machine code' },
  model:        { type: 'string', required: true, maxLength: 100, label: 'Model' },
  location_id:  { type: 'int', min: 1, label: 'Location' },
  status:       { type: 'enum', values: STATUSES, default: 'ACTIVE', label: 'Status' },
  installed_at: { type: 'date', label: 'Installed date' },
};

const LAYOUT_SCHEMA = {
  slot_rows: { type: 'int', required: true, min: 1, max: 10, label: 'Rows' },
  slot_cols: { type: 'int', required: true, min: 1, max: 12, label: 'Columns' },
};

const CREATE_SCHEMA = { ...UPDATE_SCHEMA, ...LAYOUT_SCHEMA };

async function getOrThrow(id) {
  const machine = await machineModel.findById(id);
  if (!machine) throw new AppError(404, 'Machine not found');
  return machine;
}

// Business rules: a location must exist and be open; an ACTIVE machine must be installed somewhere.
async function checkPlacement(locationId, status) {
  if (locationId) {
    const location = await locationModel.findById(locationId);
    if (!location) throw new AppError(400, 'Location not found');
    if (!location.is_active) throw new AppError(400, 'Location is inactive');
  } else if (status === 'ACTIVE') {
    throw new AppError(400, 'An ACTIVE machine must be assigned to a location');
  }
}

exports.list = (query) =>
  machineModel.findAll({ status: query.status, locationId: query.location_id });

exports.get = getOrThrow;

exports.create = async (body) => {
  const fields = validate(body, CREATE_SCHEMA);
  fields.machine_code = fields.machine_code.toUpperCase();
  await checkPlacement(fields.location_id, fields.status || 'ACTIVE');

  // Machine row + all its slots are saved together, or not at all.
  const id = await withTransaction(async (conn) => {
    const machineId = await machineModel.create(fields, conn);
    await slotModel.createGrid(machineId, fields.slot_rows, fields.slot_cols, conn);
    return machineId;
  });
  return getOrThrow(id);
};

exports.update = async (id, body) => {
  const machine = await getOrThrow(id);
  const fields = validate(body, UPDATE_SCHEMA, { partial: true });
  requireFields(fields);
  if (fields.machine_code) fields.machine_code = fields.machine_code.toUpperCase();

  if ('location_id' in fields || 'status' in fields) {
    const locationId = 'location_id' in fields ? fields.location_id : machine.location_id;
    const status = fields.status || machine.status;
    await checkPlacement(locationId, status);
  }

  await machineModel.update(id, fields);
  return getOrThrow(id);
};

// Resize the slot grid. Slots outside the new size are deleted (only if empty);
// new positions get empty slots.
exports.changeLayout = async (id, body) => {
  await getOrThrow(id);
  const { slot_rows: rows, slot_cols: cols } = validate(body, LAYOUT_SCHEMA);
  const slots = await slotModel.findByMachine(id);

  const outside = slots.filter((s) => s.row_no > rows || s.col_no > cols);
  const inUse = outside.filter((s) => s.product_id || s.current_qty > 0);
  if (inUse.length) {
    throw new AppError(400, `Remove the products from these slots first: ${inUse.map((s) => s.slot_code).join(', ')}`);
  }

  const existing = new Set(slots.map((s) => `${s.row_no}-${s.col_no}`));
  const newPositions = [];
  for (let row = 1; row <= rows; row++) {
    for (let col = 1; col <= cols; col++) {
      if (!existing.has(`${row}-${col}`)) newPositions.push({ row, col });
    }
  }

  await withTransaction(async (conn) => {
    await slotModel.deleteByIds(outside.map((s) => s.id), conn);
    await slotModel.createSlots(id, newPositions, conn);
    await machineModel.update(id, { slot_rows: rows, slot_cols: cols }, conn);
  });
  return getOrThrow(id);
};
