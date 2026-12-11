const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const getJwtSecret = () =>
  process.env.JWT_SECRET || 'rb_payment_management_jwt_secret_super_secure_key_2026';

const generateToken = (id, sessionId = null) => {
  const payload = sessionId ? { id, sid: String(sessionId) } : { id };
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: process.env.JWT_ACCESS_EXPIRES || '7d',
  });
};

const generateRefreshToken = () => crypto.randomBytes(48).toString('hex');

module.exports = generateToken;
module.exports.generateToken = generateToken;
module.exports.generateRefreshToken = generateRefreshToken;
module.exports.getJwtSecret = getJwtSecret;
