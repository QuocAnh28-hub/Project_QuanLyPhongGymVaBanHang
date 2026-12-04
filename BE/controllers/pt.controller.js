const Pt = require('../models/pt.model');
const { validateImagePath } = require('../common/image-url');
const {
  positiveInteger,
  isValidYmdDate,
  isValidContactPhone,
  isValidEmail,
  sendDbError,
} = require('../common/controller-helpers');

function validatePtPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dữ liệu huấn luyện viên không hợp lệ.'), { status: 400 });
  }
  const HoTen = typeof body.HoTen === 'string' ? body.HoTen.trim() : '';
  if (!HoTen || HoTen.length > 100) {
    throw Object.assign(new Error('Họ tên PT phải từ 1 đến 100 ký tự.'), { status: 400 });
  }
  const GiaThue = Number(body.GiaThue);
  if (
    body.GiaThue === null ||
    body.GiaThue === '' ||
    !Number.isFinite(GiaThue) ||
    GiaThue < 0 ||
    GiaThue > 9999999999999.99
  ) {
    throw Object.assign(new Error('Giá thuê PT không hợp lệ.'), { status: 400 });
  }
  const TrangThai = body.TrangThai ?? 'ACTIVE';
  if (!['ACTIVE', 'INACTIVE'].includes(TrangThai)) {
    throw Object.assign(new Error('Trạng thái PT không hợp lệ.'), { status: 400 });
  }
  const NgaySinh = body.NgaySinh ? String(body.NgaySinh).trim() : null;
  if (NgaySinh && !isValidYmdDate(NgaySinh)) {
    throw Object.assign(new Error('Ngày sinh PT không hợp lệ.'), { status: 400 });
  }
  const GioiTinh = body.GioiTinh ? String(body.GioiTinh).trim() : null;
  if (GioiTinh && !['NAM', 'NU', 'KHAC'].includes(GioiTinh)) {
    throw Object.assign(new Error('Giới tính PT không hợp lệ.'), { status: 400 });
  }
  const SoDienThoai = body.SoDienThoai ? String(body.SoDienThoai).trim() : null;
  if (SoDienThoai && !isValidContactPhone(SoDienThoai)) {
    throw Object.assign(new Error('Số điện thoại PT không hợp lệ.'), { status: 400 });
  }
  const Email = body.Email ? String(body.Email).trim() : null;
  if (Email && !isValidEmail(Email)) {
    throw Object.assign(new Error('Email PT không hợp lệ.'), { status: 400 });
  }
  const ChuyenMon = body.ChuyenMon ? String(body.ChuyenMon).trim() : null;
  if (ChuyenMon && ChuyenMon.length > 255) {
    throw Object.assign(new Error('Chuyên môn PT tối đa 255 ký tự.'), { status: 400 });
  }
  const KinhNghiem = body.KinhNghiem == null ? null : String(body.KinhNghiem).trim() || null;
  const AnhDaiDien = validateImagePath(body.AnhDaiDien ?? null, { allowedFolders: ['pt'] });
  return {
    HoTen,
    NgaySinh,
    GioiTinh,
    SoDienThoai,
    Email,
    ChuyenMon,
    KinhNghiem,
    GiaThue,
    AnhDaiDien,
    TrangThai,
  };
}

const PtController = {
  getActive: (_req, res) => {
    Pt.getActive((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách PT');
      res.json(result);
    });
  },

  getActiveById: (req, res) => {
    const id = positiveInteger(req.params.PTID);
    if (!id) return res.status(400).json({ message: 'PTID không hợp lệ' });
    Pt.getActiveById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy chi tiết PT');
      if (!result) return res.status(404).json({ message: 'Không tìm thấy PT đang hoạt động' });
      res.json(result);
    });
  },

  getAll: (_req, res) => {
    Pt.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách PT');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.PTID);
    if (!id) return res.status(400).json({ message: 'PTID không hợp lệ' });
    Pt.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy thông tin PT');
      if (!result || result.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy dữ liệu' });
      }
      res.json(result[0]);
    });
  },

  create: (req, res) => {
    let data;
    try {
      data = validatePtPayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Pt.insert(data, (err, result) => {
      if (err) return sendDbError(res, err, 'Thêm huấn luyện viên thất bại');
      res.status(201).json({ message: 'Thêm dữ liệu thành công', data: result });
    });
  },

  update: (req, res) => {
    const id = positiveInteger(req.params.PTID);
    if (!id) return res.status(400).json({ message: 'PTID không hợp lệ' });
    let data;
    try {
      data = validatePtPayload(req.body);
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    Pt.update(data, id, (err, result) => {
      if (err) return sendDbError(res, err, 'Cập nhật huấn luyện viên thất bại');
      res.json({ message: 'Cập nhật thành công', data: result });
    });
  },

  delete: (req, res) => {
    const id = positiveInteger(req.params.PTID);
    if (!id) return res.status(400).json({ message: 'PTID không hợp lệ' });
    Pt.delete(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Xóa huấn luyện viên thất bại');
      res.json({ message: 'Xóa thành công', data: result });
    });
  },
};

module.exports = PtController;
