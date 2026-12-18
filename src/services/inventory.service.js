const stockModel = require('../models/stock.model');
const stockMovementModel = require('../models/stockMovement.model');
const warehouseModel = require('../models/warehouse.model');
const vehicleModel = require('../models/vehicle.model');
const machineModel = require('../models/machine.model');
const productModel = require('../models/product.model');
const slotModel = require('../models/slot.model');
const AppError = require('../utils/AppError');
const withTransaction = require('../utils/transaction');
const { validate } = require('../utils/validate');

const STOCK_TYPES = ['WAREHOUSE', 'VEHICLE'];
const MOVEMENT_REASONS = ['PURCHASE', 'TRANSFER', 'RESTOCK', 'ADJUSTMENT', 'DISPOSAL'];

// ---------------------------------------------------------------------
// Lookups and permission checks
// ---------------------------------------------------------------------
async function getLocation(type, id) {
  const location = type === 'WAREHOUSE' ? await warehouseModel.findById(id) : await vehicleModel.findById(id);
  if (!location) throw new AppError(404, `${type === 'WAREHOUSE' ? 'Warehouse' : 'Vehicle'} not found`);
  return location;
}

async function getProduct(id) {
  const product = await productModel.findById(id);
  if (!product) throw new AppError(404, `Product ${id} not found`);
  return product;
}

// Operators may only move stock with the truck assigned to them.
function checkVehicleAccess(user, vehicle) {
  if (user.role === 'OPERATOR' && vehicle.assigned_operator_id !== user.id) {
    throw new AppError(403, `${vehicle.name} is not assigned to you`);
  }
}

// Validates an `items` array, e.g. [{ product_id: 5, qty: 24 }].
function validateItems(items, schema) {
  if (!Array.isArray(items) || items.length === 0) throw new AppError(400, 'At least one item is required');
  if (items.length > 50) throw new AppError(400, 'At most 50 items per request');
  return items.map((item) => validate(item || {}, schema));
}

// ---------------------------------------------------------------------
// The core: every stock change goes through moveStock (inside a transaction).
// from/to: { type, id } where type is WAREHOUSE | VEHICLE | SUPPLIER | DISPOSAL | null
// ---------------------------------------------------------------------
async function moveStock(conn, { product, qty, from, to, reason, note, userId }) {
  if (from && STOCK_TYPES.includes(from.type)) {
    const available = await stockModel.lockQty(from.type, from.id, product.id, conn);
    if (available < qty) {
      throw new AppError(409, `Not enough ${product.name}: ${available} available, ${qty} requested`);
    }
    await stockModel.decrease(from.type, from.id, product.id, qty, conn);
  }
  if (to && STOCK_TYPES.includes(to.type)) {
    await stockModel.increase(to.type, to.id, product.id, qty, conn);
  }
  await stockMovementModel.create(
    {
      product_id: product.id,
      qty,
      from_type: from?.type ?? null,
      from_id: from?.id ?? null,
      to_type: to?.type ?? null,
      to_id: to?.id ?? null,
      reason,
      note: note || null,
      user_id: userId,
    },
    conn
  );
}

// ---------------------------------------------------------------------
// Read endpoints
// ---------------------------------------------------------------------
exports.overview = async () => {
  const rows = await stockModel.overview();
  return rows.map((r) => {
    const dailySales = r.sold_7d / 7;
    // "Days of cover": how long stock outside machines lasts at the current sales rate.
    const cover = dailySales > 0 ? (r.warehouse_qty + r.vehicle_qty) / dailySales : null;
    return {
      ...r,
      total_qty: r.warehouse_qty + r.vehicle_qty + r.machine_qty,
      days_of_cover: cover === null ? null : Math.round(cover * 10) / 10,
    };
  });
};

exports.stockouts = async (query) => {
  const { within_days: withinDays = 2 } = validate(query, {
    within_days: { type: 'number', min: 0, max: 14, label: 'Days' },
  });
  const rows = (await stockModel.stockouts(withinDays)).map((r) => {
    const dailySales = r.sold_7d / 7;
    return {
      ...r,
      daily_sales: Math.round(dailySales * 10) / 10,
      days_left: dailySales > 0 ? Math.round((r.current_qty / dailySales) * 10) / 10 : null,
      refill_qty: r.capacity - r.current_qty,
    };
  });
  // Most urgent first: sold out, then by how soon it runs out.
  const order = { SOLD_OUT: 0, LOW: 1, AT_RISK: 2 };
  rows.sort((a, b) => order[a.stock_status] - order[b.stock_status] || (a.days_left ?? 99) - (b.days_left ?? 99));
  const count = (status) => rows.filter((r) => r.stock_status === status).length;
  return {
    summary: { sold_out: count('SOLD_OUT'), low: count('LOW'), at_risk: count('AT_RISK') },
    data: rows,
  };
};

