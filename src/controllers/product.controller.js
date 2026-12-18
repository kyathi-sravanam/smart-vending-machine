const productService = require('../services/product.service');
const parseId = require('../utils/parseId');

// GET /api/products?active=1&category=TEA&search=green
exports.list = async (req, res) => {
  res.json(await productService.list(req.query));
};

// GET /api/products/:id
exports.get = async (req, res) => {
  res.json(await productService.get(parseId(req.params.id)));
};

// POST /api/products
exports.create = async (req, res) => {
  res.status(201).json(await productService.create(req.body || {}));
};

// PATCH /api/products/:id
exports.update = async (req, res) => {
  res.json(await productService.update(parseId(req.params.id), req.body || {}));
};
