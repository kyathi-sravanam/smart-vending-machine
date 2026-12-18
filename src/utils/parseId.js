const AppError = require('./AppError');

// Converts a URL parameter like "12" to a number, or rejects it with 400.
module.exports = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid id');
  }
  return id;
};
