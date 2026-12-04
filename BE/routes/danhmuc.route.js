const express = require('express');
const router = express.Router();

const DanhmucController = require('../controllers/danhmuc.controller');
const { requireRole } = require('../middleware/auth');

router.get('/', DanhmucController.getAll);
router.get('/:DanhMucID', DanhmucController.getById);
router.post('/', requireRole('ADMIN'), DanhmucController.create);
router.put('/:DanhMucID', requireRole('ADMIN'), DanhmucController.update);
router.delete('/:DanhMucID', requireRole('ADMIN'), DanhmucController.delete);

module.exports = router;
