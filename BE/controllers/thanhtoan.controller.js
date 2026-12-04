const Thanhtoan = require('../models/thanhtoan.model');
const Thongbao = require('../models/thongbao.model');
const { packageTransferInfo } = require('../common/shop-payment-qr');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

function attachPackageTransfer(result) {
  if (!result) return result;
  const transfer =
    result.TrangThaiThanhToan === 'PENDING' && result.PhuongThucThanhToan === 'CHUYEN_KHOAN'
      ? packageTransferInfo(result)
      : null;
  return { ...result, transfer };
}

function sendError(res, error, fallback) {
  if (error.status) {
    return res.status(error.status).json({
      message: error.message,
      code: error.code,
      ...(error.data && { data: error.data })
    });
  }
  console.error(fallback, error);
  return res.status(500).json({ message: fallback });
}

const ThanhtoanController = {

  getHistoryByAccount: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    Thanhtoan.getHistoryByAccount(id, (error, rows) => error
      ? sendError(res, error, 'Không thể tải lịch sử giao dịch')
      : res.json(rows));
  },

  createPackagePayment: (req, res) => {
    const DangKyID = positiveInteger(req.body?.DangKyID);
    const PhuongThucThanhToan = String(req.body?.PhuongThucThanhToan || '');
    const ActivationMode = req.body?.ActivationMode || 'QUEUE_AFTER_CURRENT';
    if (!DangKyID) return res.status(400).json({ message: 'DangKyID không hợp lệ' });
    if (!['TIEN_MAT', 'CHUYEN_KHOAN', 'THE'].includes(PhuongThucThanhToan)) {
      return res.status(400).json({ message: 'Phương thức thanh toán không hợp lệ' });
    }
    if (!['QUEUE_AFTER_CURRENT', 'REPLACE_NOW'].includes(ActivationMode)) {
      return res.status(400).json({ message: 'ActivationMode không hợp lệ' });
    }

    Thanhtoan.createPackagePayment({ DangKyID, PhuongThucThanhToan, ActivationMode }, (error, result) => {
      if (error) return sendError(res, error, 'Không thể tạo yêu cầu thanh toán');
      res.status(result.existing ? 200 : 201).json({
        message: result.existing
          ? result.payment.TrangThai === 'SUCCESS'
            ? 'Đăng ký đã được thanh toán'
            : 'Đăng ký đã có thanh toán đang chờ xử lý'
          : 'Tạo yêu cầu thanh toán thành công',
        data: result.payment
      });
    });
  },

  getPackagePaymentDetail: (req, res) => {
    const id = positiveInteger(req.params.ThanhToanID);
    if (!id) return res.status(400).json({ message: 'ThanhToanID không hợp lệ' });
    Thanhtoan.getPackagePaymentDetail(id, (error, result) => {
      if (error) return sendError(res, error, 'Không thể tải thanh toán');
      if (!result) return res.status(404).json({ message: 'Không tìm thấy thanh toán' });
      res.json(attachPackageTransfer(result));
    });
  },

  getByRegistration: (req, res) => {
    const id = positiveInteger(req.params.DangKyID);
    if (!id) return res.status(400).json({ message: 'DangKyID không hợp lệ' });
    Thanhtoan.getByRegistration(id, (error, result) => {
      if (error) return sendError(res, error, 'Không thể tải thanh toán');
      if (!result) return res.status(404).json({ message: 'Đăng ký chưa có thanh toán' });
      res.json(attachPackageTransfer(result));
    });
  },

  // Dev/test only until the project has an ADMIN/STAFF authorization guard.
  confirmPackagePayment: (req, res) => {
    const id = positiveInteger(req.params.ThanhToanID);
    if (!id) return res.status(400).json({ message: 'ThanhToanID không hợp lệ' });
    Thanhtoan.confirmPackagePayment({ paymentId: id, confirmedByAccountId: req.auth?.TaiKhoanID || null }, (error, result) => {
      if (!error && !result.alreadyConfirmed) {
        Thanhtoan.getPackagePaymentDetail(id, (detailError, detail) => {
          if (detailError || !detail) return console.error('Không tải được gói để tạo thông báo', detailError);
          Thongbao.notifyMember(result.HoiVienID, {
            Loai: 'PACKAGE_PAYMENT', DanhMuc: 'TRANSACTION',
            TieuDe: 'Thanh toán gói tập thành công',
            NoiDung: result.TinhTrangSuDung === 'UPCOMING'
              ? `Thanh toán gói tập thành công. Gói ${detail.TenGoi} đã được xếp lịch và sẽ kích hoạt từ ${result.NgayBatDau.split('-').reverse().join('/')}.`
              : `Thanh toán gói tập thành công. Gói ${detail.TenGoi} đã được kích hoạt.`,
            ActionType: 'MEMBERSHIP', ActionPayload: { ThanhToanID: id },
          });
        });
      }
      if (error) return sendError(res, error, 'Không thể xác nhận thanh toán');
      res.json({
        message: result.alreadyConfirmed
          ? 'Thanh toán đã được xác nhận trước đó'
          : 'Xác nhận thanh toán và kích hoạt gói tập thành công',
        data: result
      });
    });
  },

  cancelPackagePayment: (req, res) => {
    if (req.auth?.VaiTro !== 'ADMIN') return res.status(403).json({ message: 'Chỉ Admin được từ chối đăng ký.' });
    const id = positiveInteger(req.params.ThanhToanID);
    if (!id) return res.status(400).json({ message: 'ThanhToanID không hợp lệ' });
    Thanhtoan.cancelPackagePayment(id, (error, result) => {
      if (error) return sendError(res, error, 'Không thể từ chối đăng ký');
      res.json({ message: 'Đã từ chối đăng ký', data: result });
    });
  },

  getAll: (_req, res) => {
    Thanhtoan.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.ThanhToanID);
    if (!id) return res.status(400).json({ message: 'ThanhToanID không hợp lệ' });

    Thanhtoan.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng luồng thanh toán chính thức' }),

  update: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ cập nhật trực tiếp bản ghi thanh toán' }),

  delete: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ xóa trực tiếp bản ghi thanh toán' })

};

module.exports = ThanhtoanController;
