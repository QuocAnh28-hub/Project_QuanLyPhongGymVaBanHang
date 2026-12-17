const router = require('express').Router();
const db = require('../common/db');
const { verifyPassword, hashPassword, isHash, needsRehash } = require('../common/password');
const { signToken, publicAccount, requireAuth, revokeToken } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rate-limit');

async function login(req, res) {
  const email = req.body?.email?.trim().toLowerCase();
  const password = req.body?.password;
  if (!email || typeof password !== 'string' || !password || password.length > 1024) {
    return res.status(400).json({ message: 'Email và mật khẩu không hợp lệ.' });
  }
  try {
    const [rows] = await db.promise().query(
      'SELECT "TaiKhoanID", "Email", "MatKhau", "VaiTro", "TrangThai", "TokenVersion" FROM taikhoan WHERE "Email" = $1 LIMIT 1',
      [email],
    );
    const account = rows[0];
    if (!account || !(await verifyPassword(password, account.MatKhau))) {
      return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng.' });
    }
    if (account.TrangThai !== 'ACTIVE') {
      return res.status(403).json({ message: 'Tài khoản không hoạt động.' });
    }
    const allowedRoles = Array.isArray(req.requiredRoles)
      ? req.requiredRoles
      : req.requiredRole
        ? [req.requiredRole]
        : null;
    if (allowedRoles && !allowedRoles.includes(String(account.VaiTro).toUpperCase())) {
      return res.status(403).json({ message: 'Bạn không có quyền đăng nhập tại đây.' });
    }
    if (!isHash(account.MatKhau) || needsRehash(account.MatKhau)) {
      await db.promise().query(
        'UPDATE taikhoan SET "MatKhau" = $1 WHERE "TaiKhoanID" = $2 AND "MatKhau" = $3',
        [await hashPassword(password), account.TaiKhoanID, account.MatKhau],
      );
    }
    const token = signToken(account);
    res.set('Cache-Control', 'no-store').json({
      token,
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      account: publicAccount(account),
    });
  } catch (error) {
    res.status(error.status || 503).json({ message: error.message || 'Không thể đăng nhập.' });
  }
}

router.post('/login', loginLimiter, login);
router.get('/me', requireAuth, (req, res) => res.set('Cache-Control', 'no-store').json({ account: req.auth }));
router.post('/logout', requireAuth, (req, res) => {
  revokeToken(req.authToken, req.authExpiresAt);
  res.sendStatus(204);
});

module.exports = { router, login };
