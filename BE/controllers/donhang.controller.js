const Donhang = require('../models/donhang.model');
const Thongbao = require('../models/thongbao.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

function respondError(res, error) {
  if (error?.status) return res.status(error.status).json({ message: error.message, code: error.code });
  console.error('Loi nghiep vu don hang:', error);
  return res.status(500).json({ message: 'Khong the xu ly don hang' });
}

const DonhangController = {

  getAll: (_req, res) => {
    Donhang.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getAdminOverview: async (_req, res) => {
    try {
      const overview = await Donhang.getAdminOverview();
      res.json(overview);
    } catch (err) {
      return sendDbError(res, err, 'Lỗi khi lấy tổng quan đơn hàng');
    }
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.DonHangID);
    if (!id) return res.status(400).json({ message: 'DonHangID không hợp lệ' });

    Donhang.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  getDetail: async (req, res) => {
    const id = positiveInteger(req.params.DonHangID);
    if (!id) return res.status(400).json({ message: 'DonHangID không hợp lệ' });
    try {
      const detail = await Donhang.getDetailById(id);
      if (!detail) return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
      res.json(detail);
    } catch (err) {
      return sendDbError(res, err, 'Lỗi khi lấy chi tiết đơn hàng');
    }
  },

  updateDelivery: (req, res) => {
    const id = positiveInteger(req.params.DonHangID);
    const DiaChiGiaoHang = req.body?.DiaChiGiaoHang == null ? '' : String(req.body.DiaChiGiaoHang).trim();
    const GhiChu = req.body?.GhiChu == null ? null : String(req.body.GhiChu).trim();
    if (!id || DiaChiGiaoHang.length > 255 || (GhiChu && GhiChu.length > 500)) {
      return res.status(400).json({ message: 'Thong tin giao hang khong hop le' });
    }
    Donhang.updateDelivery(id, { DiaChiGiaoHang, GhiChu }, (error, result) => {
      if (error) return respondError(res, error);
      res.json({ message: 'Cap nhat giao hang thanh cong', data: result });
    });
  },

  transitionStatus: (req, res) => {
    const id = positiveInteger(req.params.DonHangID);
    const TrangThai = String(req.body?.TrangThai || '').trim().toUpperCase();
    if (!id || !['CONFIRMED', 'PROCESSING', 'COMPLETED', 'CANCELLED'].includes(TrangThai)) {
      return res.status(400).json({ message: 'Trang thai don hang khong hop le' });
    }
    Donhang.transitionStatus(id, TrangThai, (error, result, previousStatus) => {
      if (error) return respondError(res, error);
      Thongbao.notifyOrderStatus(result, previousStatus);
      res.json({ message: 'Cap nhat trang thai thanh cong', data: result });
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng endpoint checkout đơn hàng' }),

  update: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng endpoint cập nhật giao hàng hoặc trạng thái đơn hàng' }),

  delete: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ xóa trực tiếp đơn hàng' })

};

module.exports = DonhangController;
