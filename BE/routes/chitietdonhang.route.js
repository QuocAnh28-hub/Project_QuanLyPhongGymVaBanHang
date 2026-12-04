const express = require('express');
const router = express.Router();

const ChitietdonhangController = require('../controllers/chitietdonhang.controller');

router.get('/', ChitietdonhangController.getAll);
router.get('/:ChiTietDonHangID', ChitietdonhangController.getById);

module.exports = router;
