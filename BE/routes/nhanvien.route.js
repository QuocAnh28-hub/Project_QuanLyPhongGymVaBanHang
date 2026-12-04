const express = require('express');
const router = express.Router();

const NhanvienController = require('../controllers/nhanvien.controller');
const { requireRole } = require('../middleware/auth');

const legacyDisabled = (_req, res) =>
  res.status(405).json({ message: 'Vui lòng dùng endpoint /auth/admin/employees để quản lý nhân viên.' });

router.get('/', NhanvienController.getAll);
router.get('/:NhanVienID', NhanvienController.getById);
router.post('/', requireRole('ADMIN'), legacyDisabled);
router.put('/:NhanVienID', requireRole('ADMIN'), legacyDisabled);
router.delete('/:NhanVienID', requireRole('ADMIN'), legacyDisabled);

module.exports = router;
