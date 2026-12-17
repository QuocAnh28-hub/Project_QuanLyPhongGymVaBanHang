const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.AUTH_TOKEN_SECRET = 'phase2-test-auth-secret-with-strong-entropy';
process.env.CHECKIN_TOKEN_SECRET = 'phase2-test-checkin-secret-with-strong-entropy';

const dbState = {
  onQuery: () => [],
  onPromiseQuery: async () => [[]],
};

function makeFakeConnection() {
  const api = {
    beginTransaction: async () => {},
    query: async (sql, params) => dbState.onPromiseQuery(sql, params),
    commit: async () => {},
    rollback: async () => {},
    release() {},
  };
  return { ...api, promise() { return api; } };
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

const { isValidYmdDate, isValidYmdDateTime } = require('../common/controller-helpers');
const Donhang = require('../models/donhang.model');
const Thanhtoan = require('../models/thanhtoan.model');
const Dangkygoitap = require('../models/dangkygoitap.model');
const Checkin = require('../models/checkin.model');
const Lichpt = require('../models/lichpt.model');
const FaceCheckin = require('../models/face-checkin.model');
const DanhmucController = require('../controllers/danhmuc.controller');
const ReportController = require('../controllers/report.controller');
const GoitapController = require('../controllers/goitap.controller');
const LichptController = require('../controllers/lichpt.controller');
const WarehouseReceiptController = require('../controllers/warehouse-receipt.controller');
const ShopCheckoutController = require('../controllers/shop-checkout.controller');
const aiAgent = require('../services/ai-agent.service');

function mockRes() {
  const state = { statusCode: 200, body: null };
  return {
    state,
    status(code) { state.statusCode = code; return this; },
    json(data) { state.body = data; return this; },
  };
}

test('CSDL.sql, migrations, table casing and dead backup cleanup are consistent', () => {
  const root = path.join(__dirname, '../..');
  const csdl = fs.readFileSync(path.join(root, 'CSDL.sql'), 'utf8');
  assert.match(csdl, /^CREATE DATABASE IF NOT EXISTS gym_management[\s\S]*?;/m);

  for (const table of [
    'taikhoan', 'hoivien', 'nhanvien', 'goitap', 'GoiTapThoiHan', 'QuyenLoiGoiTap',
    'dangkygoitap', 'maqr', 'checkin', 'cauhinhcheckin', 'hoivienkhuonmat', 'nhatkynhandien',
    'demkhachngay', 'pt', 'lichpt', 'thuept', 'kho', 'danhmuc', 'sanpham', 'tonkho',
    'giohang', 'chitietgiohang', 'donhang', 'chitietdonhang', 'phieunhap', 'chitietphieunhap',
    'thanhtoan', 'hoadon', 'shopcheckout', 'khuyenmai', 'apdungkhuyenmaidonhang',
    'apdungkhuyenmaigoitap', 'apdungkhuyenmaipt', 'thongbao', 'caidatthongbao', 'maytap',
  ]) {
    assert.match(csdl, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`), `Missing ${table} in CSDL.sql`);
  }

  assert.match(csdl, /GoiTapThoiHanID INT NOT NULL/);
  assert.match(csdl, /MaQRID INT NULL/);
  assert.match(csdl, /PhuongThuc VARCHAR\(20\) NOT NULL DEFAULT 'QR'/);
  assert.match(csdl, /KhoID INT NULL/);

  const warehouseMig = fs.readFileSync(path.join(root, 'BE/sql/migration-warehouse-stock.sql'), 'utf8');
  assert.match(warehouseMig, /information_schema\.COLUMNS/);
  assert.match(warehouseMig, /PREPARE shopcheckout_kho_col_stmt/);

  const voucherCtrl = fs.readFileSync(path.join(root, 'BE/controllers/package-voucher.controller.js'), 'utf8');
  assert.match(voucherCtrl, /FROM goitapthoihan/);

  const regModel = fs.readFileSync(path.join(root, 'BE/models/dangkygoitap.model.js'), 'utf8');
  assert.doesNotMatch(regModel, /ApDungKhuyenMaiGoiTap/);

  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules') return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
  const bakFiles = walk(path.join(root, 'BE')).filter((p) => p.endsWith('.bak'));
  assert.deepEqual(bakFiles, []);
});

test('GET endpoints perform no hidden writes and models contain no runtime DDL', async () => {
  const statements = [];
  dbState.onQuery = (sql) => {
    statements.push(sql.trim());
    return [];
  };
  dbState.onPromiseQuery = async (sql) => {
    statements.push(sql.trim());
    if (sql.includes('FROM cauhinhcheckin')) return [[{ ConfigID: 1, FaceMode: 'OFF', QrEnabled: 1, SimilarityThreshold: 70, DistanceThreshold: 0.55, AutoCapture: 1, RequiredStableHits: 2, CooldownSeconds: 5 }]];
    if (sql.includes('totalActiveMembers')) return [[{ totalActiveMembers: 0, membersWithAvatar: 0, enrolledCount: 0 }]];
    if (sql.includes('AS total')) return [[{ total: 0, activeToday: 0, rowCheckedOut: 0 }]];
    return [[]];
  };

  await new Promise((resolve, reject) => Thanhtoan.getAll((e) => (e ? reject(e) : resolve())));
  await new Promise((resolve, reject) => Dangkygoitap.getAdminAll((e) => (e ? reject(e) : resolve())));
  await new Promise((resolve, reject) => Checkin.getTodayOccupancy((e) => (e ? reject(e) : resolve())));
  await FaceCheckin.getOverview();
  await FaceCheckin.listMembers();

  assert.equal(statements.some((s) => /^(CREATE|ALTER|INSERT|UPDATE|DELETE)\b/i.test(s)), false);
});

test('Donhang.transitionStatus cancels linked pending payment when order is cancelled', async () => {
  const queries = [];
  dbState.onPromiseQuery = async (sql) => {
    queries.push(sql);
    if (sql.includes('FROM donhang o')) {
      return [[{ DonHangID: 12, HoiVienID: 5, TrangThai: 'PENDING', ThanhToanID: 88, TrangThaiThanhToan: 'PENDING' }]];
    }
    return [{ affectedRows: 1 }];
  };

  const updated = await new Promise((resolve, reject) => {
    Donhang.transitionStatus(12, 'CANCELLED', (err, res) => (err ? reject(err) : resolve(res)));
  });

  assert.equal(updated.TrangThai, 'CANCELLED');
  assert.ok(queries.some((q) => q.includes('UPDATE thanhtoan t') && q.includes('"TrangThai" = \'CANCELLED\'')));
});

test('Thanhtoan.confirmPackagePayment clamps late queued start to Today and saves NhanVienID', async () => {
  const recorded = [];
  dbState.onPromiseQuery = async (sql, params) => {
    recorded.push({ sql, params });
    if (sql.startsWith('SELECT * FROM thanhtoan')) {
      return [[{ ThanhToanID: 15, DangKyID: 30, HoiVienID: 9, NhanVienID: null, SoTien: 500000, TrangThai: 'PENDING', NoiDung: 'PACKAGE_ACTIVATION:QUEUE_AFTER_CURRENT' }]];
    }
    if (sql.includes('FROM dangkygoitap d') && sql.includes('goitapthoihan')) {
      return [[{ DangKyID: 30, HoiVienID: 9, NgayBatDau: '2026-09-01', NgayKetThuc: '2026-10-01', TrangThai: 'PENDING', SoThang: 1, ThangTang: 0, Today: '2026-10-15' }]];
    }
    if (sql.includes('SELECT "NhanVienID" FROM nhanvien')) return [[{ NhanVienID: 4 }]];
    if (sql.includes('MaxNgayKetThuc') || sql.includes('MAX(d."NgayKetThuc")')) return [[{ MaxNgayKetThuc: null }]];
    if (sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
    if (sql.startsWith('INSERT INTO hoadon')) return [{ insertId: 91 }];
    if (sql.startsWith('SELECT "HoaDonID"')) return [[{ HoaDonID: 91 }]];
    return [[]];
  };

  const result = await new Promise((resolve, reject) => {
    Thanhtoan.confirmPackagePayment({ paymentId: 15, confirmedByAccountId: 2 }, (err, data) => (err ? reject(err) : resolve(data)));
  });

  assert.equal(result.NgayBatDau, '2026-10-15');
  assert.equal(result.NgayKetThuc, '2026-11-15');
  assert.equal(result.NhanVienID, 4);
  const paymentUpdate = recorded.find((q) => q.sql.startsWith('UPDATE thanhtoan'));
  assert.equal(paymentUpdate.params[0], 4);
});

test('Dangkygoitap.renew uses SQL Today instead of UTC JS clock', async () => {
  dbState.onPromiseQuery = async (sql) => {
    if (sql.includes('FROM dangkygoitap d') && sql.includes('INNER JOIN goitap')) {
      return [[{
        DangKyID: 50,
        HoiVienID: 9,
        GoiTapID: 1,
        GoiTapThoiHanID: 2,
        SoThang: 1,
        ThangTang: 0,
        GiaBan: 500000,
        GoiTapTrangThai: 'ACTIVE',
        ThoiHanTrangThai: 'ACTIVE',
        TaiKhoanID: 5,
        HoiVienTrangThai: 'ACTIVE',
        TaiKhoanTrangThai: 'ACTIVE',
      }]];
    }
    if (sql.includes('"TrangThai" = \'PENDING\'')) return [[]];
    if (sql.includes('MAX(d."NgayKetThuc")')) return [[{ MaxNgayKetThuc: null, Today: '2026-12-03' }]];
    if (sql.includes('INSERT INTO dangkygoitap')) return [{ insertId: 77 }];
    return [[]];
  };

  const renewed = await new Promise((resolve, reject) => {
    Dangkygoitap.renew({ registrationId: 50, authAccountId: 5 }, (err, res) => (err ? reject(err) : resolve(res)));
  });
  assert.equal(renewed.NgayBatDau, '2026-12-03');
  assert.equal(renewed.NgayKetThuc, '2027-01-03');
});

test('Checkin validates QR expiration via SQL NOW() IsExpired flag', async () => {
  dbState.onPromiseQuery = async (sql) => {
    assert.match(sql, /"NgayHetHan" <= NOW\(\)/);
    return [[{ MaQRID: 1, TrangThai: 'ACTIVE', NgayHetHan: '2099-01-01 00:00:00', IsExpired: 1 }]];
  };

  await assert.rejects(
    () => new Promise((resolve, reject) => Checkin.preview({ token: 'v1.test.sig', HoiVienID: 1, DangKyID: 1 }, (e, d) => (e ? reject(e) : resolve(d)))),
    (err) => err.status === 410 && err.code === 'QR_EXPIRED'
  );
});

test('Category-warehouse mapping works without hardcoded warehouse names and saves per-item KhoID', async () => {
  // Invalid category KhoID rejected
  const badCatRes = mockRes();
  DanhmucController.create({ body: { TenDanhMuc: 'Food', KhoID: 'abc' } }, badCatRes);
  assert.equal(badCatRes.state.statusCode, 400);

  // Warehouse receipt rejects category mismatch regardless of warehouse name
  dbState.onPromiseQuery = async (sql) => {
    if (sql.includes('FROM kho')) return [[{ KhoID: 10, TenKho: 'Central Storage A' }]];
    if (sql.includes('FROM nhanvien')) return [[{ NhanVienID: 2 }]];
    if (sql.includes('FROM sanpham')) return [[{ SanPhamID: 5, TenSanPham: 'Mystery Bar', DanhMucID: 9, ExpectedKhoID: 20 }]];
    return [[]];
  };
  const receiptRes = mockRes();
  await WarehouseReceiptController.create({
    body: { KhoID: 10, NhanVienID: 2, items: [{ SanPhamID: 5, SoLuong: 2, DonGia: 10000 }] },
  }, receiptRes);
  assert.equal(receiptRes.state.statusCode, 400);

  // Shop checkout allocates mixed-warehouse items by category KhoID and writes per-item KhoID
  const inserts = [];
  dbState.onPromiseQuery = async (sql, params) => {
    inserts.push({ sql, params });
    if (sql.includes('FROM hoivien h')) return [[{ HoiVienID: 9, HoTen: 'Tester', SoDienThoai: '0912345678', DiaChi: '' }]];
    if (sql.includes('FROM shopcheckout WHERE "HoiVienID"')) return [[]];
    if (sql.includes('FROM giohang g')) {
      return [[
        { SanPhamID: 1, SoLuong: 1, TenSanPham: 'Band', GiaBan: '100.00', DonViTinh: 'Cai', HinhAnh: null, TrangThai: 'ACTIVE', DanhMucTrangThai: 'ACTIVE', ExpectedKhoID: 10, GioHangID: 3 },
        { SanPhamID: 2, SoLuong: 2, TenSanPham: 'Shake', GiaBan: '200.00', DonViTinh: 'Hop', HinhAnh: null, TrangThai: 'ACTIVE', DanhMucTrangThai: 'ACTIVE', ExpectedKhoID: 20, GioHangID: 3 },
      ]];
    }
    if (sql.includes('FROM kho')) return [[{ KhoID: 10, TenKho: 'Storage North' }, { KhoID: 20, TenKho: 'Storage South' }, { KhoID: 30, TenKho: 'Storage East' }]];
    if (sql.includes('FROM tonkho')) return [[{ KhoID: 10, SanPhamID: 1, SoLuongTon: 5 }, { KhoID: 20, SanPhamID: 1, SoLuongTon: 5 }, { KhoID: 20, SanPhamID: 2, SoLuongTon: 5 }]];
    if (sql.includes('GROUP BY COALESCE')) return [[]];
    if (sql.startsWith('INSERT INTO donhang')) return [{ insertId: 70 }];
    if (sql.startsWith('INSERT INTO thanhtoan')) return [{ insertId: 80 }];
    if (sql.includes('WHERE o."DonHangID" = $1')) {
      return [[{ DonHangID: 70, HoiVienID: 9, TongTien: '500.00', TrangThai: 'CONFIRMED', PhuongThucThanhToan: 'TIEN_MAT', TrangThaiThanhToan: 'PENDING', KhoID: 10 }]];
    }
    return [[]];
  };

  const previewRes = mockRes();
  await ShopCheckoutController.preview({ params: { accountId: '5' } }, previewRes);
  assert.equal(previewRes.state.statusCode, 200);

  const createRes = mockRes();
  await ShopCheckoutController.create({
    params: { accountId: '5' },
    body: {
      requestKey: previewRes.state.body.requestKey,
      cartVersion: previewRes.state.body.cartVersion,
      name: 'Tester',
      phone: '0912345678',
      delivery: 'PICKUP',
      paymentMethod: 'TIEN_MAT',
    },
  }, createRes);
  assert.equal(createRes.state.statusCode, 200);
  const lineInserts = inserts.filter((q) => q.sql.startsWith('INSERT INTO chitietdonhang'));
  assert.equal(lineInserts.length, 2);
  assert.equal(lineInserts[0].params[2], 10);
  assert.equal(lineInserts[1].params[2], 20);
});

test('Lichpt distinguishes 404 not found from 409 active bookings (ignoring CANCELLED)', async () => {
  dbState.onQuery = (sql) => {
    if (sql.startsWith('UPDATE lichpt') || sql.startsWith('DELETE FROM lichpt')) {
      assert.match(sql, /thuept\."TrangThai" <> 'CANCELLED'/);
      return { affectedRows: 0 };
    }
    if (sql.startsWith('SELECT "LichPTID" FROM lichpt')) {
      return [];
    }
    return [];
  };

  await assert.rejects(
    () => new Promise((resolve, reject) => Lichpt.update({ TrangThai: 'OFF' }, 999, (e, r) => (e ? reject(e) : resolve(r)))),
    (err) => err.status === 404 && err.code === 'SCHEDULE_NOT_FOUND'
  );

  dbState.onQuery = (sql) => {
    if (sql.startsWith('DELETE FROM lichpt')) return { affectedRows: 0 };
    if (sql.startsWith('SELECT "LichPTID" FROM lichpt')) return [{ LichPTID: 12 }];
    return [];
  };
  await assert.rejects(
    () => new Promise((resolve, reject) => Lichpt.delete(12, (e, r) => (e ? reject(e) : resolve(r)))),
    (err) => err.status === 409 && err.code === 'SCHEDULE_HAS_BOOKINGS'
  );
});

test('Shared validators prevent date rollover; goitap getById validates ID', async () => {
  assert.equal(isValidYmdDate('2026-02-31'), false);
  assert.equal(isValidYmdDateTime('2026-02-31 10:00:00'), false);

  const reportRes = mockRes();
  await ReportController.getAdmin({ query: { from: '2026-02-31', to: '2026-03-01' } }, reportRes);
  assert.equal(reportRes.state.statusCode, 400);

  const lichRes = mockRes();
  LichptController.getAvailableByPT({ params: { PTID: '1' }, query: { from: '2026-02-31' } }, lichRes);
  assert.equal(lichRes.state.statusCode, 400);

  const goitapRes = mockRes();
  GoitapController.getById({ params: { GoiTapID: 'abc' } }, goitapRes);
  assert.equal(goitapRes.state.statusCode, 400);
});

test('AI Agent filters active categories and promotion start dates cleanly', async () => {
  const seen = [];
  dbState.onPromiseQuery = async (sql) => {
    seen.push(sql);
    return [[]];
  };

  await aiAgent.executeTool('getActiveProducts', {}, 1);
  await aiAgent.executeTool('getActivePromotions', {}, 1);

  assert.ok(seen.some((s) => s.includes('FROM sanpham s') && s.includes('d."TrangThai" = \'ACTIVE\'')));
  assert.ok(seen.some((s) => s.includes('FROM khuyenmai') && s.includes('"NgayBatDau" <= NOW()')));
});

test('FaceCheckin independently enforces DistanceThreshold and SimilarityThreshold', async () => {
  const storedVec = Array.from({ length: 128 }, () => 0);
  // 128 dims where diff per dim = 0.035355 -> Euclidean distance ~= 0.40 -> similarity ~= 78.18%
  const probe040 = Array.from({ length: 128 }, () => 0.4 / Math.sqrt(128));
  let simThresh = 70;
  let distThresh = 0.55;

  dbState.onPromiseQuery = async (sql) => {
    if (sql.includes('FROM cauhinhcheckin')) {
      return [[{ ConfigID: 1, FaceMode: 'FACE_VERIFY', QrEnabled: 1, SimilarityThreshold: simThresh, DistanceThreshold: distThresh, AutoCapture: 1, RequiredStableHits: 2, CooldownSeconds: 5 }]];
    }
    if (sql.includes('FROM hoivienkhuonmat km')) {
      return [[{ HoiVienID: 8, HoTen: 'Face User', EmbeddingJson: JSON.stringify(storedVec) }]];
    }
    if (sql.includes('FROM hoivien hv')) {
      return [[{ HoiVienID: 8, TaiKhoanID: 21, HoTen: 'Face User', SoDienThoai: '0912345678', AnhDaiDien: '/uploads/members/a.png', TrangThaiHoiVien: 'ACTIVE', TrangThaiTaiKhoan: 'ACTIVE' }]];
    }
    if (sql.includes('FROM dangkygoitap dk')) {
      return [[{ DangKyID: 1, TrangThaiDangKy: 'ACTIVE', NgayBatDau: '2026-01-01', NgayKetThuc: '2099-01-01', SoNgayConLai: 100, TinhTrangNgay: 'OK', TenGoi: 'Gold', TrangThaiThanhToan: 'SUCCESS' }]];
    }
    return [[]];
  };

  // Case 1: DistanceThreshold tightened to 0.35 rejects distance 0.40 with distance reason even though similarity ~78% >= 60%
  simThresh = 60;
  distThresh = 0.35;
  const distRejected = await FaceCheckin.recognize(probe040);
  assert.equal(distRejected.matched, false);
  assert.match(distRejected.reason, /ngưỡng khoảng cách/);

  // Case 2: SimilarityThreshold tightened to 85% rejects distance 0.40 even when DistanceThreshold = 0.55
  simThresh = 85;
  distThresh = 0.55;
  const simRejected = await FaceCheckin.recognize(probe040);
  assert.equal(simRejected.matched, false);
  assert.match(simRejected.reason, /độ tương đồng/);

  // Case 3: Both thresholds satisfied -> matched
  simThresh = 70;
  distThresh = 0.55;
  const matched = await FaceCheckin.recognize(probe040);
  assert.equal(matched.matched, true);
});
