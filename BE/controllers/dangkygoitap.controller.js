const Dangkygoitap = require('../models/dangkygoitap.model');
const { positiveInteger, isValidYmdDate, sendDbError } = require('../common/controller-helpers');

function localDate(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

function dateDistanceInDays(from, to) {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
  const [toYear, toMonth, toDay] = to.split('-').map(Number);

  return Math.round(
    (
      Date.UTC(toYear, toMonth - 1, toDay) -
      Date.UTC(fromYear, fromMonth - 1, fromDay)
    ) / 86400000
  );
}

const DangkygoitapController = {

  getPendingByAccount: (req, res) => {
    const id = positiveInteger(req.params.TaiKhoanID);
    if (!id) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ.' });
    Dangkygoitap.getPendingByAccount(id, (e, result) => e
      ? res.status(500).json({ message: 'Không tải được đăng ký đang chờ.' })
      : res.json(result));
  },

  getAdminAll: (_req, res) => {
    Dangkygoitap.getAdminAll((err, rows) => err
      ? res.status(500).json({ message: 'Không thể tải danh sách đăng ký' })
      : res.json(rows));
  },

  renew: (req, res) => {
    const id = positiveInteger(req.params.DangKyID);
    if (!id) return res.status(400).json({ message: 'DangKyID không hợp lệ' });
    const authAccountId = req.auth?.VaiTro === 'CUSTOMER' ? Number(req.auth.TaiKhoanID) : null;
    Dangkygoitap.renew({ registrationId: id, authAccountId }, (err, result) => {
      if (err) return res.status(err.status || 500).json({ message: err.message || 'Không thể gia hạn', code: err.code, ...(err.data && { data: err.data }) });
      res.status(201).json({ message: 'Đã tạo đăng ký gia hạn chờ thanh toán', data: result });
    });
  },

  getCurrentByAccount: (req, res) => {
    const accountId = positiveInteger(req.params.TaiKhoanID);

    if (!accountId) {
      return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    }

    Dangkygoitap.getCurrentMembershipByAccount(accountId, (err, result) => {
      if (err) {
        console.error('Lỗi khi lấy gói hiện tại của tài khoản:', err);
        return res.status(500).json({ message: 'Lỗi khi lấy dữ liệu' });
      }

      res.json(result);
    });
  },

  getOwnedByAccount: (req, res) => {
    const accountId = positiveInteger(req.params.TaiKhoanID);
    if (!accountId) return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    Dangkygoitap.getOwnedMembershipsByAccount(accountId, (err, result) => err
      ? res.status(500).json({ message: 'Không thể tải gói tập của hội viên' })
      : res.json(result));
  },

  getAll: (_req, res) => {
    Dangkygoitap.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getDetailById: (req, res) => {
    const id = positiveInteger(req.params.DangKyID);

    if (!id) {
      return res.status(400).json({ message: 'DangKyID không hợp lệ' });
    }

    Dangkygoitap.getDetailById(id, (err, result) => {
      if (err) {
        console.error('Lỗi khi lấy chi tiết đăng ký gói tập:', err);
        return res.status(500).json({ message: 'Lỗi khi lấy dữ liệu' });
      }

      if (!result) {
        return res.status(404).json({ message: 'Không tìm thấy đăng ký gói tập' });
      }

      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.DangKyID);
    if (!id) return res.status(400).json({ message: 'DangKyID không hợp lệ' });

    Dangkygoitap.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  register: (req, res) => {
    const TaiKhoanID = positiveInteger(req.body?.TaiKhoanID);
    const GoiTapID = positiveInteger(req.body?.GoiTapID);
    const GoiTapThoiHanID = positiveInteger(req.body?.GoiTapThoiHanID);
    const NgayBatDau = String(req.body?.NgayBatDau || '');
    const MaKhuyenMai = req.body?.MaKhuyenMai
      ? String(req.body.MaKhuyenMai).trim().toUpperCase()
      : null;
    const ActivationMode = req.body?.ActivationMode || 'QUEUE_AFTER_CURRENT';

    if (!TaiKhoanID) {
      return res.status(400).json({ message: 'TaiKhoanID không hợp lệ' });
    }
    if (!GoiTapID) {
      return res.status(400).json({ message: 'GoiTapID không hợp lệ' });
    }
    if (!GoiTapThoiHanID) {
      return res.status(400).json({ message: 'GoiTapThoiHanID không hợp lệ' });
    }
    if (!isValidYmdDate(NgayBatDau)) {
      return res.status(400).json({ message: 'NgayBatDau không hợp lệ' });
    }
    if (!['QUEUE_AFTER_CURRENT', 'REPLACE_NOW'].includes(ActivationMode)) {
      return res.status(400).json({ message: 'ActivationMode không hợp lệ' });
    }

    const today = localDate(new Date());
    const distance = dateDistanceInDays(today, NgayBatDau);

    if (distance < 0 || distance > 30) {
      return res.status(400).json({
        message: 'NgayBatDau phải nằm trong 30 ngày tới'
      });
    }

    Dangkygoitap.register(
      {
        TaiKhoanID,
        GoiTapID,
        GoiTapThoiHanID,
        NgayBatDau,
        MaKhuyenMai,
        ActivationMode
      },
      (err, result) => {
        if (err) {
          if (err.status) {
            return res.status(err.status).json({
              message: err.message,
              code: err.code,
              ...(err.data && { data: err.data })
            });
          }

          console.error('Lỗi khi đăng ký gói tập:', err);
          return res.status(500).json({ message: 'Không thể tạo đăng ký gói tập' });
        }

        res.status(201).json({
          message: 'Tạo đăng ký gói tập thành công',
          data: result
        });
      }
    );
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng POST /dangkygoitap/register' }),

  update: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ cập nhật trực tiếp đăng ký gói tập' }),

  delete: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ xóa trực tiếp đăng ký gói tập' })

};

module.exports = DangkygoitapController;
