// An error with an HTTP status code. Throw it anywhere; errorHandler sends it as JSON.
// Example: throw new AppError(404, 'Machine not found');
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = AppError;
