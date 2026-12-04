const express = require('express');
const router = express.Router();

const KhuyenmaiController = require('../controllers/khuyenmai.controller');
const { requireRole } = require('../middleware/auth');

const admin = requireRole('ADMIN');

router.get('/', admin, KhuyenmaiController.getAll);
router.get('/admin/stats', admin, KhuyenmaiController.getStats);
router.get('/admin/history', admin, KhuyenmaiController.getHistory);
router.get('/:KhuyenMaiID', admin, KhuyenmaiController.getById);
router.post('/', admin, KhuyenmaiController.create);
router.put('/:KhuyenMaiID', admin, KhuyenmaiController.update);
router.delete('/:KhuyenMaiID', admin, KhuyenmaiController.delete);

module.exports = router;
