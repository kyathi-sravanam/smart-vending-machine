const locationModel = require('../models/location.model');
const AppError = require('../utils/AppError');
const { validate, requireFields, queryBool } = require('../utils/validate');

const TYPES = ['OFFICE', 'STATION', 'SCHOOL', 'HOSPITAL', 'FACTORY', 'OUTDOOR', 'OTHER'];

const SCHEMA = {
  name:              { type: 'string', required: true, maxLength: 150, label: 'Name' },
  location_type:     { type: 'enum', values: TYPES, default: 'OTHER', label: 'Location type' },
  address:           { type: 'string', required: true, maxLength: 255, label: 'Address' },
  prefecture:        { type: 'string', required: true, maxLength: 20, label: 'Prefecture' },
  latitude:          { type: 'number', min: -90, max: 90, label: 'Latitude' },
  longitude:         { type: 'number', min: -180, max: 180, label: 'Longitude' },
  fee_fixed_monthly: { type: 'int', min: 0, default: 0, label: 'Monthly fee' },
  fee_percent:       { type: 'number', min: 0, max: 100, default: 0, label: 'Fee %' },
  contact_name:      { type: 'string', maxLength: 100, label: 'Contact name' },
  contact_phone:     { type: 'string', maxLength: 20, label: 'Contact phone' },
  is_active:         { type: 'bool' },
};

async function getOrThrow(id) {
  const location = await locationModel.findById(id);
  if (!location) throw new AppError(404, 'Location not found');
  return location;
}

exports.list = (query) => locationModel.findAll({ active: queryBool(query.active) });

exports.get = getOrThrow;

exports.create = async (body) => {
  const id = await locationModel.create(validate(body, SCHEMA));
  return getOrThrow(id);
};

exports.update = async (id, body) => {
  const location = await getOrThrow(id);
  const fields = validate(body, SCHEMA, { partial: true });
  requireFields(fields);

  // Business rule: a location with machines still installed cannot be closed.
  if (fields.is_active === 0 && location.machine_count > 0) {
    throw new AppError(400, `Move the ${location.machine_count} machine(s) at this location first`);
  }

  await locationModel.update(id, fields);
  return getOrThrow(id);
};
