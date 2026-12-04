const { test } = require('node:test');
const assert = require('node:assert/strict');

const dbPath = require.resolve('../common/db');
const fakeDb = {
  query: () => {},
  getConnection: () => {},
  promise: () => ({ getConnection: async () => ({}) }),
};
if (!require.cache[dbPath]) {
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
}

const { packageTransferInfo, crc16 } = require('../common/shop-payment-qr');
const Thanhtoan = require('../models/thanhtoan.model');
const ThanhtoanController = require('../controllers/thanhtoan.controller');

function parseTlv(input) {
  const result = {};
  for (let i = 0; i < input.length;) {
    const tag = input.slice(i, i + 2);
    const len = Number(input.slice(i + 2, i + 4));
    result[tag] = input.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return result;
}

test('packageTransferInfo encodes VietQR payload with QAGYM TT reference and valid CRC', () => {
  const original = {
    SHOP_BANK_BIN: process.env.SHOP_BANK_BIN,
    SHOP_BANK_ACCOUNT: process.env.SHOP_BANK_ACCOUNT,
    SHOP_BANK_NAME: process.env.SHOP_BANK_NAME,
  };
  try {
    process.env.SHOP_BANK_BIN = '970407';
    process.env.SHOP_BANK_ACCOUNT = '19036000000001';
    process.env.SHOP_BANK_NAME = 'QA GYM CENTER';

    const info = packageTransferInfo({ ThanhToanID: 88, SoTien: '950000.00' });
    assert.ok(info);
    assert.equal(info.content, 'QAGYM TT88');
    assert.equal(info.amount, '950000');

    const top = parseTlv(info.qrPayload);
    const provider = parseTlv(top['38']);
    const bank = parseTlv(provider['01']);
    const extra = parseTlv(top['62']);
    assert.equal(bank['00'], '970407');
    assert.equal(bank['01'], '19036000000001');
    assert.equal(top['54'], '950000');
    assert.equal(extra['08'], 'QAGYM TT88');
    assert.equal(top['63'], crc16(info.qrPayload.slice(0, -4)));

    delete process.env.SHOP_BANK_ACCOUNT;
    assert.equal(packageTransferInfo({ ThanhToanID: 88, SoTien: '950000' }), null);
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});

test('getPackagePaymentDetail attaches transfer only for PENDING CHUYEN_KHOAN', () => {
  const original = {
    SHOP_BANK_BIN: process.env.SHOP_BANK_BIN,
    SHOP_BANK_ACCOUNT: process.env.SHOP_BANK_ACCOUNT,
    SHOP_BANK_NAME: process.env.SHOP_BANK_NAME,
  };
  const oldDetail = Thanhtoan.getPackagePaymentDetail;
  try {
    process.env.SHOP_BANK_BIN = '970407';
    process.env.SHOP_BANK_ACCOUNT = '19036000000001';
    process.env.SHOP_BANK_NAME = 'QA GYM CENTER';

    let currentRow;
    Thanhtoan.getPackagePaymentDetail = (_id, cb) => cb(null, currentRow);

    const callDetail = () => {
      const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
      };
      ThanhtoanController.getPackagePaymentDetail({ params: { ThanhToanID: '88' } }, res);
      return res;
    };

    currentRow = { ThanhToanID: 88, SoTien: '500000.00', PhuongThucThanhToan: 'CHUYEN_KHOAN', TrangThaiThanhToan: 'PENDING' };
    const pendingTransfer = callDetail();
    assert.equal(pendingTransfer.statusCode, 200);
    assert.equal(pendingTransfer.body.transfer.content, 'QAGYM TT88');

    currentRow = { ThanhToanID: 88, SoTien: '500000.00', PhuongThucThanhToan: 'TIEN_MAT', TrangThaiThanhToan: 'PENDING' };
    assert.equal(callDetail().body.transfer, null);

    currentRow = { ThanhToanID: 88, SoTien: '500000.00', PhuongThucThanhToan: 'CHUYEN_KHOAN', TrangThaiThanhToan: 'SUCCESS' };
    assert.equal(callDetail().body.transfer, null);
  } finally {
    Thanhtoan.getPackagePaymentDetail = oldDetail;
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});
