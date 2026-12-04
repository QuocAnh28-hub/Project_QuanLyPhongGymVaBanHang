const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');

const state = {
  role: 'STAFF',
  orderRow: {
    DonHangID: 55,
    HoiVienID: 12,
    NgayDat: '2026-12-03 10:00:00',
    TongTien: '250000.00',
    TrangThai: 'PENDING',
    DiaChiGiaoHang: null,
    GhiChu: null,
    CachNhan: 'PICKUP',
    TenNguoiNhan: 'Nguyen Van A',
    CheckoutPhone: '0901234567',
    PhiVanChuyen: '0.00',
    PhuongThucThanhToan: 'TIEN_MAT',
    TrangThaiThanhToan: 'PENDING',
    HoaDonID: null,
  },
  orderExists: true,
  memberExists: true,
  receiptExists: true,
};

const dbPath = require.resolve('../common/db');
const handleSql = (sql, params) => {
  if (sql.includes('FROM taikhoan')) {
    return [{ TaiKhoanID: 99, Email: 'tester@example.test', VaiTro: state.role, TrangThai: 'ACTIVE' }];
  }
  if (sql.includes('FROM donhang o') && sql.includes('shopcheckout x')) {
    if (!state.orderExists) return [];
    return [state.orderRow];
  }
  if (sql.includes('FROM `donhang` WHERE `DonHangID` = ?')) {
    return state.orderExists ? [{ ...state.orderRow }] : [];
  }
  if (sql.startsWith('UPDATE donhang SET DiaChiGiaoHang')) {
    state.orderRow.DiaChiGiaoHang = params[0];
    state.orderRow.GhiChu = params[1];
    return { affectedRows: state.orderExists ? 1 : 0 };
  }
  if (sql.includes('FROM chitietdonhang c')) {
    return [{ ChiTietDonHangID: 1, DonHangID: 55, SanPhamID: 3, KhoID: 1, SoLuong: 2, DonGia: '125000.00', ThanhTien: '250000.00', TenSanPham: 'Whey' }];
  }
  if (sql.includes('FROM `hoivien` WHERE `HoiVienID` = ?')) {
    return state.memberExists ? [{ HoiVienID: 12 }] : [];
  }
  if (sql.includes('FROM `phieunhap` WHERE `PhieuNhapID` = ?')) {
    return state.receiptExists ? [{ PhieuNhapID: 8, KhoID: 1, TrangThai: 'PENDING' }] : [];
  }
  return [];
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query(sql, params, cb) {
      const callback = typeof params === 'function' ? params : cb;
      const args = typeof params === 'function' ? [] : params;
      callback(null, handleSql(sql, args));
    },
    promise() {
      return {
        query: async (sql, params = []) => [handleSql(sql, params)],
      };
    },
  },
};

process.env.AUTH_TOKEN_SECRET = 'phase3-admin-contract-test-secret-key';
const { signToken } = require('../middleware/auth');
const app = require('../app');

function dispatch(expressApp, { method = 'GET', reqPath = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const stream = new PassThrough();
    const rawBody = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const lowerHeaders = {};
    for (const [k, v] of Object.entries(headers)) lowerHeaders[k.toLowerCase()] = v;
    if (rawBody !== null && !lowerHeaders['content-type']) lowerHeaders['content-type'] = 'application/json';
    if (rawBody !== null && !lowerHeaders['content-length']) lowerHeaders['content-length'] = String(Buffer.byteLength(rawBody));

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
      try { json = text ? JSON.parse(text) : null; } catch { json = null; }
      resolve({ status: res.statusCode, headers: res.getHeaders(), text, body: json });
      if (typeof cb === 'function') cb();
    };
    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
      if (typeof encoding === 'function') encoding();
      else if (typeof cb === 'function') cb();
      return true;
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
      finish(typeof encoding === 'function' ? encoding : cb);
      return res;
    };
    try {
      expressApp(req, res, (err) => (err ? reject(err) : finish()));
    } catch (err) {
      reject(err);
    }
    process.nextTick(() => {
      if (rawBody !== null) stream.push(rawBody);
      stream.push(null);
    });
  });
}

