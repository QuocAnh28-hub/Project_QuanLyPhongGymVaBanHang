const express = require('express');
const router = express.Router();

const KhoController = require('../controllers/kho.controller');
const { requireRole } = require('../middleware/auth');

router.get('/', KhoController.getAll);
router.get('/stock', KhoController.getStock);
router.get('/:KhoID', KhoController.getById);
router.post('/', requireRole('ADMIN'), KhoController.create);
router.put('/:KhoID', requireRole('ADMIN'), KhoController.update);
router.delete('/:KhoID', requireRole('ADMIN'), KhoController.delete);

module.exports = router;
