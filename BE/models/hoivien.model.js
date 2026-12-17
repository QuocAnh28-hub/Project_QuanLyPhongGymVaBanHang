const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Hoivien = (hoivien) => {
  this.HoiVienID = hoivien.HoiVienID;
  this.TaiKhoanID = hoivien.TaiKhoanID;
  this.HoTen = hoivien.HoTen;
  this.NgaySinh = hoivien.NgaySinh;
  this.GioiTinh = hoivien.GioiTinh;
  this.SoDienThoai = hoivien.SoDienThoai;
  this.Email = hoivien.Email;
  this.DiaChi = hoivien.DiaChi;
  this.AnhDaiDien = hoivien.AnhDaiDien;
  this.NgayDangKy = hoivien.NgayDangKy;
  this.TrangThai = hoivien.TrangThai;
};

Hoivien.getById = (HoiVienID, callback) => {
  const sqlString = 'SELECT * FROM hoivien WHERE "HoiVienID" = $1';
  db.query(sqlString, [HoiVienID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Hoivien.getAll = (callback) => {
  db.query("SELECT * FROM hoivien", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Hoivien.getProfileByAccount = (accountId, callback) => {
  db.query(
    `SELECT tk."TaiKhoanID", hv."HoiVienID", tk."Email" AS "EmailDangNhap",
       hv."HoTen", TO_CHAR(hv."NgaySinh", 'YYYY-MM-DD') AS "NgaySinh",
       hv."GioiTinh", hv."SoDienThoai", hv."Email", hv."DiaChi", hv."AnhDaiDien",
       hv."ChieuCao", hv."CanNang", hv."MucTieuTheHinh", hv."TrangThai"
     FROM taikhoan tk INNER JOIN hoivien hv ON hv."TaiKhoanID" = tk."TaiKhoanID"
     WHERE tk."TaiKhoanID" = $1 LIMIT 1`,
    [accountId],
    (err, rows) => callback(err, rows?.[0] ?? null),
  );
};

Hoivien.updateProfileByAccount = (accountId, fields, callback) => {
  const { text, values } = buildUpdate("hoivien", fields, "TaiKhoanID", accountId);
  db.query(text, values, (err, result) => {
    if (err) return callback(err);
    if (!Number(result?.affectedRows ?? result?.rowCount ?? 0)) return callback(null, null);
    Hoivien.getProfileByAccount(accountId, callback);
  });
};

Hoivien.getRelatedById = async (HoiVienID) => {
  const pool = db.promise();
  const [members] = await pool.query('SELECT "HoiVienID" FROM hoivien WHERE "HoiVienID" = $1 LIMIT 1', [HoiVienID]);
  if (!members.length) return null;
  const [[registrations], [checkins], [orders], [bookings], [packages]] = await Promise.all([
    pool.query(
      'SELECT "DangKyID", "GoiTapID", "HoiVienID", "NgayDangKy", TO_CHAR("NgayBatDau", \'YYYY-MM-DD\') AS "NgayBatDau", TO_CHAR("NgayKetThuc", \'YYYY-MM-DD\') AS "NgayKetThuc", "TrangThai", "GiaThanhToan" FROM dangkygoitap WHERE "HoiVienID" = $1 ORDER BY "DangKyID" DESC',
      [HoiVienID],
    ),
    pool.query(
      'SELECT "CheckInID", "HoiVienID", "ThoiGianCheckIn", "ThoiGianCheckOut", "TrangThai", "PhuongThuc" FROM checkin WHERE "HoiVienID" = $1 ORDER BY "CheckInID" DESC',
      [HoiVienID],
    ),
    pool.query(
      'SELECT "DonHangID", "HoiVienID", "NgayDat", "TongTien", "TrangThai" FROM donhang WHERE "HoiVienID" = $1 ORDER BY "DonHangID" DESC',
      [HoiVienID],
    ),
    pool.query(
      'SELECT "ThuePTID", "HoiVienID", "PTID", "LichPTID", "NgayDat", "GiaThue", "TrangThai" FROM thuept WHERE "HoiVienID" = $1 ORDER BY "ThuePTID" DESC',
      [HoiVienID],
    ),
    pool.query('SELECT "GoiTapID", "TenGoi" FROM goitap'),
  ]);
  return { registrations, checkins, orders, bookings, packages };
};

Hoivien.insert = (hoivien, callback) => {
  const { text, values } = buildInsert("hoivien", hoivien, { returning: "HoiVienID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { HoiVienID: res?.[0]?.HoiVienID ?? res?.insertId, ...hoivien });
  });
};

Hoivien.update = (hoivien, HoiVienID, callback) => {
  const { text, values } = buildUpdate("hoivien", hoivien, "HoiVienID", HoiVienID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật hoivien thành công" });
  });
};

Hoivien.delete = (HoiVienID, callback) => {
  db.query('DELETE FROM hoivien WHERE "HoiVienID" = $1', [HoiVienID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa hoivien thành công" });
  });
};

module.exports = Hoivien;
