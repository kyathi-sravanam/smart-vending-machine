const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const userModel = require('../models/user.model');
const AppError = require('../utils/AppError');

exports.login = async (email, password) => {
  if (!email || !password) {
    throw new AppError(400, 'Email and password are required');
  }

  const user = await userModel.findByEmail(String(email).trim().toLowerCase());
  const valid = user && user.is_active && (await bcrypt.compare(String(password), user.password_hash));

  // Same message for "no such user" and "wrong password": don't reveal which emails exist.
  if (!valid) {
    throw new AppError(401, 'Invalid email or password');
  }

  // The token proves who the user is on later requests. It is signed, not encrypted:
  // anyone can read the payload, so never put secrets in it.
  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });

  return {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
};
