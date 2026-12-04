const express = require('express');
const router = express.Router();

const PtController = require('../controllers/pt.controller');
const imageUpload = require('../middleware/image-upload');
const { requireRole } = require('../middleware/auth');

router.post('/upload-image', requireRole('ADMIN'), imageUpload('pt'));

router.get('/', PtController.getAll);
router.get('/active', PtController.getActive);
router.get('/active/:PTID', PtController.getActiveById);
router.get('/:PTID', PtController.getById);
router.post('/', requireRole('ADMIN'), PtController.create);
router.put('/:PTID', requireRole('ADMIN'), PtController.update);
router.delete('/:PTID', requireRole('ADMIN'), PtController.delete);

module.exports = router;
