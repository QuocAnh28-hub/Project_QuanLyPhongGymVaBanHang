const express = require('express');
const router = express.Router();

const ChitietphieunhapController = require('../controllers/chitietphieunhap.controller');

router.get('/', ChitietphieunhapController.getAll);
router.get('/:ChiTietPhieuNhapID', ChitietphieunhapController.getById);

module.exports = router;
