const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../common/db');

const INSTANCE_ID = crypto.randomUUID();
let tokenSequence = 0;
const revokedTokens = new Map();
const accountCutoffs = new Map();
const MAX_REVOKED_ENTRIES = 10000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const secret = () => {
  if (!process.env.AUTH_TOKEN_SECRET) throw Object.assign(new Error('Thiếu cấu hình AUTH_TOKEN_SECRET.'), { status: 500 });
  return process.env.AUTH_TOKEN_SECRET;
};
const publicAccount = ({ TaiKhoanID, Email, VaiTro }) => ({ TaiKhoanID, Email, VaiTro: String(VaiTro).toUpperCase() });
const hashToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');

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
  return jwt.sign(
    { sub: String(account.TaiKhoanID), jti: crypto.randomUUID(), instance: INSTANCE_ID, seq },
    secret(),
    { algorithm: 'HS256', expiresIn: '12h' }
  );
};

function revokeToken(token, expiresAtMs = null) {
  if (!token || typeof token !== 'string') return;
  pruneRevocations();
  let expMs = Number(expiresAtMs);
  if (!Number.isFinite(expMs) || expMs <= 0) {
    const decoded = jwt.decode(token);
    expMs = decoded?.exp ? decoded.exp * 1000 : Date.now() + TOKEN_TTL_MS;
  }
  revokedTokens.set(hashToken(token), expMs);
}

function revokeAccountTokens(accountId) {
  const id = Number(accountId);
  if (!Number.isInteger(id) || id < 1) return;
  pruneRevocations();
  accountCutoffs.set(id, { seq: tokenSequence, cutoffMs: Date.now() });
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
    if (payload?.instance === INSTANCE_ID && typeof payload?.seq === 'number') {
      if (payload.seq <= cutoff.seq) return true;
    } else if (typeof payload?.iat === 'number' && payload.iat * 1000 <= cutoff.cutoffMs) {
      return true;
    }
  }
  return false;
}

function requireAuth(req, res, next) {
  const token = req.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ message: 'Yêu cầu đăng nhập.' });
  let payload;
  try { payload = jwt.verify(token, secret(), { algorithms: ['HS256'] }); }
  catch (error) { return res.status(error.status || 401).json({ message: error.status ? error.message : 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' }); }
  if (isTokenRevoked(token, payload)) {
    return res.status(401).json({ message: 'Phiên đăng nhập đã bị thu hồi.' });
  }
  db.query('SELECT TaiKhoanID, Email, VaiTro, TrangThai FROM taikhoan WHERE TaiKhoanID = ? LIMIT 1', [payload.sub], (error, rows) => {
    if (error) return next(Object.assign(error, { status: 503 }));
    const account = rows?.[0];
    if (!account) return res.status(401).json({ message: 'Tài khoản không còn tồn tại.' });
    if (account.TrangThai !== 'ACTIVE') return res.status(403).json({ message: 'Tài khoản không hoạt động.' });
    req.auth = publicAccount(account);
    req.authToken = token;
    req.authExpiresAt = payload.exp * 1000;
    next();
  });
}
const requireRole = (...roles) => (req, res, next) => roles.includes(req.auth?.VaiTro)
  ? next() : res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này.' });
const requireSelfOrRole = (param, ...roles) => (req, res, next) =>
  roles.includes(req.auth?.VaiTro) || Number(req.params[param]) === Number(req.auth?.TaiKhoanID)
    ? next() : res.status(403).json({ message: 'Không được truy cập dữ liệu của tài khoản khác.' });

module.exports = {
  secret,
  signToken,
  publicAccount,
  requireAuth,
  requireRole,
  requireSelfOrRole,
  revokeToken,
  revokeAccountTokens,
};
