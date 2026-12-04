const Hoadon = require('../models/hoadon.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

function validateInvoicePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu hóa đơn không hợp lệ.'), { status: 400 });
  }
  const ThanhToanID = positiveInteger(body.ThanhToanID);
  if (!ThanhToanID) {
    throw Object.assign(new Error('ThanhToanID không hợp lệ.'), { status: 400 });
  }
  const NhanVienID = body.NhanVienID == null ? null : positiveInteger(body.NhanVienID);
  if (body.NhanVienID != null && !NhanVienID) {
    throw Object.assign(new Error('NhanVienID không hợp lệ.'), { status: 400 });
  }
  const TongTien = Number(body.TongTien);
  if (
    body.TongTien === null ||
    body.TongTien === '' ||
    !Number.isFinite(TongTien) ||
    TongTien < 0 ||
    TongTien > 9999999999999.99
  ) {
    throw Object.assign(new Error('Tổng tiền hóa đơn không hợp lệ.'), { status: 400 });
  }
  const TrangThai = body.TrangThai ?? 'ACTIVE';
  if (!['ACTIVE', 'CANCELLED'].includes(TrangThai)) {
    throw Object.assign(new Error('Trạng thái hóa đơn không hợp lệ.'), { status: 400 });
  }
  return { ThanhToanID, NhanVienID, TongTien, TrangThai };
}

const HoadonController = {
  getAll: (_req, res) => {
    Hoadon.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách hóa đơn');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.HoaDonID);
    if (!id) return res.status(400).json({ message: 'HoaDonID không hợp lệ' });
    Hoadon.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy hóa đơn');
      if (!result || result.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy dữ liệu' });
      }
      res.json(result[0]);
    });
  },

  create: (req, res) => {
    let data;
    try {
      data = validateInvoicePayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Hoadon.insert(data, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm hóa đơn thất bại');
      res.status(201).json({ message: 'Thêm dữ liệu thành công', data: result });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.HoaDonID);
    if (!id) return res.status(400).json({ message: 'HoaDonID không hợp lệ' });
    let data;
    try {
      data = validateInvoicePayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Hoadon.update(data, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật hóa đơn thất bại');
      res.json({ message: 'Cập nhật thành công', data: result });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.HoaDonID);
    if (!id) return res.status(400).json({ message: 'HoaDonID không hợp lệ' });
    Hoadon.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa hóa đơn thất bại');
      res.json({ message: 'Xóa thành công', data: result });
    });
  },
};

module.exports = HoadonController;
