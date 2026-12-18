const slotModel = require('../models/slot.model');
const machineModel = require('../models/machine.model');
const productModel = require('../models/product.model');
const stockMovementModel = require('../models/stockMovement.model');
const pricingService = require('./pricing.service');
const AppError = require('../utils/AppError');
const withTransaction = require('../utils/transaction');
const { validate, requireFields } = require('../utils/validate');

const SCHEMA = {
  product_id: { type: 'int', min: 1, label: 'Product' },
  capacity:   { type: 'int', required: true, min: 1, max: 100, label: 'Capacity' },
  par_level:  { type: 'int', required: true, min: 0, max: 100, label: 'Restock level' },
  price:      { type: 'int', min: 0, max: 100000, label: 'Price' }, // empty = use product price
  temp_mode:  { type: 'enum', values: ['HOT', 'COLD'], required: true, label: 'Temperature' },
};

async function getSlotOrThrow(machineId, slotId) {
  const slot = await slotModel.findById(slotId);
  // Also check the slot belongs to THIS machine (URL /machines/1/slots/99 must not edit machine 2's slot).
  if (!slot || slot.machine_id !== machineId) throw new AppError(404, 'Slot not found');
  return slot;
}

// query.at (optional) = preview prices at another moment, e.g. '2026-12-19T07:30'.
exports.listForMachine = async (machineId, query = {}) => {
  if (!(await machineModel.findById(machineId))) throw new AppError(404, 'Machine not found');
  const { at } = validate(query, { at: { type: 'datetime', label: 'Preview time' } });
  return pricingService.priceSlots(machineId, await slotModel.findByMachine(machineId), at);
};

exports.update = async (machineId, slotId, body, user) => {
  const slot = await getSlotOrThrow(machineId, slotId);
  const fields = validate(body, SCHEMA, { partial: true });
  requireFields(fields);

  const productChanging = 'product_id' in fields && fields.product_id !== slot.product_id;
  const final = { ...slot, ...fields }; // what the slot will look like after saving

  // Which product will be in the slot afterwards (and its temperature type)?
  let product = slot.product_id ? { name: slot.product_name, temp_type: slot.product_temp_type } : null;
  if (productChanging) {
    product = null;
    if (fields.product_id) {
      product = await productModel.findById(fields.product_id);
      if (!product) throw new AppError(400, 'Product not found');
      if (!product.is_active) throw new AppError(400, `${product.name} is discontinued`);
    }
  }

  // Rule: hot drinks need a HOT slot, cold drinks a COLD slot. BOTH fits either.
  if (product && product.temp_type !== 'BOTH' && product.temp_type !== final.temp_mode) {
    throw new AppError(400, `${product.name} is a ${product.temp_type} product; set the slot to ${product.temp_type}`);
  }
  if (final.par_level > final.capacity) {
    throw new AppError(400, 'Restock level cannot be greater than capacity');
  }

  // Rule: units of the old product are still inside. They must be taken out first.
  const removeStock = productChanging && slot.current_qty > 0;
  if (removeStock && !body.remove_stock) {
    throw new AppError(
      409,
      `Slot ${slot.slot_code} still holds ${slot.current_qty} × ${slot.product_name}. Confirm removing this stock to continue.`
    );
  }
  if (!removeStock && final.capacity < slot.current_qty) {
    throw new AppError(400, `Capacity cannot be below the current quantity (${slot.current_qty})`);
  }

  await withTransaction(async (conn) => {
    if (removeStock) {
      // Record the removal in the ledger, so stock never "disappears" without a trace.
      await stockMovementModel.create(
        {
          product_id: slot.product_id,
          qty: slot.current_qty,
          from_type: 'SLOT',
          from_id: slot.id,
          reason: 'ADJUSTMENT',
          note: `Removed from ${slot.slot_code} on product change`,
          user_id: user.id,
        },
        conn
      );
      fields.current_qty = 0;
    }
    await slotModel.update(slot.id, fields, conn);
  });

  return slotModel.findById(slot.id);
};
