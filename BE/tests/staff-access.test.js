const { test } = require('node:test');
const assert = require('node:assert/strict');

const dbPath = require.resolve('../common/db');
let role = 'STAFF';
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query(sql, params, callback) {
      if (typeof params === 'function') callback = params;
      if (sql.includes('FROM taikhoan')) {
        return callback(null, [{ TaiKhoanID: 12, Email: 'staff@example.test', VaiTro: role, TrangThai: 'ACTIVE' }]);
      }
      if (sql.includes('FROM sanpham')) return callback(null, []);
      if (sql.includes('FROM goitap')) return callback(null, []);
      if (sql.includes('FROM kho')) return callback(null, []);
      if (sql.includes('FROM nhanvien')) return callback(null, []);
      if (sql.includes('FROM phieunhap')) return callback(null, []);
      if (sql.includes('FROM hoadon')) return callback(null, []);
      return callback(null, []);
    },
    promise() {
      return {
        query: async (sql) => {
          if (sql.includes('FROM taikhoan')) return [[{ TaiKhoanID: 12, Email: 'staff@example.test', VaiTro: role, TrangThai: 'ACTIVE' }]];
          return [[]];
        },
      };
    },
  },
};

process.env.AUTH_TOKEN_SECRET = 'staff-access-local-test-secret';
const { signToken } = require('../middleware/auth');
const app = require('../app');

test('STAFF can access required read/operational routes and is blocked from admin-only endpoints', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = {
    Authorization: `Bearer ${signToken({ TaiKhoanID: 12 })}`,
    'Content-Type': 'application/json',
  };

  try {
    role = 'STAFF';

    for (const path of ['/hoivien', '/checkin/admin/today', '/donhang', '/sanpham', '/goitap', '/kho', '/kho/stock', '/phieunhap', '/nhanvien', '/thanhtoan', '/hoadon']) {
      const response = await fetch(`${base}${path}`, { headers });
      assert.notEqual(response.status, 403, `Expected STAFF to be allowed on GET ${path}`);
    }

    for (const [method, path] of [
      ['GET', '/reports/admin'],
      ['GET', '/khuyenmai'],
      ['GET', '/danhmuc'],
      ['GET', '/taikhoan'],
      ['GET', '/auth/admin/employees'],
      ['POST', '/sanpham'],
      ['POST', '/nhanvien'],
      ['POST', '/goitap'],
      ['POST', '/kho'],
      ['POST', '/hoadon'],
    ]) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers,
        ...(method !== 'GET' ? { body: JSON.stringify({}) } : {}),
      });
      assert.equal(response.status, 403, `Expected STAFF to get 403 on ${method} ${path}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
