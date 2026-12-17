const db = require("../common/db");

const VN_TODAY = `(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
const VN_FROM = `($1::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
const VN_TO = `($2::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;

exports.getAdmin = async (from, to) => {
  const q = db.promise();
  const range = [from, to];
  const one = async (sql, params = range) => (await q.query(sql, params))[0];
  const [
    revenue,
    revenueByDay,
    revenueByMethod,
    members,
    checkins,
    checkinsByDay,
    peakHours,
    shop,
    topProducts,
    pt,
    topTrainers,
  ] = await Promise.all([
    one(`SELECT COALESCE(SUM(tt."SoTien"), 0)::float8 AS total,
      COALESCE(SUM(CASE WHEN tt."DangKyID" IS NOT NULL THEN tt."SoTien" ELSE 0 END), 0)::float8 AS package,
      COALESCE(SUM(CASE WHEN sc."DonHangID" IS NOT NULL THEN tt."SoTien" ELSE 0 END), 0)::float8 AS shop
      FROM thanhtoan tt LEFT JOIN shopcheckout sc ON sc."ThanhToanID" = tt."ThanhToanID"
      WHERE tt."TrangThai" = 'SUCCESS' AND tt."NgayThanhToan" >= ${VN_FROM} AND tt."NgayThanhToan" < ${VN_TO}`),
    one(`SELECT TO_CHAR((tt."NgayThanhToan" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS date,
      COALESCE(SUM(tt."SoTien"), 0)::float8 AS amount
      FROM thanhtoan tt
      WHERE tt."TrangThai" = 'SUCCESS' AND tt."NgayThanhToan" >= ${VN_FROM} AND tt."NgayThanhToan" < ${VN_TO}
      GROUP BY (tt."NgayThanhToan" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      ORDER BY date`),
    one(`SELECT tt."PhuongThucThanhToan" AS method, COALESCE(SUM(tt."SoTien"), 0)::float8 AS amount
      FROM thanhtoan tt
      WHERE tt."TrangThai" = 'SUCCESS' AND tt."NgayThanhToan" >= ${VN_FROM} AND tt."NgayThanhToan" < ${VN_TO}
      GROUP BY tt."PhuongThucThanhToan"
      ORDER BY amount DESC`),
    one(
      `SELECT COUNT(*)::int AS total,
        COALESCE(SUM(CASE WHEN "TrangThai" = 'ACTIVE' THEN 1 ELSE 0 END), 0)::int AS active,
        COALESCE(SUM(CASE WHEN "NgayDangKy" >= ${VN_FROM} AND "NgayDangKy" < ${VN_TO} THEN 1 ELSE 0 END), 0)::int AS "newMembers",
        (SELECT COUNT(*)::int FROM dangkygoitap WHERE "NgayDangKy" >= ($3::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND "NgayDangKy" < ($4::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')) AS "newRegistrations",
        (SELECT COUNT(*)::int FROM dangkygoitap WHERE "TrangThai" = 'ACTIVE' AND "NgayKetThuc" BETWEEN ${VN_TODAY} AND (${VN_TODAY} + 7)) AS expiring,
        (SELECT COUNT(*)::int FROM dangkygoitap WHERE "TrangThai" = 'EXPIRED' OR "NgayKetThuc" < ${VN_TODAY}) AS expired
      FROM hoivien`,
      [from, to, from, to],
    ),
    one(`SELECT COUNT(*)::int AS total,
      COALESCE(SUM(CASE WHEN "TrangThai" = 'CHECKED_IN' THEN 1 ELSE 0 END), 0)::int AS "checkedIn",
      COALESCE(SUM(CASE WHEN "TrangThai" = 'CHECKED_OUT' THEN 1 ELSE 0 END), 0)::int AS "checkedOut"
      FROM checkin WHERE "ThoiGianCheckIn" >= ${VN_FROM} AND "ThoiGianCheckIn" < ${VN_TO}`),
    one(`SELECT TO_CHAR(("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS date, COUNT(*)::int AS count
      FROM checkin WHERE "ThoiGianCheckIn" >= ${VN_FROM} AND "ThoiGianCheckIn" < ${VN_TO}
      GROUP BY ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      ORDER BY date`),
    one(`SELECT EXTRACT(HOUR FROM ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS hour, COUNT(*)::int AS count
      FROM checkin WHERE "ThoiGianCheckIn" >= ${VN_FROM} AND "ThoiGianCheckIn" < ${VN_TO}
      GROUP BY EXTRACT(HOUR FROM ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh'))
      ORDER BY count DESC, hour
      LIMIT 3`),
    one(`SELECT COUNT(*)::int AS total,
      COALESCE(SUM(CASE WHEN o."TrangThai" = 'COMPLETED' THEN 1 ELSE 0 END), 0)::int AS completed,
      COALESCE(SUM(CASE WHEN o."TrangThai" = 'CANCELLED' THEN 1 ELSE 0 END), 0)::int AS cancelled,
      COALESCE(SUM(CASE WHEN tt."TrangThai" = 'SUCCESS' THEN tt."SoTien" ELSE 0 END), 0)::float8 AS revenue
      FROM donhang o
      LEFT JOIN shopcheckout sc ON sc."DonHangID" = o."DonHangID"
      LEFT JOIN thanhtoan tt ON tt."ThanhToanID" = sc."ThanhToanID"
      WHERE o."NgayDat" >= ${VN_FROM} AND o."NgayDat" < ${VN_TO}`),
    one(`SELECT sp."SanPhamID", sp."TenSanPham", COALESCE(SUM(ct."SoLuong"), 0)::int AS quantity
      FROM chitietdonhang ct
      JOIN donhang o ON o."DonHangID" = ct."DonHangID"
      JOIN sanpham sp ON sp."SanPhamID" = ct."SanPhamID"
      WHERE o."NgayDat" >= ${VN_FROM} AND o."NgayDat" < ${VN_TO} AND o."TrangThai" <> 'CANCELLED'
      GROUP BY sp."SanPhamID", sp."TenSanPham"
      ORDER BY quantity DESC
      LIMIT 5`),
    one(`SELECT COUNT(*)::int AS total,
      COALESCE(SUM(CASE WHEN "TrangThai" = 'PENDING' THEN 1 ELSE 0 END), 0)::int AS pending,
      COALESCE(SUM(CASE WHEN "TrangThai" = 'CONFIRMED' THEN 1 ELSE 0 END), 0)::int AS confirmed,
      COALESCE(SUM(CASE WHEN "TrangThai" = 'COMPLETED' THEN 1 ELSE 0 END), 0)::int AS completed,
      COALESCE(SUM(CASE WHEN "TrangThai" = 'CANCELLED' THEN 1 ELSE 0 END), 0)::int AS cancelled
      FROM thuept WHERE "NgayDat" >= ${VN_FROM} AND "NgayDat" < ${VN_TO}`),
    one(`SELECT p."PTID", p."HoTen", COUNT(*)::int AS rentals
      FROM thuept t
      JOIN pt p ON p."PTID" = t."PTID"
      WHERE t."NgayDat" >= ${VN_FROM} AND t."NgayDat" < ${VN_TO}
      GROUP BY p."PTID", p."HoTen"
      ORDER BY rentals DESC
      LIMIT 5`),
  ]);
  return {
    range: { from, to },
    revenue: { ...revenue[0], pt: null },
    revenueByDay,
    revenueByMethod,
    members: members[0],
    checkins: checkins[0],
    checkinsByDay,
    peakHours,
    shop: shop[0],
    topProducts,
    pt: pt[0],
    topTrainers,
  };
};
