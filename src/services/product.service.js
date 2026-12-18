const productModel = require('../models/product.model');
const AppError = require('../utils/AppError');
const { validate, requireFields, queryBool } = require('../utils/validate');

const SCHEMA = {
  sku:        { type: 'string', required: true, maxLength: 30, label: 'SKU' },
  name:       { type: 'string', required: true, maxLength: 150, label: 'Name' },
  category:   { type: 'string', required: true, maxLength: 50, label: 'Category' },
  volume_ml:  { type: 'int', min: 1, max: 5000, label: 'Volume (ml)' },
  base_price: { type: 'int', required: true, min: 0, max: 100000, label: 'Price' },
  cost_price: { type: 'int', required: true, min: 0, max: 100000, label: 'Cost' },
  temp_type:  { type: 'enum', values: ['HOT', 'COLD', 'BOTH'], default: 'COLD', label: 'Temperature' },
  image_url:  { type: 'string', maxLength: 255, label: 'Image URL' },
  is_active:  { type: 'bool' },
};

async function getOrThrow(id) {
  const product = await productModel.findById(id);
  if (!product) throw new AppError(404, 'Product not found');
  return product;
}

// Store codes in one consistent format: "drk-013" -> "DRK-013"
function normalize(fields) {
  if (fields.sku) fields.sku = fields.sku.toUpperCase();
  if (fields.category) fields.category = fields.category.toUpperCase();
  return fields;
}

exports.list = (query) =>
  productModel.findAll({
    active: queryBool(query.active),
    category: query.category,
    search: query.search,
  });

exports.get = getOrThrow;

exports.create = async (body) => {
  const id = await productModel.create(normalize(validate(body, SCHEMA)));
  return getOrThrow(id);
};

exports.update = async (id, body) => {
  const product = await getOrThrow(id);
  const fields = normalize(validate(body, SCHEMA, { partial: true }));
  requireFields(fields);

  // Business rule: remove a product from all slots before discontinuing it.
  if (fields.is_active === 0 && product.slot_count > 0) {
    throw new AppError(400, `Product is assigned to ${product.slot_count} slot(s); remove it from those slots first`);
  }

  await productModel.update(id, fields);
  return getOrThrow(id);
};
