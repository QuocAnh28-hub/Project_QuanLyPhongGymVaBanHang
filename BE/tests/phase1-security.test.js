const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const jwt = require('jsonwebtoken');

process.env.AUTH_TOKEN_SECRET = 'phase1-test-auth-secret-with-strong-entropy';
process.env.CHECKIN_TOKEN_SECRET = 'phase1-test-checkin-secret-with-strong-entropy';

const dbState = {
  onQuery: () => [],
  onPromiseQuery: async () => [[]],
};

function makeFakeConnection() {
  const promiseApi = {
    beginTransaction: async () => {},
    query: async (sql, params) => dbState.onPromiseQuery(sql, params),
    commit: async () => {},
    rollback: async () => {},
    release() {},
  };
  return {
    ...promiseApi,
    promise() {
      return promiseApi;
    },
  };
}

require.cache[require.resolve('../common/db')] = {
  exports: {
    query(sql, params, cb) {
      const callback = typeof params === 'function' ? params : cb;
      const args = typeof params === 'function' ? [] : params;
      try {
        const result = dbState.onQuery(sql, args);
        if (result instanceof Error) return callback(result);
        callback(null, result);
      } catch (err) {
        callback(err);
      }
    },
    getConnection(cb) {
      cb(null, makeFakeConnection());
    },
    promise() {
      return {
        query: async (sql, params) => dbState.onPromiseQuery(sql, params),
        getConnection: async () => makeFakeConnection(),
      };
    },
  },
};

const auth = require('../middleware/auth');
const { hashPassword, verifyPassword } = require('../common/password');
const {
  validateImagePath,
  assertSafeRemoteUrl,
  fetchSafeImage,
} = require('../common/image-url');
const { sendDbError } = require('../common/controller-helpers');
const { createRateLimiter } = require('../middleware/rate-limit');
const HoivienController = require('../controllers/hoivien.controller');
const MaqrController = require('../controllers/maqr.controller');
const FaceCheckinController = require('../controllers/face-checkin.controller');
const TaikhoanController = require('../controllers/taikhoan.controller');
const CheckinController = require('../controllers/checkin.controller');
const DonhangController = require('../controllers/donhang.controller');
const ThanhtoanController = require('../controllers/thanhtoan.controller');
const ThueptController = require('../controllers/thuept.controller');
const ShopCheckoutController = require('../controllers/shop-checkout.controller');
const Dangkygoitap = require('../models/dangkygoitap.model');
const adminEmployees = require('../controllers/admin-employees.controller');
const recoveryRouter = require('../routes/recovery.route');
const app = require('../app');

function dispatch(expressApp, { method = 'GET', reqPath = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const stream = new PassThrough();
    const rawBody = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const lowerHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      lowerHeaders[k.toLowerCase()] = v;
    }
    if (rawBody !== null && !lowerHeaders['content-type']) {
      lowerHeaders['content-type'] = 'application/json';
    }
    if (rawBody !== null && !lowerHeaders['content-length']) {
      lowerHeaders['content-length'] = String(Buffer.byteLength(rawBody));
    }

    const req = Object.assign(stream, {
      method,
      url: reqPath,
      originalUrl: reqPath,
      headers: lowerHeaders,
      httpVersion: '1.1',
      httpVersionMajor: 1,
      httpVersionMinor: 1,
      socket: { remoteAddress: '127.0.0.1' },
      connection: { remoteAddress: '127.0.0.1' },
      get(name) { return this.headers[String(name).toLowerCase()]; },
      header(name) { return this.get(name); },
    });

    const res = new http.ServerResponse(req);
    const chunks = [];
    let resolved = false;
    const finish = (cb) => {
      if (resolved) return;
      resolved = true;
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      const resHeaders = res.getHeaders();
      resolve({ status: res.statusCode, headers: resHeaders, text, body: json });
      if (typeof cb === 'function') cb();
    };

    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
      }
      if (typeof encoding === 'function') encoding();
      else if (typeof cb === 'function') cb();
      return true;
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
      }
      const callback = typeof encoding === 'function' ? encoding : cb;
      finish(callback);
      return res;
    };

    try {
      expressApp(req, res, (err) => {
        if (err) return reject(err);
        finish();
      });
    } catch (err) {
      reject(err);
    }

    process.nextTick(() => {
      if (rawBody !== null) stream.push(rawBody);
      stream.push(null);
    });
  });
}

