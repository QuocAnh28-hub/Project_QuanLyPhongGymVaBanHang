const express = require('express');
const router = express.Router();

const SanphamController = require('../controllers/sanpham.controller');
const imageUpload = require('../middleware/image-upload');
const { requireRole } = require('../middleware/auth');

router.post('/upload-image', requireRole('ADMIN'), imageUpload('products'));

router.get('/', SanphamController.getAll);
router.get('/:SanPhamID', SanphamController.getById);
router.post('/', requireRole('ADMIN'), SanphamController.create);
router.put('/:SanPhamID', requireRole('ADMIN'), SanphamController.update);
router.delete('/:SanPhamID', requireRole('ADMIN'), SanphamController.delete);

module.exports = router;
