const db = require('../common/db');
const Hoivien = require('../models/hoivien.model');
const { validateImagePath } = require('../common/image-url');
const { positiveInteger, isValidYmdDate, isValidEmail, sendDbError } = require('../common/controller-helpers');

function invalidateFaceVector(hoiVienId) {
  if (!hoiVienId) return;
  db.query('DELETE FROM hoivienkhuonmat WHERE "HoiVienID" = $1', [hoiVienId], () => {});
}

const editableByAccount = ['HoTen', 'NgaySinh', 'GioiTinh', 'SoDienThoai', 'DiaChi', 'AnhDaiDien', 'ChieuCao', 'CanNang', 'MucTieuTheHinh'];
const editableByAdmin = [...editableByAccount, 'Email', 'TrangThai'];

function validateMemberPatch(body, allowedKeys) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu hồ sơ không hợp lệ.'), { status: 400 });
  }
  const fields = Object.fromEntries(allowedKeys.filter((key) => Object.hasOwn(body, key)).map((key) => [key, body[key]]));
  if (!Object.keys(fields).length) {
    throw Object.assign(new Error('Không có trường hồ sơ hợp lệ.'), { status: 400 });
  }
  if (fields.HoTen !== undefined && (typeof fields.HoTen !== 'string' || !fields.HoTen.trim() || fields.HoTen.trim().length > 100)) {
    throw Object.assign(new Error('Họ tên không hợp lệ.'), { status: 400 });
  }
  if (fields.HoTen !== undefined) fields.HoTen = fields.HoTen.trim();
  if (fields.GioiTinh !== undefined && fields.GioiTinh !== null && !['NAM', 'NU', 'KHAC'].includes(fields.GioiTinh)) {
    throw Object.assign(new Error('Giới tính không hợp lệ.'), { status: 400 });
  }
  if (fields.NgaySinh !== undefined && fields.NgaySinh !== null && !isValidYmdDate(fields.NgaySinh)) {
    throw Object.assign(new Error('Ngày sinh không hợp lệ.'), { status: 400 });
  }
  if (fields.SoDienThoai !== undefined && fields.SoDienThoai !== null && (typeof fields.SoDienThoai !== 'string' || !/^0\d{9,10}$/.test(fields.SoDienThoai))) {
    throw Object.assign(new Error('Số điện thoại không hợp lệ.'), { status: 400 });
  }
  if (fields.Email !== undefined && fields.Email !== null && !isValidEmail(fields.Email)) {
    throw Object.assign(new Error('Email không hợp lệ.'), { status: 400 });
  }
  if (fields.Email) fields.Email = fields.Email.trim().toLowerCase();
  if (fields.TrangThai !== undefined && !['ACTIVE', 'INACTIVE', 'BLOCKED'].includes(fields.TrangThai)) {
    throw Object.assign(new Error('Trạng thái hội viên không hợp lệ.'), { status: 400 });
  }
  for (const key of ['ChieuCao', 'CanNang']) {
    if (fields[key] !== undefined && fields[key] !== null && (!Number.isFinite(Number(fields[key])) || Number(fields[key]) <= 0 || Number(fields[key]) > 999)) {
      throw Object.assign(new Error(`${key} không hợp lệ.`), { status: 400 });
    }
  }
  for (const key of ['DiaChi', 'MucTieuTheHinh']) {
    if (fields[key] !== undefined && fields[key] !== null && (typeof fields[key] !== 'string' || fields[key].length > 255)) {
      throw Object.assign(new Error(`${key} không hợp lệ.`), { status: 400 });
    }
  }
  if (Object.hasOwn(fields, 'AnhDaiDien')) {
    fields.AnhDaiDien = validateImagePath(fields.AnhDaiDien, { allowedFolders: ['members'] });
  }
  return fields;
}

const HoivienController = {
  getByAccount: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    Hoivien.getProfileByAccount(id, (err, row) => {
      if (err) return sendDbError(res, err, 'Không thể tải hồ sơ');
      if (!row) return res.status(404).json({ message: 'Không tìm thấy hồ sơ hội viên' });
      res.json(row);
    });
  },

  updateByAccount: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    let fields;
    try {
      fields = validateMemberPatch(req.body, editableByAccount);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Hoivien.updateProfileByAccount(id, fields, (err, row) => {
      if (err) return sendDbError(res, err, 'Không thể cập nhật hồ sơ');
      if (!row) return res.status(404).json({ message: 'Không tìm thấy hồ sơ hội viên' });
      if (Object.hasOwn(fields, 'AnhDaiDien')) invalidateFaceVector(row.HoiVienID);
      res.json(row);
    });
  },

  getAll: (_req, res) => {
    Hoivien.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu hội viên');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.HoiVienID);
    if (!id) return res.status(400).json({ message: 'HoiVienID không hợp lệ' });
    Hoivien.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu hội viên');
      if (!result || result.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy dữ liệu' });
      }
      res.json(result[0]);
    });
  },

  getRelated: async (req, res) => {
    const id = positiveInteger(req.params.HoiVienID);
    if (!id) return res.status(400).json({ message: 'HoiVienID không hợp lệ' });
    try {
      const related = await Hoivien.getRelatedById(id);
      if (!related) return res.status(404).json({ message: 'Không tìm thấy hội viên' });
      res.json(related);
    } catch (err) {
      return sendDbError(res, err, 'Lỗi khi lấy dữ liệu liên quan hội viên');
    }
  },

  create: (req, res) => {
    const TaiKhoanID = positiveInteger(req.body?.TaiKhoanID);
    if (!TaiKhoanID) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    let fields;
    try {
      fields = validateMemberPatch(req.body, editableByAdmin);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    if (!fields.HoTen) return res.status(400).json({ message: 'Vui lòng nhập họ tên hội viên.' });
    Hoivien.insert({ TaiKhoanID, TrangThai: 'ACTIVE', ...fields }, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm hội viên thất bại');
      res.status(201).json({ message: 'Thêm dữ liệu thành công', data: result });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.HoiVienID);
    if (!id) return res.status(400).json({ message: 'HoiVienID không hợp lệ' });
    const role = String(req.auth?.VaiTro || '').toUpperCase();
    const rawBody = req.body;
    if (role === 'STAFF') {
      if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
        return res.status(400).json({ message: 'Dữ liệu cập nhật không hợp lệ.' });
      }
      const keys = Object.keys(rawBody);
      if (!keys.length || keys.some((key) => key !== 'AnhDaiDien')) {
        return res.status(403).json({ message: 'Nhân viên chỉ được phép cập nhật ảnh đại diện hội viên.' });
      }
    }
    let fields;
    try {
      fields = validateMemberPatch(rawBody, role === 'STAFF' ? ['AnhDaiDien'] : editableByAdmin);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Hoivien.update(fields, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật hội viên thất bại');
      if (Object.hasOwn(fields, 'AnhDaiDien')) invalidateFaceVector(id);
      res.json({ message: 'Cập nhật thành công', data: result });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.HoiVienID);
    if (!id) return res.status(400).json({ message: 'HoiVienID không hợp lệ' });
    Hoivien.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa hội viên thất bại');
      res.json({ message: 'Xóa thành công', data: result });
    });
  },
};

module.exports = HoivienController;
