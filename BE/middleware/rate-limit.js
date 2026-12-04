const DEFAULT_MAX_ENTRIES = 10000;

function defaultKey(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 20,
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

  function middleware(req, res, next) {
    const now = Date.now();
    pruneExpired(now);

    const key = String(keyGenerator(req) || 'unknown');
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(remaining));
    res.set('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ message, code: 'RATE_LIMITED' });
    }

    return next();
  }

  middleware.resetAll = () => hits.clear();
  return middleware;
}

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Quá nhiều lần đăng nhập thất bại hoặc liên tiếp. Vui lòng thử lại sau ít phút.',
});

const registerLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 15,
  message: 'Quá nhiều yêu cầu đăng ký từ địa chỉ này. Vui lòng thử lại sau.',
});

const aiAgentLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: req => (
    req.auth?.TaiKhoanID ? `user:${req.auth.TaiKhoanID}` : `ip:${defaultKey(req)}`
  ),
  message: 'Bạn gửi quá nhiều yêu cầu tới trợ lý AI. Vui lòng chờ một phút rồi thử lại.',
});

module.exports = {
  createRateLimiter,
  loginLimiter,
  registerLimiter,
  aiAgentLimiter,
};
