const express = require('express');
const router = express.Router();

const PhieunhapController = require('../controllers/phieunhap.controller');
const receipt = require('../controllers/warehouse-receipt.controller');
const { requireRole } = require('../middleware/auth');

router.post('/with-items', receipt.create);
router.post('/:PhieuNhapID/status', receipt.transition);

router.get('/admin/overview', requireRole('ADMIN', 'STAFF'), PhieunhapController.getOverview);
router.get('/', PhieunhapController.getAll);
router.get('/:PhieuNhapID/detail', requireRole('ADMIN', 'STAFF'), PhieunhapController.getDetail);
router.get('/:PhieuNhapID', PhieunhapController.getById);

module.exports = router;
