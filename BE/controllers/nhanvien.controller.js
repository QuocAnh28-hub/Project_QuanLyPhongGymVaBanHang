const Nhanvien = require('../models/nhanvien.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');

const NhanvienController = {

  getAll: (_req, res) => {
    Nhanvien.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');
      res.json(result);
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.NhanVienID);
    if (!id) return res.status(400).json({ message: 'NhanVienID không hợp lệ' });

    Nhanvien.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy dữ liệu');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      res.json(result[0]);
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng POST /auth/admin/employees' }),

  update: (_req, res) => res.status(405).json({ message: 'Vui lòng sử dụng PUT /auth/admin/employees/:id' }),

  delete: (_req, res) => res.status(405).json({ message: 'Vui lòng khóa tài khoản qua PUT /auth/admin/employees/:id/access' })

};

module.exports = NhanvienController;
