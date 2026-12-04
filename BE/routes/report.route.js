const router = require('express').Router();
const { requireRole } = require('../middleware/auth');
router.get('/admin', requireRole('ADMIN'), require('../controllers/report.controller').getAdmin);
module.exports = router;
