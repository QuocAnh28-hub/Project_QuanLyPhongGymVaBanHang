const express = require('express');
const router = express.Router();

const HoadonController = require('../controllers/hoadon.controller');
const { requireRole } = require('../middleware/auth');

router.get('/', HoadonController.getAll);
router.get('/:HoaDonID', HoadonController.getById);
router.post('/', requireRole('ADMIN'), HoadonController.create);
router.put('/:HoaDonID', requireRole('ADMIN'), HoadonController.update);
router.delete('/:HoaDonID', requireRole('ADMIN'), HoadonController.delete);

module.exports = router;
