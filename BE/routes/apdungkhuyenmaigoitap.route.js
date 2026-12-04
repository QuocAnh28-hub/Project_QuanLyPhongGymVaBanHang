const express = require('express');
const router = express.Router();

const ApdungkhuyenmaigoitapController = require('../controllers/apdungkhuyenmaigoitap.controller');

router.get('/', ApdungkhuyenmaigoitapController.getAll);
router.get('/:ApDungKhuyenMaiID', ApdungkhuyenmaigoitapController.getById);

module.exports = router;
