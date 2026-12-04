const express = require('express');
const router = express.Router();

const MaqrController = require('../controllers/maqr.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

const staffOrAdmin = requireRole('ADMIN', 'STAFF');

router.get('/', staffOrAdmin, MaqrController.getAll);
router.get('/admin', staffOrAdmin, MaqrController.getAdmin);
router.delete('/admin/expired', requireAuth, staffOrAdmin, MaqrController.cleanupExpired);
router.get('/:MaQRID', staffOrAdmin, MaqrController.getById);
router.patch('/:MaQRID/revoke', staffOrAdmin, MaqrController.revoke);

module.exports = router;
