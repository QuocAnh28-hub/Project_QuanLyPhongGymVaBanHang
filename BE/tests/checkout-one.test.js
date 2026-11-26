const { test } = require('node:test');
const assert = require('node:assert/strict');

let role = 'STAFF';
let activeToday = [
  { CheckInID: 10, HoiVienID: 2, TrangThai: 'CHECKED_IN', ThoiGianCheckOut: null },
  { CheckInID: 11, HoiVienID: 3, TrangThai: 'CHECKED_IN', ThoiGianCheckOut: null },
];
let exitsToday = 0;
let checkinUpdated = false;

function handleQuery(sql) {
  if (sql.includes('SELECT TaiKhoanID, Email, VaiTro')) {
    return [[{ TaiKhoanID: 5, Email: 'staff@gym.test', VaiTro: role, TrangThai: 'ACTIVE' }]];
  }
  if (sql.startsWith('CREATE TABLE')) {
    return [{ affectedRows: 1 }];
  }
  if (sql.includes('COUNT(*) AS total')) {
    return [[{
      total: activeToday.length,
      activeToday: activeToday.length,
      rowCheckedOut: 0,
    }]];
  }
  if (sql.includes('FROM demkhachngay')) {
    return [exitsToday > 0 ? [{ SoKhachRa: exitsToday }] : []];
  }
  if (sql.startsWith('INSERT INTO demkhachngay')) {
    exitsToday += 1;
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith('UPDATE checkin')) {
    checkinUpdated = true;
    return [{ affectedRows: 1 }];
  }
  return [[]];
}

const dbPath = require.resolve('../common/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query(sql, params, callback) {
      if (typeof params === 'function') {
        callback = params;
        params = [];
      }
      callback(null, handleQuery(sql, params)[0]);
    },
    promise() {
      return {
        query: async (sql, params) => handleQuery(sql, params),
      };
    },
    getConnection(callback) {
      const q = {
        beginTransaction: async () => {},
        commit: async () => {},
        rollback: async () => {},
        query: async (sql, params) => handleQuery(sql, params),
      };
      callback(null, { promise: () => q, release: () => {} });
    },
  },
};

process.env.AUTH_TOKEN_SECRET = 'checkout-one-test-secret';
const { signToken } = require('../middleware/auth');
const app = require('../app');

test('POST /checkin/admin/checkout-one only decrements daily counter without updating member checkin rows', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/checkin/admin`;
  const headers = { Authorization: `Bearer ${signToken({ TaiKhoanID: 5 })}` };

  try {
    role = 'CUSTOMER';
    assert.equal((await fetch(`${base}/checkout-one`, { method: 'POST', headers })).status, 403);

    role = 'STAFF';
    const occ0 = await (await fetch(`${base}/occupancy`, { headers })).json();
    assert.deepEqual(occ0, { total: 2, present: 2, checkedOut: 0, exitsToday: 0 });

    const first = await fetch(`${base}/checkout-one`, { method: 'POST', headers });
    assert.equal(first.status, 200);
    assert.deepEqual((await first.json()).data.metrics, { total: 2, present: 1, checkedOut: 1, exitsToday: 1 });

    const second = await fetch(`${base}/checkout-one`, { method: 'POST', headers });
    assert.equal(second.status, 200);
    assert.deepEqual((await second.json()).data.metrics, { total: 2, present: 0, checkedOut: 2, exitsToday: 2 });

    const empty = await fetch(`${base}/checkout-one`, { method: 'POST', headers });
    assert.equal(empty.status, 409);

    assert.equal(checkinUpdated, false);
    assert.equal(activeToday.every((row) => row.TrangThai === 'CHECKED_IN'), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
