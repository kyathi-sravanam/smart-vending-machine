const saleModel = require('../models/sale.model');
const slotModel = require('../models/slot.model');
const machineModel = require('../models/machine.model');
const pricingService = require('./pricing.service');
const AppError = require('../utils/AppError');
const withTransaction = require('../utils/transaction');
const { validate } = require('../utils/validate');

const PAYMENT_METHODS = ['CASH', 'IC_CARD', 'QR', 'CREDIT'];

// What a vending machine reports for one vend. Machines know slot codes (A1), not database ids.
const SALE_SCHEMA = {
  machine_id:     { type: 'int', required: true, min: 1, label: 'Machine' },
  slot_code:      { type: 'string', required: true, maxLength: 5, label: 'Slot' },
  quantity:       { type: 'int', min: 1, max: 10, default: 1, label: 'Quantity' },
  payment_method: { type: 'enum', values: PAYMENT_METHODS, default: 'CASH', label: 'Payment method' },
};

const FILTER_SCHEMA = {
  from:           { type: 'date', label: 'From date' },
  to:             { type: 'date', label: 'To date' },
  machine_id:     { type: 'int', min: 1 },
  product_id:     { type: 'int', min: 1 },
  location_id:    { type: 'int', min: 1 },
  payment_method: { type: 'enum', values: PAYMENT_METHODS, label: 'Payment method' },
  page:           { type: 'int', min: 1, default: 1, label: 'Page' },
  page_size:      { type: 'int', min: 1, max: 200, default: 50, label: 'Page size' },
};

exports.list = async (query) => {
  const { page = 1, page_size: pageSize = 50, ...filters } = validate(query, FILTER_SCHEMA);
  const [rows, summary] = await Promise.all([
    saleModel.findAll(filters, { limit: pageSize, offset: (page - 1) * pageSize }),
    saleModel.summary(filters),
  ]);
  return {
    data: rows,
    summary,
    page,
    page_size: pageSize,
    total_pages: Math.max(1, Math.ceil(summary.transactions / pageSize)),
  };
};

exports.record = async (body) => {
  const { machine_id: machineId, slot_code: slotCode, quantity = 1, payment_method: payment = 'CASH' } =
    validate(body, SALE_SCHEMA);

  const machine = await machineModel.findById(machineId);
  if (!machine) throw new AppError(404, 'Machine not found');
  if (machine.status !== 'ACTIVE') throw new AppError(409, `Machine ${machine.machine_code} is not active`);

  const saleId = await withTransaction(async (conn) => {
    const slot = await slotModel.findByCodeForUpdate(machineId, slotCode.toUpperCase(), conn);
    if (!slot) throw new AppError(404, `Slot ${slotCode} not found on ${machine.machine_code}`);
    if (!slot.product_id) throw new AppError(409, `Slot ${slot.slot_code} has no product`);
    if (slot.current_qty === 0) throw new AppError(409, `Slot ${slot.slot_code} is sold out`);
    if (slot.current_qty < quantity) {
      throw new AppError(409, `Only ${slot.current_qty} left in slot ${slot.slot_code}`);
    }

    // Price in effect right now: time-of-day schedule > slot override > base price.
    const unitPrice = await pricingService.currentPrice(machineId, slot);
    const id = await saleModel.create(
      {
        machine_id: machineId,
        location_id: machine.location_id,
        slot_id: slot.id,
        product_id: slot.product_id,
        quantity,
        unit_price: unitPrice,
        total_amount: unitPrice * quantity,
        payment_method: payment,
      },
      conn
    );
    await slotModel.decreaseQty(slot.id, quantity, conn);
    return id;
  });

  return saleModel.findById(saleId);
};
