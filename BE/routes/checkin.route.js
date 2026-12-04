const express = require('express');
const router = express.Router();

const CheckinController = require('../controllers/checkin.controller');
const FaceCheckinController = require('../controllers/face-checkin.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

const staffOrAdmin = requireRole('ADMIN', 'STAFF');

router.get('/', staffOrAdmin, CheckinController.getAll);
router.get('/crowding', CheckinController.getCrowding);
router.get('/admin/today', staffOrAdmin, CheckinController.getAdminToday);
router.get('/admin/occupancy', staffOrAdmin, CheckinController.getTodayOccupancy);
router.get('/admin/history', staffOrAdmin, CheckinController.getAdminHistory);
router.get('/admin/members', staffOrAdmin, CheckinController.searchAdminMembers);
router.get('/admin/face/settings', requireRole('ADMIN', 'STAFF'), FaceCheckinController.getSettings);
router.put('/admin/face/settings', requireRole('ADMIN', 'STAFF'), FaceCheckinController.updateSettings);
router.get('/admin/face/members', requireRole('ADMIN', 'STAFF'), FaceCheckinController.listMembers);
router.get('/admin/face/avatar/:HoiVienID', requireRole('ADMIN', 'STAFF'), FaceCheckinController.getAvatar);
router.post('/admin/face/enroll', requireRole('ADMIN', 'STAFF'), FaceCheckinController.enroll);
router.delete('/admin/face/enroll/:HoiVienID', requireRole('ADMIN', 'STAFF'), FaceCheckinController.removeEnroll);
router.post('/admin/face/recognize', requireRole('ADMIN', 'STAFF'), FaceCheckinController.recognize);
router.post('/admin/face/confirm', requireRole('ADMIN', 'STAFF'), FaceCheckinController.confirm);
router.post('/admin/preview', requireRole('ADMIN', 'STAFF'), CheckinController.preview);
router.post('/admin/confirm', requireRole('ADMIN', 'STAFF'), CheckinController.confirm);
router.post('/admin/checkout-one', requireRole('ADMIN', 'STAFF'), CheckinController.checkoutOneToday);
router.post('/admin/:CheckInID/checkout', requireRole('ADMIN', 'STAFF'), CheckinController.adminCheckout);
router.post('/token', CheckinController.createToken);
// app.js permits the legacy /scan path through; authenticate it here.
router.post('/scan', requireAuth, requireRole('ADMIN', 'STAFF'), CheckinController.scan);
router.get('/history/account/:TaiKhoanID', CheckinController.getHistoryByAccount);
router.post('/:CheckInID/checkout', staffOrAdmin, CheckinController.checkout);
router.get('/:CheckInID', staffOrAdmin, CheckinController.getById);

module.exports = router;