exports.warehouses = () => warehouseModel.findAll();
exports.vehicles = () => vehicleModel.findAll();

exports.locationStock = async (type, id) => {
  const location = await getLocation(type, id);
  return { ...location, stock: await stockModel.listFor(type, id) };
};

exports.movements = async (query) => {
  const { page = 1, page_size: pageSize = 50, ...filters } = validate(query, {
    product_id:    { type: 'int', min: 1 },
    reason:        { type: 'enum', values: MOVEMENT_REASONS, label: 'Reason' },
    location_type: { type: 'enum', values: ['SUPPLIER', 'WAREHOUSE', 'VEHICLE', 'SLOT', 'DISPOSAL'], label: 'Location type' },
    from:          { type: 'date', label: 'From date' },
    to:            { type: 'date', label: 'To date' },
    page:          { type: 'int', min: 1, label: 'Page' },
    page_size:     { type: 'int', min: 1, max: 200, label: 'Page size' },
  });
  const [rows, total] = await Promise.all([
    stockMovementModel.findAll(filters, { limit: pageSize, offset: (page - 1) * pageSize }),
    stockMovementModel.count(filters),
  ]);
  return { data: rows, page, page_size: pageSize, total, total_pages: Math.max(1, Math.ceil(total / pageSize)) };
};

// ---------------------------------------------------------------------
// Write endpoints
// ---------------------------------------------------------------------

// Supplier delivery arrives at a warehouse (入荷).
exports.purchase = async (body, user) => {
  const f = validate(body, {
    warehouse_id: { type: 'int', required: true, min: 1, label: 'Warehouse' },
    product_id:   { type: 'int', required: true, min: 1, label: 'Product' },
    qty:          { type: 'int', required: true, min: 1, max: 100000, label: 'Quantity' },
    note:         { type: 'string', maxLength: 255 },
  });
  await getLocation('WAREHOUSE', f.warehouse_id);
  const product = await getProduct(f.product_id);
  if (!product.is_active) throw new AppError(400, `${product.name} is discontinued`);

  await withTransaction((conn) =>
    moveStock(conn, {
      product,
      qty: f.qty,
      from: { type: 'SUPPLIER' },
      to: { type: 'WAREHOUSE', id: f.warehouse_id },
      reason: 'PURCHASE',
      note: f.note,
      userId: user.id,
    })
  );
  return exports.locationStock('WAREHOUSE', f.warehouse_id);
};

// Warehouse <-> vehicle (積込 / 返却), several products at once.
exports.transfer = async (body, user) => {
  const f = validate(body, {
    from_type: { type: 'enum', values: STOCK_TYPES, required: true, label: 'From' },
    from_id:   { type: 'int', required: true, min: 1, label: 'From' },
    to_type:   { type: 'enum', values: STOCK_TYPES, required: true, label: 'To' },
    to_id:     { type: 'int', required: true, min: 1, label: 'To' },
    note:      { type: 'string', maxLength: 255 },
  });
  if (f.from_type === f.to_type && f.from_id === f.to_id) {
    throw new AppError(400, 'From and To must be different');
  }
  const fromLocation = await getLocation(f.from_type, f.from_id);
  const toLocation = await getLocation(f.to_type, f.to_id);

  if (user.role === 'OPERATOR') {
    const vehicles = [f.from_type === 'VEHICLE' && fromLocation, f.to_type === 'VEHICLE' && toLocation].filter(Boolean);
    if (vehicles.length === 0) throw new AppError(403, 'Operators can only transfer to or from their own vehicle');
    vehicles.forEach((v) => checkVehicleAccess(user, v));
  }

  const items = validateItems(body.items, {
    product_id: { type: 'int', required: true, min: 1, label: 'Product' },
    qty:        { type: 'int', required: true, min: 1, max: 100000, label: 'Quantity' },
  });
  // Always lock rows in the same order (by product id). Two transfers locking
  // in opposite orders could wait for each other forever (a "deadlock").
  items.sort((a, b) => a.product_id - b.product_id);
  const products = await Promise.all(items.map((i) => getProduct(i.product_id)));

  await withTransaction(async (conn) => {
    for (const [i, item] of items.entries()) {
      await moveStock(conn, {
        product: products[i],
        qty: item.qty,
        from: { type: f.from_type, id: f.from_id },
        to: { type: f.to_type, id: f.to_id },
        reason: 'TRANSFER',
        note: f.note,
        userId: user.id,
      });
    }
  });
  return {
    moved_units: items.reduce((sum, i) => sum + i.qty, 0),
    from: await exports.locationStock(f.from_type, f.from_id),
    to: await exports.locationStock(f.to_type, f.to_id),
  };
};

