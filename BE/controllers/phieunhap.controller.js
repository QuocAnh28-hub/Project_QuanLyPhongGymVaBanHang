const Phieunhap = require('../models/phieunhap.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

const PhieunhapController = {

  getOverview: async (_req, res) => {
    try {
      const overview = await Phieunhap.getAdminOverview();
      res.json(overview);
    } catch (err) {
      return sendDbError(res, err, 'Lỗi khi lấy tổng quan kho nhập');
    }
  },

  getAll: (_req, res) => {
    Phieunhap.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.PhieuNhapID);
    if (!id) return res.status(400).json({ message: 'PhieuNhapID không hợp lệ' });

    Phieunhap.getById(id, (err, result) => {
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
    const id = positiveInteger(req.params.PhieuNhapID);
    if (!id) return res.status(400).json({ message: 'PhieuNhapID không hợp lệ' });
    try {
      const detail = await Phieunhap.getDetailById(id);
      if (!detail) return res.status(404).json({ message: 'Không tìm thấy phiếu nhập' });
      res.json(detail);
    } catch (err) {
      return sendDbError(res, err, 'Lỗi khi lấy chi tiết phiếu nhập');
    }
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng POST /phieunhap/with-items' }),

  update: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ cập nhật trực tiếp phiếu nhập' }),

  delete: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ xóa trực tiếp phiếu nhập' })

};

module.exports = PhieunhapController;
