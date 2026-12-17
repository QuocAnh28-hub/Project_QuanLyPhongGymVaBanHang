const db = require('../common/db');
const { buildInsert, buildUpdate } = require('../common/sql-helpers');

const fields = ['MaKhuyenMai', 'TenKhuyenMai', 'PhanTramGiam', 'SoTienGiam', 'NgayBatDau', 'NgayKetThuc', 'DieuKien', 'TrangThai'];
const values = (data) => Object.fromEntries(fields.filter((key) => data[key] !== undefined).map((key) => [key, data[key]]));

// One row per application. EXISTS avoids counting multiple payment attempts twice.
const usageSql = `
  SELECT x."ApDungKhuyenMaiID", x."KhuyenMaiID", 'PACKAGE'::text AS "Loai", x."DangKyID" AS "ThamChieuID", x."SoTienGiam", x."NgayApDung",
    CASE WHEN d."TrangThai" = 'CANCELLED' THEN 'CANCELLED'
      WHEN EXISTS(SELECT 1 FROM thanhtoan t WHERE t."DangKyID" = x."DangKyID" AND t."TrangThai" = 'SUCCESS') THEN 'SUCCESS'
      WHEN EXISTS(SELECT 1 FROM thanhtoan t WHERE t."DangKyID" = x."DangKyID" AND t."TrangThai" = 'PENDING') THEN 'PENDING'
      WHEN EXISTS(SELECT 1 FROM thanhtoan t WHERE t."DangKyID" = x."DangKyID" AND t."TrangThai" = 'FAILED') THEN 'FAILED'
      WHEN EXISTS(SELECT 1 FROM thanhtoan t WHERE t."DangKyID" = x."DangKyID" AND t."TrangThai" = 'CANCELLED') THEN 'CANCELLED'
      ELSE 'UNVERIFIED' END AS "TinhTrangThanhToan"
  FROM apdungkhuyenmaigoitap x JOIN dangkygoitap d ON d."DangKyID" = x."DangKyID"
  UNION ALL
  SELECT x."ApDungKhuyenMaiID", x."KhuyenMaiID", 'SHOP'::text, x."DonHangID", x."SoTienGiam", x."NgayApDung",
    CASE WHEN o."TrangThai" = 'CANCELLED' THEN 'CANCELLED'
      WHEN EXISTS(SELECT 1 FROM shopcheckout s JOIN thanhtoan t ON t."ThanhToanID" = s."ThanhToanID" WHERE s."DonHangID" = x."DonHangID" AND t."TrangThai" = 'SUCCESS') THEN 'SUCCESS'
      WHEN EXISTS(SELECT 1 FROM shopcheckout s JOIN thanhtoan t ON t."ThanhToanID" = s."ThanhToanID" WHERE s."DonHangID" = x."DonHangID" AND t."TrangThai" = 'PENDING') THEN 'PENDING'
      WHEN EXISTS(SELECT 1 FROM shopcheckout s JOIN thanhtoan t ON t."ThanhToanID" = s."ThanhToanID" WHERE s."DonHangID" = x."DonHangID" AND t."TrangThai" = 'FAILED') THEN 'FAILED'
      WHEN EXISTS(SELECT 1 FROM shopcheckout s JOIN thanhtoan t ON t."ThanhToanID" = s."ThanhToanID" WHERE s."DonHangID" = x."DonHangID" AND t."TrangThai" = 'CANCELLED') THEN 'CANCELLED'
      ELSE 'UNVERIFIED' END
  FROM apdungkhuyenmaidonhang x JOIN donhang o ON o."DonHangID" = x."DonHangID"
  UNION ALL
  SELECT x."ApDungKhuyenMaiID", x."KhuyenMaiID", 'PT'::text, x."ThuePTID", x."SoTienGiam", x."NgayApDung",
    CASE WHEN t."TrangThai" = 'CANCELLED' THEN 'CANCELLED' ELSE 'UNVERIFIED' END
  FROM apdungkhuyenmaipt x JOIN thuept t ON t."ThuePTID" = x."ThuePTID"`;

