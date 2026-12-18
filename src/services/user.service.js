const bcrypt = require('bcryptjs');
const userModel = require('../models/user.model');
const AppError = require('../utils/AppError');

const ROLES = ['ADMIN', 'OPERATOR'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

async function getOrThrow(id) {
  const user = await userModel.findById(id);
  if (!user) throw new AppError(404, 'User not found');
  return user;
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
}

function checkRole(role) {
  if (!ROLES.includes(role)) throw new AppError(400, `Role must be one of: ${ROLES.join(', ')}`);
}

exports.list = (role) => {
  if (role) checkRole(role);
  return userModel.findAll(role);
};

exports.get = getOrThrow;

exports.create = async ({ name, email, password, role = 'OPERATOR', phone }) => {
  if (!name || !String(name).trim()) throw new AppError(400, 'Name is required');
  if (!EMAIL_PATTERN.test(email || '')) throw new AppError(400, 'A valid email is required');
  checkPassword(password);
  checkRole(role);

  const normalizedEmail = email.trim().toLowerCase();
  if (await userModel.findByEmail(normalizedEmail)) {
    throw new AppError(409, 'Email is already registered');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const id = await userModel.create({
    name: String(name).trim(),
    email: normalizedEmail,
    passwordHash,
    role,
    phone,
  });
  return getOrThrow(id);
};

exports.update = async (id, body, currentUser) => {
  await getOrThrow(id);
  const fields = {};

  if (body.name !== undefined) {
    if (!String(body.name).trim()) throw new AppError(400, 'Name cannot be empty');
    fields.name = String(body.name).trim();
  }
  if (body.phone !== undefined) fields.phone = body.phone || null;
  if (body.role !== undefined) {
    checkRole(body.role);
    fields.role = body.role;
  }
  if (body.is_active !== undefined) fields.is_active = body.is_active ? 1 : 0;
  if (body.password !== undefined) {
    checkPassword(body.password);
    fields.password_hash = await bcrypt.hash(body.password, 10);
  }

  // Stop an admin from locking themselves out.
  if (id === currentUser.id && (fields.is_active === 0 || (fields.role && fields.role !== 'ADMIN'))) {
    throw new AppError(400, 'You cannot deactivate or demote your own account');
  }
  if (Object.keys(fields).length === 0) {
    throw new AppError(400, 'No valid fields to update');
  }

  await userModel.update(id, fields);
  return getOrThrow(id);
};
