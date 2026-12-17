const { getBinding } = require('../common/runtime-env');

const DEFAULT_MAX_ENTRIES = 10000;

function defaultKey(req) {
  const cfIp = typeof req.get === 'function' ? req.get('cf-connecting-ip') : req.headers?.['cf-connecting-ip'];
  if (cfIp && String(cfIp).trim()) return String(cfIp).trim();
  const forwarded = typeof req.get === 'function' ? req.get('x-forwarded-for') : req.headers?.['x-forwarded-for'];
  if (forwarded && String(forwarded).trim()) return String(forwarded).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 20,
  prefix = 'rl',
  keyGenerator = defaultKey,
  message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau.',
} = {}) {
  const hits = new Map();

  function pruneExpired(now) {
    if (hits.size < 1000) return;
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
    while (hits.size > DEFAULT_MAX_ENTRIES) {
      hits.delete(hits.keys().next().value);
    }
  }

  function applyResult(res, next, count, resetAt, now) {
    const remaining = Math.max(0, max - count);
    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(remaining));
    res.set('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));

    if (count > max) {
      const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ message, code: 'RATE_LIMITED' });
    }
    return next();
  }

  function middleware(req, res, next) {
    const now = Date.now();
    const key = String(keyGenerator(req) || 'unknown');
    const kv = getBinding('RATE_LIMIT_KV') || getBinding('AUTH_KV');

    if (kv && typeof kv.get === 'function' && typeof kv.put === 'function') {
      const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
      const bucket = Math.floor(now / windowMs);
      const resetAt = (bucket + 1) * windowMs;
      const kvKey = `${prefix}:${bucket}:${key}`;
      const ttl = Math.max(60, windowSec * 2);

      kv.get(kvKey)
        .then(async (raw) => {
          const nextCount = Number(raw || 0) + 1;
          await kv.put(kvKey, String(nextCount), { expirationTtl: ttl });
          return applyResult(res, next, nextCount, resetAt, now);
        })
        .catch(() => next());
      return;
    }

    pruneExpired(now);
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    return applyResult(res, next, entry.count, entry.resetAt, now);
  }

  middleware.resetAll = () => hits.clear();
  return middleware;
}

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  prefix: 'rl-login',
  message: 'Quá nhiều lần đăng nhập thất bại hoặc liên tiếp. Vui lòng thử lại sau ít phút.',
});

const registerLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 15,
  prefix: 'rl-register',
  message: 'Quá nhiều yêu cầu đăng ký từ địa chỉ này. Vui lòng thử lại sau.',
});

const aiAgentLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  prefix: 'rl-ai',
  keyGenerator: req => (req.auth?.TaiKhoanID ? `user:${req.auth.TaiKhoanID}` : `ip:${defaultKey(req)}`),
  message: 'Bạn gửi quá nhiều yêu cầu tới trợ lý AI. Vui lòng chờ một phút rồi thử lại.',
});

module.exports = {
  createRateLimiter,
  loginLimiter,
  registerLimiter,
  aiAgentLimiter,
};