const stateSql = `CASE WHEN k."TrangThai" = 'INACTIVE' THEN 'STOPPED'
  WHEN k."TrangThai" = 'EXPIRED' OR k."NgayKetThuc" < NOW() THEN 'EXPIRED'
  WHEN k."NgayBatDau" > NOW() THEN 'UPCOMING' ELSE 'ACTIVE' END`;

exports.getById = (id, callback) => db.query('SELECT * FROM khuyenmai WHERE "KhuyenMaiID" = $1', [id], callback);

exports.getAll = (callback) => db.query(
  `SELECT k.*,
    TO_CHAR(k."NgayBatDau" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "NgayBatDau",
    TO_CHAR(k."NgayKetThuc" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "NgayKetThuc",
    ${stateSql} AS "TinhTrang",
    COALESCE(a."LuotSuDung", 0)::int AS "LuotSuDung",
    COALESCE(a."TongSoTienGiam", 0) AS "TongSoTienGiam"
   FROM khuyenmai k
   LEFT JOIN (
     SELECT "KhuyenMaiID", COUNT(*)::int AS "LuotSuDung", SUM("SoTienGiam") AS "TongSoTienGiam"
     FROM (${usageSql}) applied
     WHERE "TinhTrangThanhToan" = 'SUCCESS'
     GROUP BY "KhuyenMaiID"
   ) a ON a."KhuyenMaiID" = k."KhuyenMaiID"
   ORDER BY k."NgayBatDau" DESC, k."KhuyenMaiID" DESC`,
  callback
);

exports.getStats = (callback) => db.query(
  `SELECT COUNT(*)::int AS "SoChuongTrinh",
    COALESCE(SUM(CASE WHEN ${stateSql} = 'ACTIVE' THEN 1 ELSE 0 END), 0)::int AS "DangActive",
    (SELECT COUNT(*)::int FROM (${usageSql}) applied WHERE "TinhTrangThanhToan" = 'SUCCESS') AS "LuotSuDung",
    (SELECT COALESCE(SUM("SoTienGiam"), 0) FROM (${usageSql}) applied WHERE "TinhTrangThanhToan" = 'SUCCESS') AS "TongSoTienGiam"
   FROM khuyenmai k`,
  (e, rows) => callback(e, rows?.[0])
);

exports.getHistory = (callback) => db.query(
  `SELECT a."ApDungKhuyenMaiID", a."KhuyenMaiID", k."MaKhuyenMai", k."TenKhuyenMai",
    a."Loai", a."ThamChieuID", a."SoTienGiam",
    TO_CHAR(a."NgayApDung" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "NgayApDung",
    a."TinhTrangThanhToan"
   FROM (${usageSql}) a
   JOIN khuyenmai k ON k."KhuyenMaiID" = a."KhuyenMaiID"
   ORDER BY a."NgayApDung" DESC, a."ApDungKhuyenMaiID" DESC`,
  callback
);

exports.insert = (data, callback) => {
  const safe = values(data);
  const { text, values: params } = buildInsert('khuyenmai', safe, { returning: 'KhuyenMaiID' });
  db.query(text, params, (e, r) => callback(e, e ? null : { KhuyenMaiID: r?.[0]?.KhuyenMaiID ?? r?.insertId, ...safe }));
};

exports.update = (data, id, callback) => {
  const safe = values(data);
  const { text, values: params } = buildUpdate('khuyenmai', safe, 'KhuyenMaiID', id);
  db.query(text, params, (e, r) => callback(e, e ? null : { KhuyenMaiID: Number(id), ...safe, affectedRows: Number(r?.affectedRows ?? r?.rowCount ?? 0) }));
};

exports.deactivate = (id, callback) => db.query('UPDATE khuyenmai SET "TrangThai" = \'INACTIVE\' WHERE "KhuyenMaiID" = $1', [id], callback);
