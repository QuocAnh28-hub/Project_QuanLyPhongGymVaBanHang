const express = require('express');
const router = express.Router();

const ApdungkhuyenmaidonhangController = require('../controllers/apdungkhuyenmaidonhang.controller');

router.get('/', ApdungkhuyenmaidonhangController.getAll);
router.get('/:ApDungKhuyenMaiID', ApdungkhuyenmaidonhangController.getById);

module.exports = router;
