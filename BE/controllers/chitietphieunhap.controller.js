const Chitietphieunhap = require('../models/chitietphieunhap.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

const ChitietphieunhapController = {

  getAll: (_req, res) => {
    Chitietphieunhap.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.ChiTietPhieuNhapID);
    if (!id) return res.status(400).json({ message: 'ChiTietPhieuNhapID không hợp lệ' });

    Chitietphieunhap.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng POST /phieunhap/with-items' }),

  update: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ thao tác trực tiếp chi tiết phiếu nhập' }),

  delete: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ thao tác trực tiếp chi tiết phiếu nhập' })

};

module.exports = ChitietphieunhapController;