// Vehicle -> machine slots (補充). Items use slot codes, as written on the machine.
exports.restock = async (body, user) => {
  const f = validate(body, {
    vehicle_id: { type: 'int', required: true, min: 1, label: 'Vehicle' },
    machine_id: { type: 'int', required: true, min: 1, label: 'Machine' },
    note:       { type: 'string', maxLength: 255 },
  });
  const vehicle = await getLocation('VEHICLE', f.vehicle_id);
  checkVehicleAccess(user, vehicle);
  const machine = await machineModel.findById(f.machine_id);
  if (!machine) throw new AppError(404, 'Machine not found');

  const items = validateItems(body.items, {
    slot_code: { type: 'string', required: true, maxLength: 5, label: 'Slot' },
    qty:       { type: 'int', required: true, min: 1, max: 100, label: 'Quantity' },
  });

  await withTransaction((conn) =>
    exports.restockInTransaction(conn, { vehicleId: vehicle.id, machine, items, note: f.note, userId: user.id })
  );
  return slotModel.findByMachine(machine.id);
};

// Truck -> slots, using the caller's transaction. Used by the restock endpoint above and by
// visit tasks (Phase 8), which must update the task in the SAME transaction as the stock.
// items: [{ slot_code, qty, product_id? }] - product_id (optional) must match the slot's product.
exports.restockInTransaction = async (conn, { vehicleId, machine, items, note, userId }) => {
  const sorted = items
    .map((i) => ({ ...i, slot_code: i.slot_code.toUpperCase() }))
    .sort((a, b) => a.slot_code.localeCompare(b.slot_code)); // consistent lock order

  for (const item of sorted) {
    const slot = await slotModel.findByCodeForUpdate(machine.id, item.slot_code, conn);
    if (!slot) throw new AppError(404, `Slot ${item.slot_code} not found on ${machine.machine_code}`);
    if (!slot.product_id) throw new AppError(409, `Slot ${slot.slot_code} has no product assigned`);
    if (item.product_id && item.product_id !== slot.product_id) {
      throw new AppError(409, `Slot ${slot.slot_code} now holds a different product; skip this task`);
    }
    const space = slot.capacity - slot.current_qty;
    if (item.qty > space) {
      throw new AppError(409, `Slot ${slot.slot_code} only has room for ${space} more`);
    }

    await moveStock(conn, {
      product: { id: slot.product_id, name: slot.product_name },
      qty: item.qty,
      from: { type: 'VEHICLE', id: vehicleId },
      to: { type: 'SLOT', id: slot.id },
      reason: 'RESTOCK',
      note,
      userId,
    });
    await slotModel.increaseQty(slot.id, item.qty, conn);
  }
};

// Stock count correction (棚卸調整): set the real counted quantity.
// Decreases can be marked DISPOSAL (expired / damaged goods).
exports.adjust = async (body, user) => {
  const f = validate(body, {
    location_type: { type: 'enum', values: STOCK_TYPES, required: true, label: 'Location type' },
    location_id:   { type: 'int', required: true, min: 1, label: 'Location' },
    product_id:    { type: 'int', required: true, min: 1, label: 'Product' },
    counted_qty:   { type: 'int', required: true, min: 0, max: 100000, label: 'Counted quantity' },
    reason:        { type: 'enum', values: ['ADJUSTMENT', 'DISPOSAL'], default: 'ADJUSTMENT', label: 'Reason' },
    note:          { type: 'string', required: true, maxLength: 255, label: 'Note' },
  });
  const reason = f.reason || 'ADJUSTMENT';
  await getLocation(f.location_type, f.location_id);
  const product = await getProduct(f.product_id);
  const here = { type: f.location_type, id: f.location_id };

  await withTransaction(async (conn) => {
    const current = await stockModel.lockQty(here.type, here.id, product.id, conn);
    const diff = f.counted_qty - current;
    if (diff === 0) throw new AppError(400, `Counted quantity equals the system quantity (${current})`);
    if (diff > 0 && reason === 'DISPOSAL') throw new AppError(400, 'Disposal can only decrease stock');

    await moveStock(conn, {
      product,
      qty: Math.abs(diff),
      from: diff < 0 ? here : null,
      to: diff > 0 ? here : reason === 'DISPOSAL' ? { type: 'DISPOSAL' } : null,
      reason,
      note: f.note,
      userId: user.id,
    });
  });
  return exports.locationStock(f.location_type, f.location_id);
};
