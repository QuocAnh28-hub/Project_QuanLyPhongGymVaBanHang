const express = require('express');
const router = express.Router();

const ApdungkhuyenmaiptController = require('../controllers/apdungkhuyenmaipt.controller');

router.get('/', ApdungkhuyenmaiptController.getAll);
router.get('/:ApDungKhuyenMaiID', ApdungkhuyenmaiptController.getById);

module.exports = router;
