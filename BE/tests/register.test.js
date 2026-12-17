const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const dbPath = require.resolve('../common/db');
let connection;
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true,
  exports: { promise: () => ({ getConnection: async () => connection }) } };
const register = require('../controllers/register.controller');
const { verifyPassword, isHash } = require('../common/password');
const valid = { name: ' Test Member ', email: ' TEST@example.com ', phone: '+84 912345678', password: 'test12345' };

async function run(body, mode) {
  const calls = [];
  connection = {
    beginTransaction: async () => calls.push('begin'),
    commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'),
    release: () => calls.push('release'),
    query: async (sql, data) => {
      calls.push({ sql, data });
      if (sql.startsWith('SELECT')) return [mode === 'phone' ? [{ HoiVienID: 1 }] : []];
      if (sql.includes('taikhoan')) {
        if (mode === 'email') throw Object.assign(new Error(), { code: '23505' });
        return [{ insertId: 12 }];
      }
      if (mode === 'failure') throw new Error('insert failed');
      return [{ insertId: 34 }];
    },
  };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await register({ body }, res);
  return { res, calls };
}

test('reject invalid input before writing', async () => {
  for (const body of [{}, { ...valid, password: '12345678' }, { ...valid, phone: 'abc' }]) {
    const { res, calls } = await run(body);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(calls, []);
  }
});
function parseInsertRow(call) {
  if (call.data && !Array.isArray(call.data)) return call.data;
  const colMatch = call.sql.match(/\(([^)]+)\)\s+VALUES/i);
  const cols = colMatch ? colMatch[1].split(',').map(c => c.trim().replace(/"/g, '')) : [];
  return Object.fromEntries(cols.map((col, idx) => [col, call.data[idx]]));
}
test('create normalized customer and linked member, without returning password', async () => {
  const { res, calls } = await run({ ...valid, VaiTro: 'ADMIN' });
  assert.equal(res.statusCode, 201);
  const inserts = calls.filter(call => call.sql?.startsWith('INSERT'));
  const accountRow = parseInsertRow(inserts[0]);
  const memberRow = parseInsertRow(inserts[1]);
  assert.equal(accountRow.VaiTro, 'CUSTOMER');
  assert.equal(accountRow.Email, 'test@example.com');
  assert.equal(isHash(accountRow.MatKhau), true);
  assert.equal(await verifyPassword(valid.password, accountRow.MatKhau), true);
  assert.equal(await bcrypt.compare(valid.password, accountRow.MatKhau), true);
  assert.equal(memberRow.TaiKhoanID, 12);
  assert.equal(memberRow.SoDienThoai, '0912345678');
  assert.equal(memberRow.HoTen, 'Test Member');
  assert.ok(!JSON.stringify(res.body).includes(valid.password));
  assert.deepEqual(calls.slice(-2), ['commit', 'release']);
});
test('duplicate email/phone rolls back and returns conflict', async () => {
  for (const mode of ['phone', 'email']) {
    const { res, calls } = await run(valid, mode);
    assert.equal(res.statusCode, 409);
    assert.ok(!calls.includes('commit'));
    assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
  }
});
test('member failure rolls back account creation', async () => {
  const { res, calls } = await run(valid, 'failure');
  assert.equal(res.statusCode, 500);
  assert.ok(!calls.includes('commit'));
  assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
});
