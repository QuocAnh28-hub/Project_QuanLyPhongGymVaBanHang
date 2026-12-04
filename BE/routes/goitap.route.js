const express = require('express');
const router = express.Router();

const GoitapController = require('../controllers/goitap.controller');
const { requireRole } = require('../middleware/auth');

router.get('/', GoitapController.getAll);
router.get('/active', GoitapController.getActive);
router.get('/active/:GoiTapID/voucher', require('../controllers/package-voucher.controller'));
router.get('/active/:GoiTapID', GoitapController.getActiveById);
router.get('/admin/:GoiTapID', requireRole('ADMIN'), GoitapController.getAdminById);
router.get('/:GoiTapID', GoitapController.getById);
router.post('/', requireRole('ADMIN'), GoitapController.create);
router.put('/:GoiTapID', requireRole('ADMIN'), GoitapController.update);
router.patch('/:GoiTapID/status', requireRole('ADMIN'), GoitapController.setStatus);
router.delete('/:GoiTapID', requireRole('ADMIN'), GoitapController.delete);

module.exports = router;
