const Chitietgiohang = require('../models/chitietgiohang.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

const ChitietgiohangController = {

  getAll: (_req, res) => {
    Chitietgiohang.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.ChiTietGioHangID);
    if (!id) return res.status(400).json({ message: 'ChiTietGioHangID không hợp lệ' });

    Chitietgiohang.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng endpoint giỏ hàng theo tài khoản' }),

  update: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng endpoint giỏ hàng theo tài khoản' }),

  delete: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng endpoint giỏ hàng theo tài khoản' })

};

module.exports = ChitietgiohangController;
