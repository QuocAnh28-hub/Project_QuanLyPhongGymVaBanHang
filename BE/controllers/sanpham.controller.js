const Sanpham = require('../models/sanpham.model');
const { validateImagePath } = require('../common/image-url');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

function validateProductPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu sản phẩm không hợp lệ.'), { status: 400 });
  }
  const DanhMucID = positiveInteger(body.DanhMucID);
  if (!DanhMucID) {
    throw Object.assign(new Error('Danh mục sản phẩm không hợp lệ.'), { status: 400 });
  }
  const TenSanPham = typeof body.TenSanPham === 'string' ? body.TenSanPham.trim() : '';
  if (!TenSanPham || TenSanPham.length > 150) {
    throw Object.assign(new Error('Tên sản phẩm phải từ 1 đến 150 ký tự.'), { status: 400 });
  }
  const GiaBan = Number(body.GiaBan);
  if (
    body.GiaBan === null ||
    body.GiaBan === '' ||
    !Number.isFinite(GiaBan) ||
    GiaBan < 0 ||
    GiaBan > 9999999999999.99
  ) {
    throw Object.assign(new Error('Giá bán sản phẩm không hợp lệ.'), { status: 400 });
  }
  const DonViTinh = typeof body.DonViTinh === 'string' && body.DonViTinh.trim()
    ? body.DonViTinh.trim()
    : 'Cái';
  if (DonViTinh.length > 30) {
    throw Object.assign(new Error('Đơn vị tính tối đa 30 ký tự.'), { status: 400 });
  }
  const TrangThai = body.TrangThai ?? 'ACTIVE';
  if (!['ACTIVE', 'INACTIVE', 'OUT_OF_STOCK'].includes(TrangThai)) {
    throw Object.assign(new Error('Trạng thái sản phẩm không hợp lệ.'), { status: 400 });
  }
  const MoTa = body.MoTa == null ? null : String(body.MoTa).trim() || null;
  const HinhAnh = validateImagePath(body.HinhAnh ?? null, { allowedFolders: ['products'] });
  return { DanhMucID, TenSanPham, MoTa, GiaBan, DonViTinh, HinhAnh, TrangThai };
}

const SanphamController = {
  getAll: (_req, res) => {
    Sanpham.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách sản phẩm');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.SanPhamID);
    if (!id) return res.status(400).json({ message: 'SanPhamID không hợp lệ' });
    Sanpham.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy thông tin sản phẩm');
      if (!result || result.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy dữ liệu' });
      }
      res.json(result[0]);
    });
  },

  create: (req, res) => {
    let data;
    try {
      data = validateProductPayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Sanpham.insert(data, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm sản phẩm thất bại');
      res.status(201).json({ message: 'Thêm dữ liệu thành công', data: result });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.SanPhamID);
    if (!id) return res.status(400).json({ message: 'SanPhamID không hợp lệ' });
    let data;
    try {
      data = validateProductPayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Sanpham.update(data, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật sản phẩm thất bại');
      res.json({ message: 'Cập nhật thành công', data: result });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.SanPhamID);
    if (!id) return res.status(400).json({ message: 'SanPhamID không hợp lệ' });
    Sanpham.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa sản phẩm thất bại');
      res.json({ message: 'Xóa thành công', data: result });
    });
  },
};

module.exports = SanphamController;
