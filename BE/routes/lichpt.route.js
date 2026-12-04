const express = require('express');
const router = express.Router();

const LichptController = require('../controllers/lichpt.controller');
const { requireRole } = require('../middleware/auth');

router.get('/', LichptController.getAll);
router.get('/available/:PTID', LichptController.getAvailableByPT);
router.get('/:LichPTID', LichptController.getById);
router.post('/', requireRole('ADMIN'), LichptController.create);
router.put('/:LichPTID', requireRole('ADMIN'), LichptController.update);
router.delete('/:LichPTID', requireRole('ADMIN'), LichptController.delete);

module.exports = router;
