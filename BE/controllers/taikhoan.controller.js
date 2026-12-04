const Taikhoan = require('../models/taikhoan.model');
const { hashPassword, verifyPassword } = require('../common/password');
const {
  positiveInteger,
  pickFields,
  sendDbError,
  isValidEmail,
  isValidAccountPassword,
} = require('../common/controller-helpers');
const { revokeAccountTokens } = require('../middleware/auth');

const ALLOWED_ROLES = ['CUSTOMER', 'STAFF', 'ADMIN'];
const ALLOWED_STATUSES = ['ACTIVE', 'LOCKED'];

function normalizeAccountInput(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu tài khoản không hợp lệ'), { status: 400 });
  }
  const picked = pickFields(body, ['Email', 'VaiTro', 'TrangThai']);
  const payload = {};

  if (!partial || Object.hasOwn(picked, 'Email')) {
    const email = typeof picked.Email === 'string' ? picked.Email.trim() : '';
    if (!isValidEmail(email)) {
      throw Object.assign(new Error('Email tài khoản không hợp lệ'), { status: 400 });
    }
    payload.Email = email;
  }

  if (!partial || Object.hasOwn(picked, 'VaiTro')) {
    const role = picked.VaiTro ?? 'CUSTOMER';
    if (typeof role !== 'string' || !ALLOWED_ROLES.includes(role.toUpperCase())) {
      throw Object.assign(new Error('Vai trò tài khoản không hợp lệ'), { status: 400 });
    }
    payload.VaiTro = role.toUpperCase();
  }

  if (!partial || Object.hasOwn(picked, 'TrangThai')) {
    const status = picked.TrangThai ?? 'ACTIVE';
    if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status.toUpperCase())) {
      throw Object.assign(new Error('Trạng thái tài khoản không hợp lệ'), { status: 400 });
    }
    payload.TrangThai = status.toUpperCase();
  }

  if (partial && Object.keys(payload).length === 0) {
    throw Object.assign(new Error('Không có trường hợp lệ để cập nhật'), { status: 400 });
  }

  return payload;
}

const TaikhoanController = {

  changePassword: async (req, res) => {
    const id = Number(req.params.TaiKhoanID);
    const current = req.body?.MatKhauHienTai;
    const next = req.body?.MatKhauMoi;
    if (!Number.isInteger(id) || id < 1 || typeof current !== 'string' || !current || typeof next !== 'string') {
      return res.status(400).json({ message: 'Dữ liệu đổi mật khẩu không hợp lệ' });
    }
    if (!isValidAccountPassword(next, { strict: true })) {
      return res.status(400).json({ message: 'Mật khẩu mới cần 8-255 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt' });
    }
    if (current === next) return res.status(400).json({ message: 'Mật khẩu mới phải khác mật khẩu hiện tại' });
    Taikhoan.getPasswordById(id, async (error, rows) => {
      if (error) return res.status(500).json({ message: 'Không thể kiểm tra tài khoản' });
      try {
        const account = rows?.[0];
        if (!account) return res.status(404).json({ message: 'Không tìm thấy tài khoản' });
        if (account.TrangThai !== 'ACTIVE') return res.status(403).json({ message: 'Tài khoản không hoạt động' });
        if (!(await verifyPassword(current, account.MatKhau))) return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng' });
        const hashedNext = await hashPassword(next);
        Taikhoan.changePassword(id, hashedNext, (updateError, changed) => {
          if (updateError) return res.status(500).json({ message: 'Không thể đổi mật khẩu' });
          if (!changed) return res.status(409).json({ message: 'Tài khoản đã thay đổi, vui lòng thử lại' });
          revokeAccountTokens(id);
          res.json({ message: 'Mật khẩu đã được thay đổi.' });
        });
      } catch {
        return res.status(500).json({ message: 'Không thể đổi mật khẩu' });
      }
    });
  },

  getAll: (_req, res) => {
    Taikhoan.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu tài khoản');
      res.json(Array.isArray(result) ? result.map(({ MatKhau, ...account }) => account) : result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });

    Taikhoan.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu tài khoản');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      const { MatKhau, ...account } = result[0];
      res.json(account);
    });
  },

  create: async (req, res) => {
    let payload;
    try {
      payload = normalizeAccountInput(req.body, { partial: false });
      const rawPassword = req.body?.MatKhau;
      if (typeof rawPassword !== 'string' || rawPassword.length < 8 || rawPassword.length > 255) {
        return res.status(400).json({ message: 'Mật khẩu phải từ 8 đến 255 ký tự' });
      }
      payload.MatKhau = await hashPassword(rawPassword);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message || 'Dữ liệu tài khoản không hợp lệ' });
    }

    Taikhoan.insert(payload, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm tài khoản thất bại');

      res.status(201).json({
        message: 'Thêm dữ liệu thành công',
        data: result
      });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    if (Object.hasOwn(req.body || {}, 'MatKhau')) {
      return res.status(400).json({ message: 'Dùng endpoint change-password để đổi mật khẩu' });
    }

    let payload;
    try {
      payload = normalizeAccountInput(req.body, { partial: true });
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message || 'Dữ liệu tài khoản không hợp lệ' });
    }

    Taikhoan.update(payload, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật tài khoản thất bại');
      if (payload.TrangThai || payload.VaiTro) {
        revokeAccountTokens(id);
      }

      res.json({
        message: 'Cập nhật thành công',
        data: result
      });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });

    Taikhoan.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa tài khoản thất bại');
      revokeAccountTokens(id);

      res.json({
        message: 'Xóa thành công',
        data: result
      });
    });
  }

};

module.exports = TaikhoanController;
