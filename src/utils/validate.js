const AppError = require('./AppError');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/;            // 06:30 or 06:30:00
const DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/; // 2027-04-01T09:00

// Checks `body` against a schema and returns ONLY the allowed, cleaned fields.
// Unknown fields are dropped, so a user can never set columns we did not allow.
//
// Rule options: type ('string' | 'int' | 'number' | 'enum' | 'bool' | 'date' | 'time' | 'datetime'),
//   required, label, maxLength, min, max, values (enum), default (used when sent empty)
// partial = true for updates: fields that were not sent are skipped.
function validate(body, schema, { partial = false } = {}) {
  const clean = {};

  for (const [field, rule] of Object.entries(schema)) {
    const label = rule.label || field;
    let value = body[field];

    if (value === undefined) {
      if (rule.required && !partial) throw new AppError(400, `${label} is required`);
      continue;
    }
    if (typeof value === 'string') value = value.trim();
    if (value === null || value === '') {
      if (rule.required) throw new AppError(400, `${label} is required`);
      clean[field] = rule.default !== undefined ? rule.default : null;
      continue;
    }
    clean[field] = convert(value, rule, label);
  }
  return clean;
}

function convert(value, rule, label) {
  switch (rule.type) {
    case 'string': {
      const text = String(value);
      if (rule.maxLength && text.length > rule.maxLength) {
        throw new AppError(400, `${label} must be at most ${rule.maxLength} characters`);
      }
      return text;
    }
    case 'int':
    case 'number': {
      const num = Number(value);
      const isValid = rule.type === 'int' ? Number.isInteger(num) : Number.isFinite(num);
      if (!isValid) {
        throw new AppError(400, `${label} must be a ${rule.type === 'int' ? 'whole number' : 'number'}`);
      }
      if (rule.min !== undefined && num < rule.min) throw new AppError(400, `${label} must be at least ${rule.min}`);
      if (rule.max !== undefined && num > rule.max) throw new AppError(400, `${label} must be at most ${rule.max}`);
      return num;
    }
    case 'enum':
      if (!rule.values.includes(value)) {
        throw new AppError(400, `${label} must be one of: ${rule.values.join(', ')}`);
      }
      return value;
    case 'bool':
      return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
    case 'date':
      if (!DATE_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
        throw new AppError(400, `${label} must be a date (YYYY-MM-DD)`);
      }
      return value;
    case 'time': {
      // Normalised to 'HH:MM:SS' (MySQL TIME format), so times compare correctly as text.
      const match = TIME_PATTERN.exec(value);
      if (!match) throw new AppError(400, `${label} must be a time (HH:MM)`);
      return `${match[1]}:${match[2]}:${match[4] || '00'}`;
    }
    case 'datetime': {
      // Normalised to 'YYYY-MM-DD HH:MM:SS' (Japan time).
      const match = DATETIME_PATTERN.exec(value);
      if (!match || Number.isNaN(Date.parse(match[1]))) {
        throw new AppError(400, `${label} must be a date and time (YYYY-MM-DD HH:MM)`);
      }
      return `${match[1]} ${match[2]}:${match[3]}${match[4] || ':00'}`;
    }
    default:
      throw new Error(`Unknown validation type: ${rule.type}`);
  }
}

// Throws if an update request contained nothing we can save.
function requireFields(fields) {
  if (Object.keys(fields).length === 0) throw new AppError(400, 'No valid fields to update');
}

// Query strings are always text: "?active=1" -> 1, "?active=0" -> 0, missing -> undefined.
function queryBool(value) {
  if (value === undefined || value === '') return undefined;
  return value === '1' || value === 'true' ? 1 : 0;
}

module.exports = { validate, requireFields, queryBool };
