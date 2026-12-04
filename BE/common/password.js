const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const isHash = value => /^\$2[aby]\$\d{2}\$/.test(String(value));
const hashPassword = password => bcrypt.hash(password, 12);
const sha256 = value => crypto.createHash('sha256').update(String(value)).digest();

const verifyLegacyPlaintext = (password, stored) => {
  if (process.env.DISABLE_LEGACY_PLAINTEXT_PASSWORD === 'true') {
    return false;
  }
  if (password == null || stored == null) {
    return false;
  }
  return crypto.timingSafeEqual(sha256(password), sha256(stored));
};

const verifyPassword = (password, stored) => isHash(stored)
  ? bcrypt.compare(password, stored)
  : Promise.resolve(verifyLegacyPlaintext(password, stored));

module.exports = { hashPassword, verifyPassword, isHash };
