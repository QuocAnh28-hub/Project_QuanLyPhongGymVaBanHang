#!/usr/bin/env node
/**
 * QA-Gym ETL: MySQL -> Supabase PostgreSQL
 *
 * Copies all 36 core tables in topological foreign-key order, preserves primary keys,
 * converts MySQL booleans/JSON/timestamps (Asia/Ho_Chi_Minh), resets IDENTITY sequences,
 * and verifies row count parity across every table.
 *
 * Usage:
 *   node database/supabase/migrate-mysql-to-postgres.js --dry-run
 *   node database/supabase/migrate-mysql-to-postgres.js --verify-only
 *   node database/supabase/migrate-mysql-to-postgres.js [--truncate] [--batch=200]
 *
 * Env:
 *   Uses BE/.env by default for MySQL (DB_HOST, DB_USER, DB_PASSWORD, DB_NAME)
 *   and SUPABASE_DB_URL (or PG_CONNECTION_STRING) for Supabase PostgreSQL.
 */

const path = require('node:path');
const { pathToFileURL } = require('node:url');

function loadEnv() {
  try {
    const dotenv = require(require.resolve('dotenv', {
      paths: [path.resolve(__dirname, '../../BE'), process.cwd()],
    }));
    dotenv.config({ path: path.resolve(__dirname, '../../BE/.env') });
  } catch {
    // Allow running when env vars are injected directly by shell/CI.
  }
}

