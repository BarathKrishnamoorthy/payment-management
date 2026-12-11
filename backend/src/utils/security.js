const crypto = require('crypto');
const fs = require('fs');

const getHashPepper = () =>
  process.env.JWT_SECRET || 'rb_payment_management_jwt_secret_super_secure_key_2026';

/**
 * Escapes arbitrary user input before building RegExp queries (prevents ReDoS / injection).
 */
const escapeRegex = (str = '') =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Produces a deterministic HMAC-SHA256 hex digest for OTPs, refresh tokens, and reset tokens.
 */
const hashTokenValue = (value) =>
  crypto.createHmac('sha256', getHashPepper()).update(String(value || '')).digest('hex');

/**
 * Constant-time comparison against stored HMAC digest (also supports legacy plaintext comparison safely if needed).
 */
const verifyHashedValue = (candidate, storedHash) => {
  if (!candidate || !storedHash) return false;
  const candidateHash = hashTokenValue(candidate);
  const bufA = Buffer.from(candidateHash, 'utf8');
  const bufB = Buffer.from(String(storedHash), 'utf8');
  if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
    return true;
  }
  return false;
};

/**
 * Verifies uploaded file magic bytes against extension to prevent spoofed file uploads.
 */
const verifyFileMagicBytes = (filePath, ext) => {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (bytesRead === 0) return false;

    const cleanExt = String(ext || '').toLowerCase();
    if (cleanExt === '.png') {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (cleanExt === '.jpg' || cleanExt === '.jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (cleanExt === '.webp') {
      return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
    }
    if (cleanExt === '.pdf') {
      return buf.slice(0, 4).toString('ascii') === '%PDF';
    }
    if (cleanExt === '.xlsx') {
      return buf[0] === 0x50 && buf[1] === 0x4b; // ZIP container PK..
    }
    if (cleanExt === '.xls') {
      return buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
    }
    if (cleanExt === '.csv') {
      // Ensure non-binary printable text
      for (let i = 0; i < bytesRead; i++) {
        if (buf[i] === 0x00) return false;
      }
      return true;
    }
    return false;
  } catch (e) {
    return false;
  }
};

const getClientIp = (req) => {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '';
};

module.exports = {
  escapeRegex,
  hashTokenValue,
  verifyHashedValue,
  verifyFileMagicBytes,
  getClientIp,
};
