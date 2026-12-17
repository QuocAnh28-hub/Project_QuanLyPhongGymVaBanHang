const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const db = require('../common/db');
const { getEnvVar, getBinding, scheduleBackground } = require('../common/runtime-env');

let instanceId = null;
const getInstanceId = () => {
  if (!instanceId) instanceId = crypto.randomUUID();
  return instanceId;
};
let tokenSequence = 0;
const revokedTokens = new Map();
const accountCutoffs = new Map();
const MAX_REVOKED_ENTRIES = 10000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const secret = () => {
  const value = getEnvVar('AUTH_TOKEN_SECRET');
  if (!value) throw Object.assign(new Error('Thiếu cấu hình AUTH_TOKEN_SECRET.'), { status: 500 });
  return value;
};
const publicAccount = ({ TaiKhoanID, Email, VaiTro }) => ({ TaiKhoanID, Email, VaiTro: String(VaiTro).toUpperCase() });
const hashToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');

function getAuthKv() {
  return getBinding('AUTH_KV');
}

function isPersistentDbConfigured() {
  return Boolean(getBinding('HYPERDRIVE') || getEnvVar('SUPABASE_DB_URL') || getEnvVar('DATABASE_URL'));
}

function pruneRevocations(now = Date.now()) {
  if (revokedTokens.size > 2000) {
    for (const [hash, expMs] of revokedTokens.entries()) {
      if (expMs <= now) revokedTokens.delete(hash);
    }
    while (revokedTokens.size > MAX_REVOKED_ENTRIES) {
      revokedTokens.delete(revokedTokens.keys().next().value);
    }
  }
  if (accountCutoffs.size > 2000) {
    for (const [accountId, cutoff] of accountCutoffs.entries()) {
      if (cutoff.cutoffMs + TOKEN_TTL_MS + 60 * 60 * 1000 <= now) {
        accountCutoffs.delete(accountId);
      }
    }
    while (accountCutoffs.size > MAX_REVOKED_ENTRIES) {
      accountCutoffs.delete(accountCutoffs.keys().next().value);
    }
  }
}

const signToken = account => {
  const seq = ++tokenSequence;
  const tv = Number(account.TokenVersion);
  return jwt.sign(
    {
      sub: String(account.TaiKhoanID),
      jti: crypto.randomUUID(),
      instance: getInstanceId(),
      seq,
      ...(Number.isInteger(tv) && tv > 0 ? { tv } : {}),
    },
    secret(),
    { algorithm: 'HS256', expiresIn: '12h' }
  );
};

function revokeToken(token, expiresAtMs = null) {
  if (!token || typeof token !== 'string') return;
  pruneRevocations();
  let expMs = Number(expiresAtMs);
  const decoded = jwt.decode(token);
  if (!Number.isFinite(expMs) || expMs <= 0) {
    expMs = decoded?.exp ? decoded.exp * 1000 : Date.now() + TOKEN_TTL_MS;
  }
  const tokenHash = hashToken(token);
  revokedTokens.set(tokenHash, expMs);

  const ttlSeconds = Math.max(60, Math.ceil((expMs - Date.now()) / 1000));
  const kv = getAuthKv();
  if (kv) {
    scheduleBackground(kv.put(`revoked:${tokenHash}`, '1', { expirationTtl: ttlSeconds }));
  }
  if (isPersistentDbConfigured() && typeof db.promise === 'function') {
    const subId = Number(decoded?.sub);
    scheduleBackground(
      db.promise().query(
        `INSERT INTO revoked_tokens ("TokenHash", "TaiKhoanID", "ExpiresAt")
         VALUES ($1, $2, TO_TIMESTAMP($3 / 1000.0))
         ON CONFLICT ("TokenHash") DO NOTHING`,
        [tokenHash, Number.isInteger(subId) && subId > 0 ? subId : null, expMs],
      ),
    );
  }
}

function revokeAccountTokens(accountId) {
  const id = Number(accountId);
  if (!Number.isInteger(id) || id < 1) return;
  pruneRevocations();
  const cutoffMs = Date.now();
  accountCutoffs.set(id, { seq: tokenSequence, cutoffMs });

  const kv = getAuthKv();
  if (kv) {
    const ttlSeconds = Math.max(60, Math.ceil((TOKEN_TTL_MS + 60 * 60 * 1000) / 1000));
    scheduleBackground(kv.put(`cutoff:${id}`, String(cutoffMs), { expirationTtl: ttlSeconds }));
  }
}