const MIGRATION_TABLES = [
  // Tier 0: root tables with no FK dependencies
  {
    table: 'taikhoan',
    mysqlCandidates: ['taikhoan'],
    pk: ['TaiKhoanID'],
    identity: 'TaiKhoanID',
    columns: ['TaiKhoanID', 'Email', 'MatKhau', 'VaiTro', 'TrangThai', 'NgayTao'],
    timestamps: ['NgayTao'],
    dependsOn: [],
  },
  {
    table: 'goitap',
    mysqlCandidates: ['goitap'],
    pk: ['GoiTapID'],
    identity: 'GoiTapID',
    columns: ['GoiTapID', 'TenGoi', 'MoTa', 'ThoiHan', 'Gia', 'TrangThai', 'NgayTao'],
    timestamps: ['NgayTao'],
    dependsOn: [],
  },
  {
    table: 'maqr',
    mysqlCandidates: ['maqr'],
    pk: ['MaQRID'],
    identity: 'MaQRID',
    columns: ['MaQRID', 'MaCode', 'NgayTao', 'NgayHetHan', 'TrangThai'],
    timestamps: ['NgayTao', 'NgayHetHan'],
    dependsOn: [],
  },
  {
    table: 'cauhinhcheckin',
    mysqlCandidates: ['cauhinhcheckin'],
    pk: ['ConfigID'],
    identity: null,
    columns: [
      'ConfigID', 'FaceMode', 'QrEnabled', 'SimilarityThreshold',
      'DistanceThreshold', 'AutoCapture', 'RequiredStableHits', 'CooldownSeconds', 'UpdatedAt',
    ],
    booleans: ['QrEnabled', 'AutoCapture'],
    timestamps: ['UpdatedAt'],
    dependsOn: [],
  },
  {
    table: 'demkhachngay',
    mysqlCandidates: ['demkhachngay'],
    pk: ['Ngay'],
    identity: null,
    columns: ['Ngay', 'SoKhachRa', 'UpdatedAt'],
    dates: ['Ngay'],
    timestamps: ['UpdatedAt'],
    dependsOn: [],
  },
  {
    table: 'pt',
    mysqlCandidates: ['pt'],
    pk: ['PTID'],
    identity: 'PTID',
    columns: [
      'PTID', 'HoTen', 'NgaySinh', 'GioiTinh', 'SoDienThoai',
      'Email', 'ChuyenMon', 'KinhNghiem', 'GiaThue', 'AnhDaiDien', 'TrangThai',
    ],
    dates: ['NgaySinh'],
    dependsOn: [],
  },
  {
    table: 'kho',
    mysqlCandidates: ['kho'],
    pk: ['KhoID'],
    identity: 'KhoID',
    columns: ['KhoID', 'TenKho', 'DiaChi', 'MoTa', 'TrangThai'],
    dependsOn: [],
  },
  {
    table: 'khuyenmai',
    mysqlCandidates: ['khuyenmai'],
    pk: ['KhuyenMaiID'],
    identity: 'KhuyenMaiID',
    columns: [
      'KhuyenMaiID', 'MaKhuyenMai', 'TenKhuyenMai', 'PhanTramGiam',
      'SoTienGiam', 'NgayBatDau', 'NgayKetThuc', 'DieuKien', 'TrangThai',
    ],
    timestamps: ['NgayBatDau', 'NgayKetThuc'],
    dependsOn: [],
  },
  {
    table: 'maytap',
    mysqlCandidates: ['maytap'],
    pk: ['MayTapID'],
    identity: 'MayTapID',
    columns: [
      'MayTapID', 'MaMay', 'TenMay', 'NhomMay', 'NhomCo', 'MoTa',
      'HinhAnh', 'SoLuong', 'ViTri', 'TrangThai', 'NgayTao', 'NgayCapNhat',
    ],
    timestamps: ['NgayTao', 'NgayCapNhat'],
    dependsOn: [],
  },

  // Tier 1
  {
    table: 'hoivien',
    mysqlCandidates: ['hoivien'],
    pk: ['HoiVienID'],
    identity: 'HoiVienID',
    columns: [
      'HoiVienID', 'TaiKhoanID', 'HoTen', 'NgaySinh', 'GioiTinh', 'SoDienThoai',
      'Email', 'DiaChi', 'AnhDaiDien', 'ChieuCao', 'CanNang', 'MucTieuTheHinh',
      'NgayDangKy', 'TrangThai',
    ],
    dates: ['NgaySinh'],
    timestamps: ['NgayDangKy'],
    dependsOn: ['taikhoan'],
  },
  {
    table: 'nhanvien',
    mysqlCandidates: ['nhanvien'],
    pk: ['NhanVienID'],
    identity: 'NhanVienID',
    columns: [
      'NhanVienID', 'TaiKhoanID', 'HoTen', 'NgaySinh', 'GioiTinh',
      'SoDienThoai', 'Email', 'ChucVu', 'NgayVaoLam', 'TrangThai',
    ],
    dates: ['NgaySinh', 'NgayVaoLam'],
    dependsOn: ['taikhoan'],
  },
  {
    table: 'goitapthoihan',
    mysqlCandidates: ['GoiTapThoiHan', 'goitapthoihan'],
    pk: ['GoiTapThoiHanID'],
    identity: 'GoiTapThoiHanID',
    columns: ['GoiTapThoiHanID', 'GoiTapID', 'SoThang', 'ThangTang', 'GiaGoc', 'GiaBan', 'TrangThai'],
    dependsOn: ['goitap'],
  },
  {
    table: 'quyenloigoitap',
    mysqlCandidates: ['QuyenLoiGoiTap', 'quyenloigoitap'],
    pk: ['QuyenLoiID'],
    identity: 'QuyenLoiID',
    columns: ['QuyenLoiID', 'GoiTapID', 'MaQuyenLoi', 'TenQuyenLoi', 'MoTa', 'SoLuong', 'ThuTu', 'TrangThai'],
    dependsOn: ['goitap'],
  },
  {
    table: 'lichpt',
    mysqlCandidates: ['lichpt'],
    pk: ['LichPTID'],
    identity: 'LichPTID',
    columns: ['LichPTID', 'PTID', 'NgayLam', 'GioBatDau', 'GioKetThuc', 'TrangThai'],
    dates: ['NgayLam'],
    dependsOn: ['pt'],
  },
  {
    table: 'danhmuc',
    mysqlCandidates: ['danhmuc'],
    pk: ['DanhMucID'],
    identity: 'DanhMucID',
    columns: ['DanhMucID', 'TenDanhMuc', 'MoTa', 'KhoID', 'TrangThai'],
    dependsOn: ['kho'],
  },
  {
    table: 'thongbao',
    mysqlCandidates: ['thongbao'],
    pk: ['ThongBaoID'],
    identity: 'ThongBaoID',
    columns: [
      'ThongBaoID', 'TaiKhoanID', 'Loai', 'DanhMuc', 'TieuDe', 'NoiDung',
      'DoUuTien', 'ActionType', 'ActionPayload', 'NgayTao', 'NgayDoc',
    ],
    jsons: ['ActionPayload'],
    timestamps: ['NgayTao', 'NgayDoc'],
    dependsOn: ['taikhoan'],
  },
  {
    table: 'caidatthongbao',
    mysqlCandidates: ['caidatthongbao'],
    pk: ['TaiKhoanID'],
    identity: null,
    columns: [
      'TaiKhoanID', 'PushEnabled', 'EmailEnabled', 'SmsEnabled',
      'PtReminderEnabled', 'PromotionEnabled', 'TransactionEnabled', 'SystemEnabled',
    ],
    booleans: [
      'PushEnabled', 'EmailEnabled', 'SmsEnabled',
      'PtReminderEnabled', 'PromotionEnabled', 'TransactionEnabled', 'SystemEnabled',
    ],
    dependsOn: ['taikhoan'],
  },

  // Tier 2
  {
    table: 'dangkygoitap',
    mysqlCandidates: ['dangkygoitap'],
    pk: ['DangKyID'],
    identity: 'DangKyID',
    columns: [
      'DangKyID', 'HoiVienID', 'GoiTapID', 'GoiTapThoiHanID',
      'NgayDangKy', 'NgayBatDau', 'NgayKetThuc', 'GiaThanhToan', 'TrangThai',
    ],
    dates: ['NgayBatDau', 'NgayKetThuc'],
    timestamps: ['NgayDangKy'],
    dependsOn: ['hoivien', 'goitap', 'goitapthoihan'],
  },
  {
    table: 'checkin',
    mysqlCandidates: ['checkin'],
    pk: ['CheckInID'],
    identity: 'CheckInID',
    columns: ['CheckInID', 'HoiVienID', 'MaQRID', 'ThoiGianCheckIn', 'ThoiGianCheckOut', 'TrangThai', 'PhuongThuc'],
    timestamps: ['ThoiGianCheckIn', 'ThoiGianCheckOut'],
    dependsOn: ['hoivien', 'maqr'],
  },
  {
    table: 'hoivienkhuonmat',
    mysqlCandidates: ['hoivienkhuonmat'],
    pk: ['HoiVienID'],
    identity: null,
    columns: ['HoiVienID', 'EmbeddingJson', 'AnhNguon', 'UpdatedAt'],
    timestamps: ['UpdatedAt'],
    dependsOn: ['hoivien'],
  },
  {
    table: 'nhatkynhandien',
    mysqlCandidates: ['nhatkynhandien'],
    pk: ['LogID'],
    identity: 'LogID',
    columns: ['LogID', 'HoiVienID', 'KetQua', 'DoTuongDong', 'KhoangCach', 'LyDo', 'CheDo', 'ThoiGian'],
    timestamps: ['ThoiGian'],
    dependsOn: ['hoivien'],
  },
  {
    table: 'thuept',
    mysqlCandidates: ['thuept'],
    pk: ['ThuePTID'],
    identity: 'ThuePTID',
    columns: ['ThuePTID', 'HoiVienID', 'PTID', 'LichPTID', 'NgayDat', 'GiaThue', 'TrangThai', 'GhiChu'],
    timestamps: ['NgayDat'],
    dependsOn: ['hoivien', 'pt', 'lichpt'],
  },
  {
    table: 'sanpham',
    mysqlCandidates: ['sanpham'],
    pk: ['SanPhamID'],
    identity: 'SanPhamID',
    columns: ['SanPhamID', 'DanhMucID', 'TenSanPham', 'MoTa', 'GiaBan', 'DonViTinh', 'HinhAnh', 'TrangThai'],
    dependsOn: ['danhmuc'],
  },
  {
    table: 'phieunhap',
    mysqlCandidates: ['phieunhap'],
    pk: ['PhieuNhapID'],
    identity: 'PhieuNhapID',
    columns: ['PhieuNhapID', 'KhoID', 'NhanVienID', 'NgayNhap', 'TongTien', 'GhiChu', 'TrangThai'],
    timestamps: ['NgayNhap'],
    dependsOn: ['kho', 'nhanvien'],
  },
  {
    table: 'giohang',
    mysqlCandidates: ['giohang'],
    pk: ['GioHangID'],
    identity: 'GioHangID',
    columns: ['GioHangID', 'HoiVienID', 'NgayTao', 'TrangThai'],
    timestamps: ['NgayTao'],
    dependsOn: ['hoivien'],
  },
  {
    table: 'donhang',
    mysqlCandidates: ['donhang'],
    pk: ['DonHangID'],
    identity: 'DonHangID',
    columns: ['DonHangID', 'HoiVienID', 'NgayDat', 'TongTien', 'TrangThai', 'DiaChiGiaoHang', 'GhiChu'],
    timestamps: ['NgayDat'],
    dependsOn: ['hoivien'],
  },

  // Tier 3
  {
    table: 'tonkho',
    mysqlCandidates: ['tonkho'],
    pk: ['KhoID', 'SanPhamID'],
    identity: null,
    columns: ['KhoID', 'SanPhamID', 'SoLuongTon', 'NgayCapNhat'],
    timestamps: ['NgayCapNhat'],
    dependsOn: ['kho', 'sanpham'],
  },
  {
    table: 'chitietphieunhap',
    mysqlCandidates: ['chitietphieunhap'],
    pk: ['ChiTietPhieuNhapID'],
    identity: 'ChiTietPhieuNhapID',
    columns: ['ChiTietPhieuNhapID', 'PhieuNhapID', 'SanPhamID', 'SoLuong', 'DonGia', 'ThanhTien'],
    dependsOn: ['phieunhap', 'sanpham'],
  },
  {
    table: 'chitietgiohang',
    mysqlCandidates: ['chitietgiohang'],
    pk: ['ChiTietGioHangID'],
    identity: 'ChiTietGioHangID',
    columns: ['ChiTietGioHangID', 'GioHangID', 'SanPhamID', 'SoLuong'],
    dependsOn: ['giohang', 'sanpham'],
  },
  {
    table: 'chitietdonhang',
    mysqlCandidates: ['chitietdonhang'],
    pk: ['ChiTietDonHangID'],
    identity: 'ChiTietDonHangID',
    columns: ['ChiTietDonHangID', 'DonHangID', 'SanPhamID', 'KhoID', 'SoLuong', 'DonGia', 'ThanhTien'],
    dependsOn: ['donhang', 'sanpham', 'kho'],
  },
  {
    table: 'thanhtoan',
    mysqlCandidates: ['thanhtoan'],
    pk: ['ThanhToanID'],
    identity: 'ThanhToanID',
    columns: [
      'ThanhToanID', 'DangKyID', 'HoiVienID', 'NhanVienID', 'SoTien',
      'PhuongThucThanhToan', 'NgayThanhToan', 'NoiDung', 'TrangThai',
    ],
    timestamps: ['NgayThanhToan'],
    dependsOn: ['hoivien', 'dangkygoitap', 'nhanvien'],
  },

  // Tier 4
  {
    table: 'hoadon',
    mysqlCandidates: ['hoadon'],
    pk: ['HoaDonID'],
    identity: 'HoaDonID',
    columns: ['HoaDonID', 'ThanhToanID', 'NhanVienID', 'NgayLap', 'TongTien', 'TrangThai'],
    timestamps: ['NgayLap'],
    dependsOn: ['thanhtoan', 'nhanvien'],
  },
  {
    table: 'shopcheckout',
    mysqlCandidates: ['shopcheckout'],
    pk: ['DonHangID'],
    identity: null,
    columns: [
      'DonHangID', 'ThanhToanID', 'HoiVienID', 'KhoID', 'RequestKey',
      'RequestHash', 'TenNguoiNhan', 'SoDienThoai', 'CachNhan', 'PhiVanChuyen',
    ],
    dependsOn: ['donhang', 'thanhtoan', 'hoivien', 'kho'],
  },
  {
    table: 'apdungkhuyenmaidonhang',
    mysqlCandidates: ['apdungkhuyenmaidonhang'],
    pk: ['ApDungKhuyenMaiID'],
    identity: 'ApDungKhuyenMaiID',
    columns: ['ApDungKhuyenMaiID', 'KhuyenMaiID', 'DonHangID', 'SoTienGiam', 'NgayApDung'],
    timestamps: ['NgayApDung'],
    dependsOn: ['khuyenmai', 'donhang'],
  },
  {
    table: 'apdungkhuyenmaigoitap',
    mysqlCandidates: ['apdungkhuyenmaigoitap'],
    pk: ['ApDungKhuyenMaiID'],
    identity: 'ApDungKhuyenMaiID',
    columns: ['ApDungKhuyenMaiID', 'KhuyenMaiID', 'DangKyID', 'SoTienGiam', 'NgayApDung'],
    timestamps: ['NgayApDung'],
    dependsOn: ['khuyenmai', 'dangkygoitap'],
  },
  {
    table: 'apdungkhuyenmaipt',
    mysqlCandidates: ['apdungkhuyenmaipt'],
    pk: ['ApDungKhuyenMaiID'],
    identity: 'ApDungKhuyenMaiID',
    columns: ['ApDungKhuyenMaiID', 'KhuyenMaiID', 'ThuePTID', 'SoTienGiam', 'NgayApDung'],
    timestamps: ['NgayApDung'],
    dependsOn: ['khuyenmai', 'thuept'],
  },
];