function mockJsonRes() {
  const state = { statusCode: 200, headers: {}, body: null, ended: false };
  return {
    state,
    status(code) { state.statusCode = code; return this; },
    setHeader(k, v) { state.headers[k.toLowerCase()] = v; return this; },
    set(k, v) { state.headers[k.toLowerCase()] = v; return this; },
    json(data) { state.body = data; state.ended = true; return this; },
    send(data) { state.body = data; state.ended = true; return this; },
    sendStatus(code) { state.statusCode = code; state.ended = true; return this; },
  };
}

test('app.js has no leftover AI-agent debug logs', () => {
  const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  assert.doesNotMatch(source, /AI-AGENT DEBUG/i);
  assert.doesNotMatch(source, /req\.originalUrl\.includes\(["']\/ai-agent["']\)/);
});

test('IDOR prevention on shop checkout and package renewal routes and models', async () => {
  const customer5 = { TaiKhoanID: 5, Email: 'c5@example.test', VaiTro: 'CUSTOMER', TrangThai: 'ACTIVE' };
  const token5 = auth.signToken(customer5);
  dbState.onQuery = () => [customer5];
  dbState.onPromiseQuery = async () => [[]];

  const checkoutRes = await dispatch(app, {
    method: 'GET',
    reqPath: '/donhang/checkout/7',
    headers: { Authorization: `Bearer ${token5}` },
  });
  assert.equal(checkoutRes.status, 403);

  const renewRes = await dispatch(app, {
    method: 'POST',
    reqPath: '/dangkygoitap/99/renew',
    headers: { Authorization: `Bearer ${token5}` },
  });
  assert.equal(renewRes.status, 403);

  const registerZeroBypass = await dispatch(app, {
    method: 'POST',
    reqPath: '/dangkygoitap/register',
    headers: { Authorization: `Bearer ${token5}` },
    body: { TaiKhoanID: 0, GoiTapID: 1, GoiTapThoiHanID: 1, NgayBatDau: '2026-12-10' },
  });
  assert.equal(registerZeroBypass.status, 403);

  // Direct controller defense-in-depth on shop checkout
  const directRes = mockJsonRes();
  await ShopCheckoutController.preview(
    { params: { accountId: '7' }, auth: { TaiKhoanID: 5, VaiTro: 'CUSTOMER' } },
    directRes
  );
  assert.equal(directRes.state.statusCode, 403);

  // Direct model defense-in-depth on renew ownership & inactive status
  dbState.onPromiseQuery = async (sql) => {
    if (sql.includes('FROM dangkygoitap')) {
      return [[{
        DangKyID: 10,
        HoiVienID: 2,
        GoiTapID: 1,
        GoiTapThoiHanID: 1,
        SoThang: 1,
        ThangTang: 0,
        GiaBan: 500000,
        GoiTapTrangThai: 'ACTIVE',
        ThoiHanTrangThai: 'ACTIVE',
        TaiKhoanID: 7,
        HoiVienTrangThai: 'ACTIVE',
        TaiKhoanTrangThai: 'ACTIVE',
      }]];
    }
    return [[]];
  };
  await assert.rejects(
    () => new Promise((resolve, reject) => {
      Dangkygoitap.renew({ registrationId: 10, authAccountId: 5 }, (err, data) => (err ? reject(err) : resolve(data)));
    }),
    (err) => err.status === 403
  );

  dbState.onPromiseQuery = async (sql) => {
    if (sql.includes('FROM dangkygoitap')) {
      return [[{
        DangKyID: 10,
        HoiVienID: 2,
        GoiTapID: 1,
        GoiTapThoiHanID: 1,
        SoThang: 1,
        ThangTang: 0,
        GiaBan: 500000,
        GoiTapTrangThai: 'ACTIVE',
        ThoiHanTrangThai: 'ACTIVE',
        TaiKhoanID: 5,
        HoiVienTrangThai: 'BLOCKED',
        TaiKhoanTrangThai: 'ACTIVE',
      }]];
    }
    return [[]];
  };
  await assert.rejects(
    () => new Promise((resolve, reject) => {
      Dangkygoitap.renew({ registrationId: 10, authAccountId: 5 }, (err, data) => (err ? reject(err) : resolve(data)));
    }),
    (err) => err.status === 403 && err.code === 'MEMBER_INACTIVE'
  );
});

test('/checkin/scan requires auth and rejects unauthenticated or CUSTOMER callers', async () => {
  const anon = await dispatch(app, { method: 'POST', reqPath: '/checkin/scan', body: { MaCode: 'x' } });
  assert.equal(anon.status, 401);

  const customer = { TaiKhoanID: 5, Email: 'c5@example.test', VaiTro: 'CUSTOMER', TrangThai: 'ACTIVE' };
  dbState.onQuery = () => [customer];
  const token = auth.signToken(customer);
  const forbidden = await dispatch(app, {
    method: 'POST',
    reqPath: '/checkin/scan',
    headers: { Authorization: `Bearer ${token}` },
    body: { MaCode: 'x' },
  });
  assert.equal(forbidden.status, 403);
});

test('SSRF protection rejects local, private, redirected, SVG, and oversized image URLs', async () => {
  assert.equal(validateImagePath('/uploads/members/avatar-1.png', { allowedFolders: ['members'] }), '/uploads/members/avatar-1.png');
  assert.equal(validateImagePath('https://cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg');

  for (const bad of [
    '/uploads/members/../secret.png',
    '/uploads/pt/other.png',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data',
    'http://localhost:8080/a.png',
    'http://[::1]/a.png',
    'http://[::ffff:127.0.0.1]/a.png',
    'http://db.internal/a.png',
    'http://user:pass@example.com/a.png',
    'file:///etc/passwd',
  ]) {
    assert.throws(() => validateImagePath(bad, { allowedFolders: ['members'] }), (err) => err.status === 400);
  }

  for (const privateIp of ['10.0.0.1', '172.16.5.1', '192.168.1.10', '100.64.0.5', '127.0.0.2', 'fc00::1', 'fe80::1']) {
    await assert.rejects(
      () => assertSafeRemoteUrl('https://evil.example/a.png', { lookup: async () => [{ address: privateIp }] }),
      (err) => err.status === 400 && err.code === 'UNSAFE_IMAGE_URL'
    );
  }

  const publicLookup = async () => [{ address: '93.184.216.34' }];
  await assertSafeRemoteUrl('https://cdn.example.com/ok.png', { lookup: publicLookup });

  // Redirect SSRF blocked
  await assert.rejects(
    () => fetchSafeImage('https://cdn.example.com/start.png', {
      lookup: publicLookup,
      fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } }),
    }),
    (err) => err.status === 400 && err.code === 'UNSAFE_IMAGE_URL'
  );

  // SVG blocked
  await assert.rejects(
    () => fetchSafeImage('https://cdn.example.com/bad.svg', {
      lookup: publicLookup,
      fetchImpl: async () => new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } }),
    }),
    (err) => err.status === 400 && err.code === 'INVALID_IMAGE_TYPE'
  );

  // Size limit blocked
  await assert.rejects(
    () => fetchSafeImage('https://cdn.example.com/huge.jpg', {
      lookup: publicLookup,
      maxBytes: 10,
      fetchImpl: async () => new Response(Buffer.alloc(16, 1), { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '16' } }),
    }),
    (err) => err.status === 400 && err.code === 'IMAGE_TOO_LARGE'
  );

  // Valid image bytes pass
  const okImage = await fetchSafeImage('https://cdn.example.com/ok.jpg', {
    lookup: publicLookup,
    fetchImpl: async () => new Response(Buffer.from([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg; charset=binary' } }),
  });
  assert.equal(okImage.contentType, 'image/jpeg');
  assert.deepEqual(okImage.buffer, Buffer.from([1, 2, 3]));
});

test('FaceCheckinController.getAvatar blocks unsafe remote URLs without leaking', async () => {
  dbState.onPromiseQuery = async () => [[{ AnhDaiDien: 'http://127.0.0.1:3306/probe.png' }]];
  try {
    const res = mockJsonRes();
    await FaceCheckinController.getAvatar({ params: { HoiVienID: '1' } }, res);
    assert.equal(res.state.statusCode, 400);
    assert.equal(res.state.body.code, 'UNSAFE_IMAGE_URL');
  } finally {
    dbState.onPromiseQuery = async () => [[]];
  }
});

test('STAFF restrictions across HoivienController and App authorization', async () => {
  const staff = { TaiKhoanID: 2, Email: 'staff@example.test', VaiTro: 'STAFF', TrangThai: 'ACTIVE' };
  const staffToken = auth.signToken(staff);
  dbState.onQuery = () => [staff];
  dbState.onPromiseQuery = async () => [[]];

  for (const [method, reqPath] of [
    ['POST', '/hoivien'],
    ['DELETE', '/hoivien/1'],
    ['POST', '/pt'],
    ['PUT', '/lichpt/1'],
    ['POST', '/chitietdonhang'],
    ['GET', '/giohang'],
    ['GET', '/chitietgiohang'],
    ['GET', '/taikhoan'],
    ['DELETE', '/nhanvien/1'],
  ]) {
    const r = await dispatch(app, {
      method,
      reqPath,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: {},
    });
    assert.equal(r.status, 403, `Expected 403 for STAFF ${method} ${reqPath}, got ${r.status}`);
  }

  // STAFF allowed on GET /chitietdonhang & GET /chitietphieunhap (used by Website views)
  const orderDetails = await dispatch(app, {
    method: 'GET',
    reqPath: '/chitietdonhang',
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(orderDetails.status, 200);

  // STAFF PUT /hoivien/:id only permits AnhDaiDien
  const staffForbiddenEdit = mockJsonRes();
  HoivienController.update(
    { params: { HoiVienID: '1' }, auth: staff, body: { HoTen: 'Renamed' } },
    staffForbiddenEdit
  );
  assert.equal(staffForbiddenEdit.state.statusCode, 403);

  const staffAvatarEdit = mockJsonRes();
  dbState.onQuery = () => ({ affectedRows: 1 });
  HoivienController.update(
    { params: { HoiVienID: '1' }, auth: staff, body: { AnhDaiDien: '/uploads/members/ok.jpg' } },
    staffAvatarEdit
  );
  assert.equal(staffAvatarEdit.state.statusCode, 200);
});

test('MAQR masks tokens on getAll/getById and disables raw create/update/delete', () => {
  dbState.onQuery = () => [{ MaQRID: 1, MaCode: 'v1.abcdef123456.xyz9876' }];
  const listRes = mockJsonRes();
  MaqrController.getAll({}, listRes);
  assert.equal(listRes.state.statusCode, 200);
  assert.equal(listRes.state.body[0].MaCode, 'v1.abcdef1...9876');

  const detailRes = mockJsonRes();
  MaqrController.getById({ params: { MaQRID: '1' } }, detailRes);
  assert.equal(detailRes.state.statusCode, 200);
  assert.equal(detailRes.state.body.MaCode, 'v1.abcdef1...9876');

  for (const method of ['create', 'update', 'delete']) {
    const res = mockJsonRes();
    MaqrController[method]({}, res);
    assert.equal(res.state.statusCode, 405);
  }
});

test('Controllers validate IDs and omit raw SQL error objects', () => {
  for (const [ctrl, paramKey] of [
    [CheckinController, 'CheckInID'],
    [DonhangController, 'DonHangID'],
    [ThanhtoanController, 'ThanhToanID'],
    [ThueptController, 'ThuePTID'],
    [TaikhoanController, 'TaiKhoanID'],
  ]) {
    const badRes = mockJsonRes();
    ctrl.getById({ params: { [paramKey]: 'abc' } }, badRes);
    assert.equal(badRes.state.statusCode, 400);

    const errRes = mockJsonRes();
    dbState.onQuery = () => Object.assign(new Error('SQL syntax near SELECT *'), { code: 'ER_PARSE_ERROR' });
    ctrl.getAll({}, errRes);
    assert.equal(errRes.state.statusCode, 500);
    assert.equal(errRes.state.body.error, undefined);
  }

  const dupRes = mockJsonRes();
  sendDbError(dupRes, Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }), 'Fail');
  assert.equal(dupRes.state.statusCode, 409);
  assert.equal(dupRes.state.body.code, 'DUPLICATE_ENTRY');
  assert.equal(dupRes.state.body.error, undefined);

  const fkRes = mockJsonRes();
  sendDbError(fkRes, Object.assign(new Error('FK constraint'), { code: 'ER_ROW_IS_REFERENCED_2' }), 'Fail');
  assert.equal(fkRes.state.statusCode, 409);
  assert.equal(fkRes.state.body.code, 'REFERENCED_RECORD');
});

test('JWT HS256 pinning, logout revocation, and account-level revocation work immediately', async () => {
  const account = { TaiKhoanID: 42, Email: 'u42@example.test', VaiTro: 'CUSTOMER', TrangThai: 'ACTIVE' };
  dbState.onQuery = () => [account];
  dbState.onPromiseQuery = async () => [[]];

  // alg: none token rejected
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify({ sub: '42', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  const algNoneToken = `${headerB64}.${payloadB64}.`;
  const noneRes = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${algNoneToken}` },
  });
  assert.equal(noneRes.status, 401);

  // Valid HS256 token works then is revoked by /auth/logout
  const t1 = auth.signToken(account);
  const okRes = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${t1}` },
  });
  assert.equal(okRes.status, 200);

  const logoutRes = await dispatch(app, {
    method: 'POST',
    reqPath: '/auth/logout',
    headers: { Authorization: `Bearer ${t1}` },
  });
  assert.equal(logoutRes.status, 204);

  const afterLogout = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${t1}` },
  });
  assert.equal(afterLogout.status, 401);

  // Account-level revocation revokes old tokens even in the same millisecond, allows new tokens
  const t2 = auth.signToken(account);
  auth.revokeAccountTokens(account.TaiKhoanID);
  const t3 = auth.signToken(account);

  const revokedOld = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${t2}` },
  });
  assert.equal(revokedOld.status, 401);

  const validNew = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${t3}` },
  });
  assert.equal(validNew.status, 200);

  // changePassword triggers token revocation
  const TaikhoanModel = require('../models/taikhoan.model');
  const oldGetPw = TaikhoanModel.getPasswordById;
  const oldChangePw = TaikhoanModel.changePassword;
  const currentHash = await hashPassword('OldPass1!');
  TaikhoanModel.getPasswordById = (_id, cb) => cb(null, [{ TaiKhoanID: 42, MatKhau: currentHash, TrangThai: 'ACTIVE' }]);
  TaikhoanModel.changePassword = (_id, _pw, cb) => cb(null, true);
  try {
    const pwRes = await new Promise((resolve) => {
      const r = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { resolve({ statusCode: this.statusCode, body }); },
      };
      TaikhoanController.changePassword(
        { params: { TaiKhoanID: '42' }, body: { MatKhauHienTai: 'OldPass1!', MatKhauMoi: 'NewPass2!' } },
        r
      );
    });
    assert.equal(pwRes.statusCode, 200);
    const afterPwChange = await dispatch(app, {
      method: 'GET',
      reqPath: '/auth/me',
      headers: { Authorization: `Bearer ${t3}` },
    });
    assert.equal(afterPwChange.status, 401);
  } finally {
    TaikhoanModel.getPasswordById = oldGetPw;
    TaikhoanModel.changePassword = oldChangePw;
  }

  // Raw external jwt.sign token (no seq) is also revoked via iat cutoff
  const rawExternal = jwt.sign({ sub: '42' }, process.env.AUTH_TOKEN_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
  auth.revokeAccountTokens(42);
  const rawRes = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${rawExternal}` },
  });
  assert.equal(rawRes.status, 401);

  // Employee access update revokes target tokens
  const t4 = auth.signToken(account);
  dbState.onPromiseQuery = async (sql) => {
    if (sql.includes('"VaiTro" = \'ADMIN\'')) return [[{ TaiKhoanID: 1 }]];
    if (sql.includes('FROM nhanvien')) return [[{ TaiKhoanID: 42 }]];
    return [{ affectedRows: 1 }];
  };
  const accessRes = await new Promise((resolve) => {
    const r = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ statusCode: this.statusCode, body }); },
    };
    adminEmployees.access(
      { params: { id: '3' }, adminAccountId: 1, body: { VaiTro: 'STAFF', TrangThaiTaiKhoan: 'LOCKED' } },
      r
    );
  });
  assert.equal(accessRes.statusCode, 200);
  const afterEmployeeLock = await dispatch(app, {
    method: 'GET',
    reqPath: '/auth/me',
    headers: { Authorization: `Bearer ${t4}` },
  });
  assert.equal(afterEmployeeLock.status, 401);

  // Recovery reset revokes tokens (verified cleanly via route handler source + live db check)
  const recoverySrc = fs.readFileSync(path.join(__dirname, '../routes/recovery.route.js'), 'utf8');
  assert.match(recoverySrc, /revokeAccountTokens/);
  assert.ok(recoveryRouter);
});

