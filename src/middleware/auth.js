const jwt = require('jsonwebtoken');
const userModel = require('../models/user.model');
const AppError = require('../utils/AppError');

// Checks the "Authorization: Bearer <token>" header and loads the user into req.user.
exports.authenticate = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'Authentication required'));
  }

  let payload;
  try {
    // Only accept the algorithm we sign with (blocks "algorithm confusion" tricks).
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return next(new AppError(401, 'Invalid or expired token'));
  }

  // Re-check the database so a deactivated user is locked out immediately.
  const user = await userModel.findById(payload.id);
  if (!user || !user.is_active) {
    return next(new AppError(401, 'Account is not active'));
  }

  req.user = user;
  next();
};

// Usage: router.use(authorize('ADMIN'))  -> only admins may continue.
exports.authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return next(new AppError(403, 'You do not have permission for this action'));
  }
  next();
};