function validateTableOrder(specs = MIGRATION_TABLES) {
  const seen = new Set();
  for (const spec of specs) {
    for (const dep of spec.dependsOn || []) {
      if (!seen.has(dep)) {
        throw new Error(`Invalid topological order: "${spec.table}" depends on "${dep}" before it is inserted`);
      }
    }
    seen.add(spec.table);
  }
  return true;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatDateOnly(value) {
  if (value == null) return null;
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : str;
}

function formatVietnamTimestamp(value) {
  if (value == null) return null;
  if (value instanceof Date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(value);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hour = map.hour === '24' ? '00' : map.hour;
    return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}:${map.second}+07:00`;
  }
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}$/.test(str)) {
    return `${str.replace(' ', 'T')}+07:00`;
  }
  return str;
}

function toBoolean(value) {
  if (value == null) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (Buffer.isBuffer(value)) return value[0] !== 0;
  const text = String(value).trim().toLowerCase();
  return text === '1' || text === 'true' || text === 't' || text === 'yes';
}

function parseJsonValue(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'object' && !Buffer.isBuffer(value)) return value;
  const raw = Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function normalizeRow(spec, rawRow) {
  const boolSet = new Set(spec.booleans || []);
  const dateSet = new Set(spec.dates || []);
  const tsSet = new Set(spec.timestamps || []);
  const jsonSet = new Set(spec.jsons || []);

  const normalized = {};
  for (const col of spec.columns) {
    let val = rawRow[col];
    if (val === undefined) {
      const matchedKey = Object.keys(rawRow).find((k) => k.toLowerCase() === col.toLowerCase());
      val = matchedKey ? rawRow[matchedKey] : null;
    }
    if (boolSet.has(col)) val = toBoolean(val);
    else if (dateSet.has(col)) val = formatDateOnly(val);
    else if (tsSet.has(col)) val = formatVietnamTimestamp(val);
    else if (jsonSet.has(col)) val = parseJsonValue(val);
    else if (val === undefined) val = null;

    normalized[col] = val;
  }
  return normalized;
}

function buildUpsertStatement(spec, rows) {
  if (!rows.length) return null;
  const jsonSet = new Set(spec.jsons || []);
  const quotedCols = spec.columns.map((c) => `"${c}"`).join(', ');
  const values = [];
  const tuples = rows.map((row) => {
    const placeholders = spec.columns.map((col) => {
      const val = row[col];
      values.push(jsonSet.has(col) && Array.isArray(val) ? JSON.stringify(val) : val);
      return `$${values.length}`;
    });
    return `(${placeholders.join(', ')})`;
  });

  const conflictTarget = spec.pk.map((k) => `"${k}"`).join(', ');
  const nonPkCols = spec.columns.filter((c) => !spec.pk.includes(c));
  const conflictAction = nonPkCols.length
    ? `DO UPDATE SET ${nonPkCols.map((c) => `"${c}" = EXCLUDED."${c}"`).join(', ')}`
    : 'DO NOTHING';

  const sql =
    `INSERT INTO public.${spec.table} (${quotedCols})\n` +
    `OVERRIDING SYSTEM VALUE\n` +
    `VALUES ${tuples.join(',\n')}\n` +
    `ON CONFLICT (${conflictTarget}) ${conflictAction}`;

  return { sql, values };
}

function buildSequenceResetSql(spec) {
  if (!spec.identity) return null;
  return (
    `SELECT setval(` +
    `pg_get_serial_sequence('public.${spec.table}', '${spec.identity}'), ` +
    `COALESCE((SELECT MAX("${spec.identity}") FROM public.${spec.table}), 1), ` +
    `EXISTS (SELECT 1 FROM public.${spec.table})` +
    `) AS seq_val`
  );
}

function parseCliArgs(argv = process.argv.slice(2)) {
  const args = {
    dryRun: false,
    verifyOnly: false,
    truncate: false,
    batchSize: 200,
    onlyTables: null,
  };
  for (const token of argv) {
    if (token === '--dry-run') args.dryRun = true;
    else if (token === '--verify-only') args.verifyOnly = true;
    else if (token === '--truncate') args.truncate = true;
    else if (token.startsWith('--batch=')) {
      const n = Number(token.slice('--batch='.length));
      if (Number.isInteger(n) && n >= 1 && n <= 1000) args.batchSize = n;
    } else if (token.startsWith('--tables=')) {
      args.onlyTables = new Set(
        token.slice('--tables='.length).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
      );
    }
  }
  return args;
}

function resolvePostgresClient(pgUrl) {
  try {
    const postgresExport = require(require.resolve('postgres', {
      paths: [path.resolve(__dirname, '../../BE'), process.cwd()],
    }));
    const postgresLib = typeof postgresExport === 'function' ? postgresExport : postgresExport?.default;
    if (typeof postgresLib !== 'function') {
      throw new TypeError('Driver "postgres" không export hàm khởi tạo kết nối hợp lệ.');
    }
    const isLocal = /@(?:localhost|127\.0\.0\.1|host\.docker\.internal)(?::\d+)?\//i.test(pgUrl) ||
      /[?&]sslmode=disable\b/i.test(pgUrl);
    const isPooled = /:6543(?:\/|\?|$)/.test(pgUrl) ||
      /pooler\.supabase\.com/i.test(pgUrl) ||
      /[?&]pgbouncer=true\b/i.test(pgUrl);
    const sql = postgresLib(pgUrl, {
      ssl: isLocal ? false : 'require',
      prepare: !isPooled,
      connect_timeout: 15,
      max: 1,
    });
    return {
      options: sql.options,
      query: (text, params = []) => sql.unsafe(text, params),
      begin: (fn) => sql.begin((tx) => fn({ query: (text, params = []) => tx.unsafe(text, params) })),
      close: () => sql.end({ timeout: 5 }),
    };
  } catch (err) {
    if (err.code !== 'MODULE_NOT_FOUND') throw err;
  }

  try {
    const { Pool } = require(require.resolve('pg', {
      paths: [path.resolve(__dirname, '../../BE'), process.cwd()],
    }));
    const pool = new Pool({
      connectionString: pgUrl,
      ssl: pgUrl.includes('localhost') || pgUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    });
    return {
      query: async (text, params = []) => (await pool.query(text, params)).rows,
      begin: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn({
            query: async (text, params = []) => (await client.query(text, params)).rows,
          });
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  } catch {
    throw new Error(
      'Chưa cài driver PostgreSQL ("postgres" hoặc "pg"). Hãy chạy: npm --prefix BE install postgres'
    );
  }
}

async function resolveMysqlTableMap(mysqlConn, databaseName) {
  const [rows] = await mysqlConn.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
    [databaseName]
  );
  const byLower = new Map();
  for (const row of rows) {
    byLower.set(String(row.TABLE_NAME).toLowerCase(), row.TABLE_NAME);
  }
  return byLower;
}

async function migrateDatabase({ mysqlConn, pgClient, databaseName, options = {}, logger = console }) {
  validateTableOrder(MIGRATION_TABLES);
  const args = { dryRun: false, verifyOnly: false, truncate: false, batchSize: 200, onlyTables: null, ...options };
  const tableSpecs = args.onlyTables
    ? MIGRATION_TABLES.filter((spec) => args.onlyTables.has(spec.table))
    : MIGRATION_TABLES;

  const mysqlTables = await resolveMysqlTableMap(mysqlConn, databaseName);
  const report = [];

  if (!args.dryRun && !args.verifyOnly) {
    if (args.truncate) {
      const truncateTargets = [...tableSpecs].reverse().map((s) => `public.${s.table}`).join(', ');
      await pgClient.query(`TRUNCATE TABLE ${truncateTargets} RESTART IDENTITY CASCADE`);
      logger.log(`[TRUNCATE] Cleared ${tableSpecs.length} target tables in Postgres`);
    }

    for (const spec of tableSpecs) {
      const mysqlName = spec.mysqlCandidates.find((c) => mysqlTables.has(c.toLowerCase()));
      const actualMysqlTable = mysqlName ? mysqlTables.get(mysqlName.toLowerCase()) : null;
      if (!actualMysqlTable) {
        logger.log(`[SKIP] MySQL table not found for ${spec.table}`);
        report.push({ table: spec.table, sourceCount: 0, targetCount: 0, skipped: true });
        continue;
      }

      const [rawRows] = await mysqlConn.query(`SELECT * FROM \`${actualMysqlTable}\``);
      const normalizedRows = rawRows.map((row) => normalizeRow(spec, row));

      await pgClient.begin(async (tx) => {
        for (let offset = 0; offset < normalizedRows.length; offset += args.batchSize) {
          const chunk = normalizedRows.slice(offset, offset + args.batchSize);
          const stmt = buildUpsertStatement(spec, chunk);
          if (stmt) await tx.query(stmt.sql, stmt.values);
        }
        const seqSql = buildSequenceResetSql(spec);
        if (seqSql) await tx.query(seqSql);
      });

      logger.log(`[MIGRATED] ${spec.table}: ${normalizedRows.length} rows`);
    }
  }

  let mismatches = 0;
  for (const spec of tableSpecs) {
    const mysqlName = spec.mysqlCandidates.find((c) => mysqlTables.has(c.toLowerCase()));
    const actualMysqlTable = mysqlName ? mysqlTables.get(mysqlName.toLowerCase()) : null;
    const sourceCount = actualMysqlTable
      ? Number((await mysqlConn.query(`SELECT COUNT(*) AS cnt FROM \`${actualMysqlTable}\``))[0][0].cnt)
      : 0;

    let targetCount = null;
    if (!args.dryRun && pgClient) {
      const pgRows = await pgClient.query(`SELECT COUNT(*)::int AS cnt FROM public.${spec.table}`);
      targetCount = Number(pgRows[0].cnt);
      if (sourceCount !== targetCount) {
        mismatches += 1;
        logger.error(`[MISMATCH] ${spec.table}: MySQL=${sourceCount} vs Postgres=${targetCount}`);
      } else {
        logger.log(`[VERIFY] ${spec.table}: ${sourceCount} rows matched`);
      }
    } else {
      logger.log(`[DRY-RUN] ${spec.table}: source MySQL count = ${sourceCount}`);
    }

    report.push({ table: spec.table, sourceCount, targetCount, matched: targetCount === null || sourceCount === targetCount });
  }

  return { report, mismatches };
}

