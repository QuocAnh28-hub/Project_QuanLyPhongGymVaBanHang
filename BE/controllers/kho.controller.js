const Kho = require('../models/kho.model');
const db = require('../common/db');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

function validateWarehousePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu kho không hợp lệ.'), { status: 400 });
  }
  const TenKho = typeof body.TenKho === 'string' ? body.TenKho.trim() : '';
  if (!TenKho || TenKho.length > 100) {
    throw Object.assign(new Error('Tên kho phải từ 1 đến 100 ký tự.'), { status: 400 });
  }
  const DiaChi = body.DiaChi == null ? null : String(body.DiaChi).trim() || null;
  if (DiaChi && DiaChi.length > 255) {
    throw Object.assign(new Error('Địa chỉ kho tối đa 255 ký tự.'), { status: 400 });
  }
  const MoTa = body.MoTa == null ? null : String(body.MoTa).trim() || null;
  const TrangThai = body.TrangThai ?? 'ACTIVE';
  if (!['ACTIVE', 'INACTIVE'].includes(TrangThai)) {
    throw Object.assign(new Error('Trạng thái kho không hợp lệ.'), { status: 400 });
  }
  return { TenKho, DiaChi, MoTa, TrangThai };
}

const KhoController = {
  getStock: (_req, res) => {
    db.query('SELECT "KhoID", "SanPhamID", "SoLuongTon", "NgayCapNhat" FROM tonkho', (error, rows) => {
      if (error) return res.status(500).json({ message: 'Không tải được tồn kho thực tế.' });
      res.json(rows);
    });
  },

  getAll: (_req, res) => {
    Kho.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách kho');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.KhoID);
    if (!id) return res.status(400).json({ message: 'KhoID không hợp lệ' });
    Kho.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy thông tin kho');
      if (!result || result.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy dữ liệu' });
      }
      res.json(result[0]);
    });
  },

  create: (req, res) => {
    let data;
    try {
      data = validateWarehousePayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Kho.insert(data, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm kho thất bại');
      res.status(201).json({ message: 'Thêm dữ liệu thành công', data: result });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.KhoID);
    if (!id) return res.status(400).json({ message: 'KhoID không hợp lệ' });
    let data;
    try {
      data = validateWarehousePayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Kho.update(data, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật kho thất bại');
      res.json({ message: 'Cập nhật thành công', data: result });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.KhoID);
    if (!id) return res.status(400).json({ message: 'KhoID không hợp lệ' });
    Kho.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa kho thất bại');
      res.json({ message: 'Xóa thành công', data: result });
    });
  },
};

module.exports = KhoController;
