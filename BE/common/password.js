const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { getEnvVar, isWorkerRuntime } = require('./runtime-env');

const PBKDF2_PREFIX = '$pbkdf2-sha256$';
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEYLEN = 32;

const isBcryptHash = (value) => /^\$2[aby]\$\d{2}\$/.test(String(value));
const isPbkdf2Hash = (value) => String(value || '').startsWith(PBKDF2_PREFIX);
const isHash = (value) => isBcryptHash(value) || isPbkdf2Hash(value);
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest();

function resolvePasswordDriver() {
  const configured = String(getEnvVar('PASSWORD_HASH_DRIVER') || '').trim().toLowerCase();
  if (configured === 'pbkdf2' || configured === 'bcrypt') return configured;
  return isWorkerRuntime() ? 'pbkdf2' : 'bcrypt';
}

async function derivePbkdf2(password, saltBuffer, iterations = PBKDF2_ITERATIONS) {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const keyMaterial = await subtle.importKey(
      'raw',
      new TextEncoder().encode(String(password)),
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    );
    const derived = await subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBuffer, iterations, hash: 'SHA-256' },
      keyMaterial,
      PBKDF2_KEYLEN * 8,
    );
    return Buffer.from(derived);
  }
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(String(password), saltBuffer, iterations, PBKDF2_KEYLEN, 'sha256', (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

async function hashPbkdf2(password) {
  const salt = crypto.randomBytes(16);
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}${PBKDF2_ITERATIONS}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

async function verifyPbkdf2(password, stored) {
  const rest = String(stored).slice(PBKDF2_PREFIX.length);
  const parts = rest.split('$');
  if (parts.length !== 3) return false;
  const iterations = Number(parts[0]);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 500000) return false;
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  if (!salt.length || expected.length !== PBKDF2_KEYLEN) return false;
  const actual = await derivePbkdf2(password, salt, iterations);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

const hashPassword = async (password) => {
  if (resolvePasswordDriver() === 'pbkdf2') {
    return hashPbkdf2(password);
  }
  return bcrypt.hash(password, 12);
};

const needsRehash = (stored) => {
  if (!isHash(stored)) return true;
  return resolvePasswordDriver() === 'pbkdf2' && isBcryptHash(stored);
};

const verifyLegacyPlaintext = (password, stored) => {
  if (getEnvVar('DISABLE_LEGACY_PLAINTEXT_PASSWORD') === 'true') {
    return false;
  }
  if (password == null || stored == null) {
    return false;
  }
  return crypto.timingSafeEqual(sha256(password), sha256(stored));
};

const verifyPassword = (password, stored) => {
  if (isPbkdf2Hash(stored)) {
    return verifyPbkdf2(password, stored);
  }
  if (isBcryptHash(stored)) {
    return bcrypt.compare(password, stored);
  }
  return Promise.resolve(verifyLegacyPlaintext(password, stored));
};

module.exports = {
  hashPassword,
  hashPbkdf2,
  verifyPbkdf2,
  verifyPassword,
  isHash,
  needsRehash,
  resolvePasswordDriver,
};
