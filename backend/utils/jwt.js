const jwt = require('jsonwebtoken');

const NODE_ENV = process.env.NODE_ENV || 'development';
const SECRET = process.env.JWT_SECRET;
if (NODE_ENV === 'production' && (!SECRET || Buffer.byteLength(SECRET) < 32)) {
  throw new Error('JWT_SECRET must be set to at least 32 bytes in production');
}
const SIGNING_SECRET = SECRET || 'dev-secret-change-me';
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

const sign = (payload) => jwt.sign(payload, SIGNING_SECRET, { expiresIn: EXPIRES_IN });
const signRefresh = (payload) => jwt.sign(payload, SIGNING_SECRET, { expiresIn: REFRESH_EXPIRES_IN });
const verify = (token) => jwt.verify(token, SIGNING_SECRET);

module.exports = { sign, signRefresh, verify };
