const express = require('express');
const router = express.Router();

const ChitietgiohangController = require('../controllers/chitietgiohang.controller');

router.get('/', ChitietgiohangController.getAll);
router.get('/:ChiTietGioHangID', ChitietgiohangController.getById);

module.exports = router;
