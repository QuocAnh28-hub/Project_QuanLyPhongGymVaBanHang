const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Nhanvien = (nhanvien) => {
  this.NhanVienID = nhanvien.NhanVienID;
  this.TaiKhoanID = nhanvien.TaiKhoanID;
  this.HoTen = nhanvien.HoTen;
  this.NgaySinh = nhanvien.NgaySinh;
  this.GioiTinh = nhanvien.GioiTinh;
  this.SoDienThoai = nhanvien.SoDienThoai;
  this.Email = nhanvien.Email;
  this.ChucVu = nhanvien.ChucVu;
  this.NgayVaoLam = nhanvien.NgayVaoLam;
  this.TrangThai = nhanvien.TrangThai;
};

Nhanvien.getById = (NhanVienID, callback) => {
  db.query('SELECT * FROM nhanvien WHERE "NhanVienID" = $1', [NhanVienID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Nhanvien.getAll = (callback) => {
  db.query("SELECT * FROM nhanvien", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Nhanvien.insert = (nhanvien, callback) => {
  const { text, values } = buildInsert("nhanvien", nhanvien, { returning: "NhanVienID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { NhanVienID: res?.[0]?.NhanVienID ?? res?.insertId, ...nhanvien });
  });
};

Nhanvien.update = (nhanvien, NhanVienID, callback) => {
  const { text, values } = buildUpdate("nhanvien", nhanvien, "NhanVienID", NhanVienID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật nhanvien thành công" });
  });
};

Nhanvien.delete = (NhanVienID, callback) => {
  db.query('DELETE FROM nhanvien WHERE "NhanVienID" = $1', [NhanVienID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa nhanvien thành công" });
  });
};

module.exports = Nhanvien;