const send = (reqPath, method = 'GET', body) =>
  dispatch(app, {
    method,
    reqPath,
    headers: { Authorization: `Bearer ${signToken({ TaiKhoanID: 99 })}` },
    body,
  });

test('Admin/Staff order detail & overview endpoints work even when customer checks are skipped and reject CUSTOMER', async () => {
  state.role = 'STAFF';
  state.orderExists = true;

  const overviewRes = await send('/donhang/admin/overview');
  assert.equal(overviewRes.status, 200);
  assert.ok(Array.isArray(overviewRes.body.orders) && Array.isArray(overviewRes.body.members) && Array.isArray(overviewRes.body.products));

  const detailRes = await send('/donhang/55/detail');
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.body.order.DonHangID, 55);
  assert.equal(detailRes.body.checkout.CachNhan, 'PICKUP');
  assert.equal(detailRes.body.checkoutState, 'linked');
  assert.equal(detailRes.body.items.length, 1);

  assert.equal((await send('/donhang/abc/detail')).status, 400);

  state.orderExists = false;
  assert.equal((await send('/donhang/55/detail')).status, 404);

  state.role = 'CUSTOMER';
  state.orderExists = true;
  assert.equal((await send('/donhang/55/detail')).status, 403);
  assert.equal((await send('/donhang/admin/overview')).status, 403);
});

test('PATCH /donhang/:DonHangID/delivery handles PICKUP vs DELIVERY conditionally', async () => {
  state.role = 'STAFF';
  state.orderExists = true;
  state.orderRow.TrangThai = 'PENDING';
  state.orderRow.CachNhan = 'PICKUP';

  const pickupRes = await send('/donhang/55/delivery', 'PATCH', {
    DiaChiGiaoHang: null,
    GhiChu: 'Khach hen lay chieu',
  });
  assert.equal(pickupRes.status, 200);
  assert.equal(pickupRes.body.data.GhiChu, 'Khach hen lay chieu');
  assert.equal(pickupRes.body.data.DiaChiGiaoHang, null);

  state.orderRow.CachNhan = 'DELIVERY';
  const invalidDelivery = await send('/donhang/55/delivery', 'PATCH', {
    DiaChiGiaoHang: '',
    GhiChu: 'Khach doi dia chi',
  });
  assert.equal(invalidDelivery.status, 400);

  const validDelivery = await send('/donhang/55/delivery', 'PATCH', {
    DiaChiGiaoHang: '123 Le Loi Q1',
    GhiChu: 'Giao gio hanh chinh',
  });
  assert.equal(validDelivery.status, 200);
  assert.equal(validDelivery.body.data.DiaChiGiaoHang, '123 Le Loi Q1');
});

test('Member related and warehouse overview/detail endpoints enforce STAFF/ADMIN RBAC', async () => {
  state.role = 'STAFF';
  state.memberExists = true;
  state.receiptExists = true;

  const relatedRes = await send('/hoivien/12/related');
  assert.equal(relatedRes.status, 200);
  for (const key of ['registrations', 'checkins', 'orders', 'bookings', 'packages']) {
    assert.ok(Array.isArray(relatedRes.body[key]), `Expected array ${key}`);
  }

  state.memberExists = false;
  assert.equal((await send('/hoivien/12/related')).status, 404);

  const whOverview = await send('/phieunhap/admin/overview');
  assert.equal(whOverview.status, 200);
  for (const key of ['warehouses', 'receipts', 'lines', 'products', 'employees', 'inventory']) {
    assert.ok(Array.isArray(whOverview.body[key]), `Expected array ${key}`);
  }

  assert.equal((await send('/phieunhap/8/detail')).status, 200);

  state.role = 'CUSTOMER';
  assert.equal((await send('/hoivien/12/related')).status, 403);
  assert.equal((await send('/phieunhap/admin/overview')).status, 403);
  assert.equal((await send('/phieunhap/8/detail')).status, 403);
});
