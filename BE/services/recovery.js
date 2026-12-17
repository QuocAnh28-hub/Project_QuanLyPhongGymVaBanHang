const { randomInt, randomBytes, createHash, timingSafeEqual } = require('node:crypto');
const { isValidEmail, isValidAccountPassword } = require('../common/controller-helpers');
const { getBinding } = require('../common/runtime-env');

const hash = (value) => createHash('sha256').update(value).digest();
const fail = (status, message) => Object.assign(new Error(message), { status });

// Single-process Map store for local Node/unit tests; automatically uses Cloudflare KV when bound.
function createRecoveryService({
  findAccount,
  updatePassword,
  sendCode,
  now = Date.now,
  getKv = () => getBinding('RECOVERY_KV') || getBinding('AUTH_KV'),
}) {
  const sessions = new Map();
  const limits = new Map();

  function clean() {
    for (const [key, value] of sessions) if (value.expires <= now() && !value.busy) sessions.delete(key);
    for (const [key, value] of limits) if (value.expires <= now()) limits.delete(key);
  }

  function limitSync(key, max, duration) {
    const entry = limits.get(key) || { count: 0, expires: now() + duration };
    if (entry.count >= max) throw fail(429, 'Bạn thao tác quá nhiều lần. Vui lòng chờ rồi thử lại.');
    entry.count += 1;
    limits.set(key, entry);
  }

  async function limitKv(kv, key, max, durationMs) {
    const kvKey = `recovery:rl:${key}`;
    const current = Number((await kv.get(kvKey)) || 0);
    if (current >= max) {
      throw fail(429, 'Bạn thao tác quá nhiều lần. Vui lòng chờ rồi thử lại.');
    }
    const ttl = Math.max(60, Math.ceil(durationMs / 1000));
    await kv.put(kvKey, String(current + 1), { expirationTtl: ttl });
  }

  function normalize(email) {
    if (!isValidEmail(email)) {
      throw fail(400, 'Email không hợp lệ.');
    }
    return email.trim().toLowerCase();
  }

  async function getKvSession(kv, email) {
    const raw = await kv.get(`recovery:session:${email}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.expires <= now()) {
        await kv.delete(`recovery:session:${email}`);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async function putKvSession(kv, email, entry, ttlMs) {
    const serializable = {
      accountId: entry.accountId,
      digestHex: entry.digest ? entry.digest.toString('hex') : entry.digestHex || null,
      tokenHex: entry.token ? entry.token.toString('hex') : entry.tokenHex || null,
      attempts: entry.attempts || 0,
      expires: entry.expires,
      busy: Boolean(entry.busy),
    };
    await kv.put(`recovery:session:${email}`, JSON.stringify(serializable), {
      expirationTtl: Math.max(60, Math.ceil(ttlMs / 1000)),
    });
  }

  function verifyEntry(entry, code, onUpdate) {
    if (!entry || entry.busy || entry.tokenHex || entry.token || entry.attempts >= 5) {
      throw fail(400, 'Mã đã hết hạn hoặc không hợp lệ. Hãy yêu cầu mã mới.');
    }
    entry.attempts += 1;
    const digest = entry.digest || (entry.digestHex ? Buffer.from(entry.digestHex, 'hex') : null);
    if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !digest || !timingSafeEqual(hash(code), digest)) {
      onUpdate(entry);
      throw fail(400, 'Mã xác nhận không đúng. Bạn có tối đa 5 lần thử.');
    }
    const resetToken = randomBytes(32).toString('hex');
    entry.token = hash(resetToken);
    entry.tokenHex = entry.token.toString('hex');
    entry.expires = now() + 300000;
    delete entry.digest;
    delete entry.digestHex;
    onUpdate(entry);
    return { resetToken, expiresIn: 300 };
  }

  return {
    async request(email, ip) {
      email = normalize(email);
      const kv = typeof getKv === 'function' ? getKv() : null;

      if (kv) {
        await limitKv(kv, `ip:${ip}`, 20, 3600000);
        await limitKv(kv, `email:${email}`, 5, 3600000);
        await limitKv(kv, `cooldown:${email}`, 1, 60000);
        const previous = await getKvSession(kv, email);
        if (previous?.busy) throw fail(429, 'Yêu cầu đang được xử lý.');
        const account = await findAccount(email);
        if (account) {
          const code = String(randomInt(0, 1000000)).padStart(6, '0');
          const entry = {
            accountId: account.TaiKhoanID,
            digest: hash(code),
            attempts: 0,
            expires: now() + 120000,
            busy: true,
          };
          await putKvSession(kv, email, entry, 120000);
          try {
            await sendCode(email, code);
            entry.expires = now() + 120000;
            entry.busy = false;
            await putKvSession(kv, email, entry, 120000);
          } catch (error) {
            const errCode = typeof error.code === 'string' && /^[A-Z_]+$/.test(error.code) ? error.code : 'MAIL_ERROR';
            console.error('[Recovery mail]', errCode, Number(error.responseCode) || '');
            await kv.delete(`recovery:session:${email}`);
            throw fail(503, 'Không gửi được email xác nhận. Vui lòng thử lại sau hoặc liên hệ phòng gym.');
          }
        }
        return {
          message: 'Nếu email thuộc tài khoản hội viên đang hoạt động, mã xác nhận sẽ được gửi đến hộp thư.',
          expiresIn: 120,
          retryAfter: 60,
        };
      }

      clean();
      if (limits.size > 10000 || sessions.size > 5000) throw fail(503, 'Máy chủ đang bận. Vui lòng thử lại sau.');
      limitSync(`ip:${ip}`, 20, 3600000);
      limitSync(`email:${email}`, 5, 3600000);
      limitSync(`cooldown:${email}`, 1, 60000);
      const previous = sessions.get(email);
      if (previous?.busy) throw fail(429, 'Yêu cầu đang được xử lý.');
      const account = await findAccount(email);
      if (account) {
        const code = String(randomInt(0, 1000000)).padStart(6, '0');
        const entry = { accountId: account.TaiKhoanID, digest: hash(code), attempts: 0, expires: now() + 120000, busy: true };
        sessions.set(email, entry);
        try {
          await sendCode(email, code);
          entry.expires = now() + 120000;
          entry.busy = false;
        } catch (error) {
          const codeName = typeof error.code === 'string' && /^[A-Z_]+$/.test(error.code) ? error.code : 'MAIL_ERROR';
          if (codeName === 'MAIL_NOT_CONFIGURED' || codeName === 'SMTP_NOT_CONFIGURED') {
            console.error('[Recovery mail] Thiếu cấu hình email trong BE/.env (RESEND_API_KEY / BREVO_API_KEY hoặc SMTP_HOST).');
          } else {
            console.error('[Recovery mail]', codeName, Number(error.responseCode) || '');
          }
          sessions.delete(email);
          throw fail(503, 'Không gửi được email xác nhận. Vui lòng thử lại sau hoặc liên hệ phòng gym.');
        }
      }
      return { message: 'Nếu email thuộc tài khoản hội viên đang hoạt động, mã xác nhận sẽ được gửi đến hộp thư.', expiresIn: 120, retryAfter: 60 };
    },

    verify(email, code, ip) {
      email = normalize(email);
      const kv = typeof getKv === 'function' ? getKv() : null;
      if (kv) {
        return (async () => {
          await limitKv(kv, `verify:${ip}`, 60, 600000);
          const entry = await getKvSession(kv, email);
          let pendingWrite = Promise.resolve();
          try {
            const out = verifyEntry(entry, code, (updated) => {
              pendingWrite = putKvSession(kv, email, updated, Math.max(60000, updated.expires - now()));
            });
            await pendingWrite;
            return out;
          } catch (err) {
            await pendingWrite;
            throw err;
          }
        })();
      }

      clean();
      limitSync(`verify:${ip}`, 60, 600000);
      const entry = sessions.get(email);
      return verifyEntry(entry, code, () => {});
    },

    async reset(email, token, password) {
      email = normalize(email);
      if (!isValidAccountPassword(password)) {
        throw fail(400, 'Mật khẩu cần 8–255 ký tự, gồm chữ và số.');
      }
      const kv = typeof getKv === 'function' ? getKv() : null;
      if (kv) {
        const entry = await getKvSession(kv, email);
        const storedToken = entry?.tokenHex ? Buffer.from(entry.tokenHex, 'hex') : null;
        if (!storedToken || entry.busy || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(hash(token), storedToken)) {
          throw fail(400, 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
        }
        entry.busy = true;
        await putKvSession(kv, email, entry, 300000);
        try {
          const changed = await updatePassword(entry.accountId, password);
          if (!changed) throw fail(400, 'Tài khoản không còn được phép khôi phục mật khẩu.');
          await kv.delete(`recovery:session:${email}`);
          return { message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập.' };
        } finally {
          if (await getKvSession(kv, email)) {
            entry.busy = false;
            await putKvSession(kv, email, entry, 300000);
          }
        }
      }

      clean();
      const entry = sessions.get(email);
      if (!entry?.token || entry.busy || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(hash(token), entry.token)) {
        throw fail(400, 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
      }
      entry.busy = true;
      try {
        const changed = await updatePassword(entry.accountId, password);
        if (!changed) throw fail(400, 'Tài khoản không còn được phép khôi phục mật khẩu.');
        sessions.delete(email);
        return { message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập.' };
      } finally {
        entry.busy = false;
      }
    },
  };
}

module.exports = { createRecoveryService };
