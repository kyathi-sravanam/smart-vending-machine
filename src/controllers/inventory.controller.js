const inventoryService = require('../services/inventory.service');
const parseId = require('../utils/parseId');

// ---- Read ----
// GET /api/inventory/overview
exports.overview = async (req, res) => res.json(await inventoryService.overview());

// GET /api/inventory/stockouts?within_days=2
exports.stockouts = async (req, res) => res.json(await inventoryService.stockouts(req.query));

// GET /api/inventory/warehouses
exports.warehouses = async (req, res) => res.json(await inventoryService.warehouses());

// GET /api/inventory/warehouses/:id/stock
exports.warehouseStock = async (req, res) =>
  res.json(await inventoryService.locationStock('WAREHOUSE', parseId(req.params.id)));

// GET /api/inventory/vehicles
exports.vehicles = async (req, res) => res.json(await inventoryService.vehicles());

// GET /api/inventory/vehicles/:id/stock
exports.vehicleStock = async (req, res) =>
  res.json(await inventoryService.locationStock('VEHICLE', parseId(req.params.id)));

// GET /api/inventory/movements?reason=RESTOCK&page=1
exports.movements = async (req, res) => res.json(await inventoryService.movements(req.query));

// ---- Write ----
// POST /api/inventory/purchase  { warehouse_id, product_id, qty, note }
exports.purchase = async (req, res) => res.status(201).json(await inventoryService.purchase(req.body || {}, req.user));

// POST /api/inventory/transfer  { from_type, from_id, to_type, to_id, items: [{ product_id, qty }] }
exports.transfer = async (req, res) => res.status(201).json(await inventoryService.transfer(req.body || {}, req.user));

// POST /api/inventory/restock  { vehicle_id, machine_id, items: [{ slot_code, qty }] }
exports.restock = async (req, res) => res.status(201).json(await inventoryService.restock(req.body || {}, req.user));

// POST /api/inventory/adjust  { location_type, location_id, product_id, counted_qty, reason, note }
exports.adjust = async (req, res) => res.status(201).json(await inventoryService.adjust(req.body || {}, req.user));
