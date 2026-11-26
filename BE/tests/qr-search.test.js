const { test } = require('node:test');
const assert = require('node:assert/strict');

let lastParams = [];
const sampleRows = [
  {
    HoiVienID: 8,
    TaiKhoanID: 21,
    HoTen: 'Nguyen Van A',
    SoDienThoai: '0912345678',
    TrangThaiHoiVien: 'ACTIVE',
    TrangThaiTaiKhoan: 'ACTIVE',
  },
];

const dbPath = require.resolve('../common/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query(_sql, params, callback) {
      lastParams = params;
      callback(null, sampleRows);
    },
  },
};

const Checkin = require('../models/checkin.model');

test('Checkin.searchMembers extracts numeric member ID from HV00008, HV-8, 00008 and plain IDs', async () => {
  for (const [term, expectedId] of [
    ['HV00008', 8],
    ['hv-8', 8],
    ['00008', 8],
    ['8', 8],
    ['Nguyen Van A', null],
  ]) {
    await new Promise((resolve, reject) => {
      Checkin.searchMembers(term, (err, rows) => {
        if (err) return reject(err);
        assert.equal(rows.length, 1);
        assert.equal(lastParams[2], expectedId);
        assert.equal(lastParams[3], expectedId);
        resolve();
      });
    });
  }
});