async function main() {
  loadEnv();
  const options = parseCliArgs(process.argv.slice(2));
  const mysql = require(require.resolve('mysql2/promise', {
    paths: [path.resolve(__dirname, '../../BE'), process.cwd()],
  }));

  const dbName = process.env.DB_NAME || 'gym_management';
  const pgUrl = process.env.SUPABASE_DB_URL || process.env.PG_CONNECTION_STRING || '';
  if (!options.dryRun && !pgUrl) {
    throw new Error('Thiếu SUPABASE_DB_URL (hoặc dùng --dry-run để kiểm tra nguồn MySQL).');
  }

  const mysqlConn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: dbName,
  });

  const pgClient = options.dryRun ? null : resolvePostgresClient(pgUrl);
  try {
    const { mismatches } = await migrateDatabase({
      mysqlConn,
      pgClient,
      databaseName: dbName,
      options,
    });
    if (mismatches > 0) {
      process.exitCode = 1;
    } else {
      console.log('ETL completed cleanly.');
    }
  } finally {
    await mysqlConn.end();
    if (pgClient) await pgClient.close();
  }
}

if (require.main && importMetaCheck(require.main.filename)) {
  main().catch((error) => {
    console.error('Migration failed:', error.message);
    process.exit(1);
  });
}

function importMetaCheck(mainFilename) {
  return pathToFileURL(mainFilename).href === pathToFileURL(__filename).href;
}

module.exports = {
  MIGRATION_TABLES,
  validateTableOrder,
  formatDateOnly,
  formatVietnamTimestamp,
  toBoolean,
  parseJsonValue,
  normalizeRow,
  buildUpsertStatement,
  buildSequenceResetSql,
  parseCliArgs,
  resolvePostgresClient,
  migrateDatabase,
};
