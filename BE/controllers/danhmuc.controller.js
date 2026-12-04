const Danhmuc = require('../models/danhmuc.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

function validateCategoryPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu danh mục không hợp lệ.'), { status: 400 });
  }
  const TenDanhMuc = typeof body.TenDanhMuc === 'string' ? body.TenDanhMuc.trim() : '';
  if (!TenDanhMuc || TenDanhMuc.length > 100) {
    throw Object.assign(new Error('Tên danh mục phải từ 1 đến 100 ký tự.'), { status: 400 });
  }
  const TrangThai = body.TrangThai ?? 'ACTIVE';
  if (!['ACTIVE', 'INACTIVE'].includes(TrangThai)) {
    throw Object.assign(new Error('Trạng thái danh mục không hợp lệ.'), { status: 400 });
  }
  const MoTa = body.MoTa == null ? null : String(body.MoTa).trim() || null;
  let KhoID = null;
  if (body.KhoID !== undefined && body.KhoID !== null && body.KhoID !== '') {
    KhoID = positiveInteger(body.KhoID);
    if (!KhoID) {
      throw Object.assign(new Error('KhoID của danh mục không hợp lệ.'), { status: 400 });
    }
  }
  return { TenDanhMuc, MoTa, KhoID, TrangThai };
}

const DanhmucController = {
  getAll: (_req, res) => {
    Danhmuc.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách danh mục');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.DanhMucID);
    if (!id) return res.status(400).json({ message: 'DanhMucID không hợp lệ' });
    Danhmuc.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh mục');
      if (!result || result.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy dữ liệu' });
      }
      res.json(result[0]);
    });
  },

  create: (req, res) => {
    let data;
    try {
      data = validateCategoryPayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Danhmuc.insert(data, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm danh mục thất bại');
      res.status(201).json({ message: 'Thêm dữ liệu thành công', data: result });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.DanhMucID);
    if (!id) return res.status(400).json({ message: 'DanhMucID không hợp lệ' });
    let data;
    try {
      data = validateCategoryPayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Danhmuc.update(data, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật danh mục thất bại');
      res.json({ message: 'Cập nhật thành công', data: result });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.DanhMucID);
    if (!id) return res.status(400).json({ message: 'DanhMucID không hợp lệ' });
    Danhmuc.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa danh mục thất bại');
      res.json({ message: 'Xóa thành công', data: result });
    });
  },
};

module.exports = DanhmucController;