function isTokenRevoked(token, payload) {
  const now = Date.now();
  const tokenHash = hashToken(token);
  const revokedUntil = revokedTokens.get(tokenHash);
  if (revokedUntil) {
    if (revokedUntil > now) return true;
    revokedTokens.delete(tokenHash);
  }
  const cutoff = accountCutoffs.get(Number(payload?.sub));
  if (cutoff) {
    if (payload?.instance && payload.instance === getInstanceId() && typeof payload?.seq === 'number') {
      if (payload.seq <= cutoff.seq) return true;
    } else if (typeof payload?.iat === 'number' && payload.iat * 1000 <= cutoff.cutoffMs) {
      return true;
    }
  }
  return false;
}

async function isTokenRevokedDistributed(token, payload) {
  if (isTokenRevoked(token, payload)) return true;
  const kv = getAuthKv();
  const tokenHash = hashToken(token);
  if (kv) {
    const [revokedFlag, cutoffRaw] = await Promise.all([
      kv.get(`revoked:${tokenHash}`),
      payload?.sub ? kv.get(`cutoff:${Number(payload.sub)}`) : Promise.resolve(null),
    ]);
    if (revokedFlag) return true;
    const cutoffMs = Number(cutoffRaw);
    if (Number.isFinite(cutoffMs) && cutoffMs > 0 && typeof payload?.iat === 'number' && payload.iat * 1000 <= cutoffMs) {
      return true;
    }
    return false;
  }
  if (isPersistentDbConfigured() && typeof db.promise === 'function') {
    try {
      const [rows] = await db.promise().query(
        'SELECT 1 FROM revoked_tokens WHERE "TokenHash" = $1 AND "ExpiresAt" > NOW() LIMIT 1',
        [tokenHash],
      );
      if (rows?.length) return true;
    } catch {
      // Ignore if database check is skipped or table unavailable in test environments.
    }
  }
  return false;
}

function requireAuth(req, res, next) {
  const token = req.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ message: 'Yêu cầu đăng nhập.' });
  let payload;
  try {
    payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
  } catch (error) {
    return res.status(error.status || 401).json({ message: error.status ? error.message : 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
  }

  isTokenRevokedDistributed(token, payload)
    .then((revoked) => {
      if (revoked) {
        return res.status(401).json({ message: 'Phiên đăng nhập đã bị thu hồi.' });
      }
      db.query(
        'SELECT "TaiKhoanID", "Email", "VaiTro", "TrangThai", "TokenVersion" FROM taikhoan WHERE "TaiKhoanID" = $1 LIMIT 1',
        [payload.sub],
        (error, rows) => {
          if (error) return next(Object.assign(error, { status: 503 }));
          const account = rows?.[0];
          if (!account) return res.status(401).json({ message: 'Tài khoản không còn tồn tại.' });
          if (account.TrangThai !== 'ACTIVE') return res.status(403).json({ message: 'Tài khoản không hoạt động.' });
          if (
            payload?.tv !== undefined &&
            account.TokenVersion !== undefined &&
            Number(account.TokenVersion) > Number(payload.tv)
          ) {
            return res.status(401).json({ message: 'Phiên đăng nhập đã bị thu hồi.' });
          }
          req.auth = publicAccount(account);
          req.authToken = token;
          req.authExpiresAt = payload.exp * 1000;
          next();
        },
      );
    })
    .catch((err) => next(Object.assign(err, { status: 503 })));
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.auth?.VaiTro) ? next() : res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này.' });

const requireSelfOrRole = (param, ...roles) => (req, res, next) =>
  roles.includes(req.auth?.VaiTro) || Number(req.params[param]) === Number(req.auth?.TaiKhoanID)
    ? next()
    : res.status(403).json({ message: 'Không được truy cập dữ liệu của tài khoản khác.' });

module.exports = {
  secret,
  signToken,
  publicAccount,
  requireAuth,
  requireRole,
  requireSelfOrRole,
  revokeToken,
  revokeAccountTokens,
  isTokenRevokedDistributed,
};