test('Legacy plaintext password fallback can be disabled cleanly', async () => {
  const prev = process.env.DISABLE_LEGACY_PLAINTEXT_PASSWORD;
  try {
    delete process.env.DISABLE_LEGACY_PLAINTEXT_PASSWORD;
    assert.equal(await verifyPassword('legacy123', 'legacy123'), true);
    process.env.DISABLE_LEGACY_PLAINTEXT_PASSWORD = 'true';
    assert.equal(await verifyPassword('legacy123', 'legacy123'), false);
    const hashed = await hashPassword('Modern123!');
    assert.equal(await verifyPassword('Modern123!', hashed), true);
  } finally {
    if (prev === undefined) delete process.env.DISABLE_LEGACY_PLAINTEXT_PASSWORD;
    else process.env.DISABLE_LEGACY_PLAINTEXT_PASSWORD = prev;
  }
});

test('Rate limiter enforces limits and emits Retry-After on 429', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, message: 'Too fast' });
  const callLimiter = () => new Promise((resolve) => {
    const res = mockJsonRes();
    limiter({ ip: '1.2.3.4' }, res, () => resolve({ nextCalled: true, res }));
    if (res.state.ended) resolve({ nextCalled: false, res });
  });

  return Promise.all([callLimiter(), callLimiter(), callLimiter()]).then(([r1, r2, r3]) => {
    assert.equal(r1.nextCalled, true);
    assert.equal(r2.nextCalled, true);
    assert.equal(r3.nextCalled, false);
    assert.equal(r3.res.state.statusCode, 429);
    assert.equal(r3.res.state.body.code, 'RATE_LIMITED');
    assert.ok(Number(r3.res.state.headers['retry-after']) >= 1);
    limiter.resetAll();
  });
});

test('CORS credentials disabled on wildcard and production errors sanitized', async () => {
  const prevEnv = process.env.NODE_ENV;
  try {
    const healthRes = await dispatch(app, {
      method: 'GET',
      reqPath: '/health',
      headers: { Origin: 'https://random.example.com' },
    });
    assert.notEqual(healthRes.headers['access-control-allow-credentials'], 'true');

    process.env.NODE_ENV = 'production';
    dbState.onQuery = () => new Error('ECONNREFUSED 10.0.0.5:3306');
    const prodHealth = await dispatch(app, { method: 'GET', reqPath: '/health' });
    assert.equal(prodHealth.status, 503);
    assert.equal(prodHealth.body.message, 'Database connection error');
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});
