const Apdungkhuyenmaidonhang = require('../models/apdungkhuyenmaidonhang.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

const ApdungkhuyenmaidonhangController = {

  getAll: (_req, res) => {
    Apdungkhuyenmaidonhang.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.ApDungKhuyenMaiID);
    if (!id) return res.status(400).json({ message: 'ApDungKhuyenMaiID không hợp lệ' });

    Apdungkhuyenmaidonhang.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ thao tác trực tiếp bản ghi áp dụng khuyến mãi' }),

  update: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ thao tác trực tiếp bản ghi áp dụng khuyến mãi' }),

  delete: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ thao tác trực tiếp bản ghi áp dụng khuyến mãi' })

};

module.exports = ApdungkhuyenmaidonhangController;
