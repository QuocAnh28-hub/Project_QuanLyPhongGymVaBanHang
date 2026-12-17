const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Pt = (pt) => {
  this.PTID = pt.PTID;
  this.HoTen = pt.HoTen;
  this.NgaySinh = pt.NgaySinh;
  this.GioiTinh = pt.GioiTinh;
  this.SoDienThoai = pt.SoDienThoai;
  this.Email = pt.Email;
  this.ChuyenMon = pt.ChuyenMon;
  this.KinhNghiem = pt.KinhNghiem;
  this.GiaThue = pt.GiaThue;
  this.AnhDaiDien = pt.AnhDaiDien;
  this.TrangThai = pt.TrangThai;
};

Pt.getById = (PTID, callback) => {
  db.query('SELECT * FROM pt WHERE "PTID" = $1', [PTID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Pt.getAll = (callback) => {
  db.query("SELECT * FROM pt", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Pt.getActive = (callback) => {
  db.query('SELECT * FROM pt WHERE "TrangThai" = \'ACTIVE\' ORDER BY "PTID" DESC', callback);
};

Pt.getActiveById = (PTID, callback) => {
  db.query(
    'SELECT * FROM pt WHERE "PTID" = $1 AND "TrangThai" = \'ACTIVE\' LIMIT 1',
    [PTID],
    (err, result) => callback(err, result?.[0] ?? null),
  );
};

Pt.insert = (pt, callback) => {
  const { text, values } = buildInsert("pt", pt, { returning: "PTID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { PTID: res?.[0]?.PTID ?? res?.insertId, ...pt });
  });
};

Pt.update = (pt, PTID, callback) => {
  const { text, values } = buildUpdate("pt", pt, "PTID", PTID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật pt thành công" });
  });
};

Pt.delete = (PTID, callback) => {
  db.query('DELETE FROM pt WHERE "PTID" = $1', [PTID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa pt thành công" });
  });
};

module.exports = Pt;
