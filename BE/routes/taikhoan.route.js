const express = require('express');
const router = express.Router();

const TaikhoanController = require('../controllers/taikhoan.controller');
const { requireRole, requireSelfOrRole } = require('../middleware/auth');
const { registerLimiter } = require('../middleware/rate-limit');

router.get('/', requireRole('ADMIN'), TaikhoanController.getAll);
router.get('/:TaiKhoanID', requireRole('ADMIN'), TaikhoanController.getById);
router.post('/', requireRole('ADMIN'), TaikhoanController.create);
router.post('/register', registerLimiter, require('../controllers/register.controller'));
router.post('/:TaiKhoanID/change-password', requireSelfOrRole('TaiKhoanID', 'ADMIN'), TaikhoanController.changePassword);
router.put('/:TaiKhoanID', requireRole('ADMIN'), TaikhoanController.update);
router.delete('/:TaiKhoanID', requireRole('ADMIN'), TaikhoanController.delete);

module.exports = router;
