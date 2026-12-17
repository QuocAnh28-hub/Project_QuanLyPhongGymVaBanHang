const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Hoadon = (hoadon) => {
  this.HoaDonID = hoadon.HoaDonID;
  this.ThanhToanID = hoadon.ThanhToanID;
  this.NhanVienID = hoadon.NhanVienID;
  this.NgayLap = hoadon.NgayLap;
  this.TongTien = hoadon.TongTien;
  this.TrangThai = hoadon.TrangThai;
};

Hoadon.getById = (HoaDonID, callback) => {
  const sqlString = 'SELECT * FROM hoadon WHERE "HoaDonID" = $1';
  db.query(sqlString, [HoaDonID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Hoadon.getAll = (callback) => {
  const sqlString = "SELECT * FROM hoadon";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Hoadon.insert = (hoadon, callback) => {
  try {
    const { text, values } = buildInsert("hoadon", hoadon, { returning: "HoaDonID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { HoaDonID: res.insertId, ...hoadon });
    });
  } catch (err) {
    callback(err);
  }
};

Hoadon.update = (hoadon, HoaDonID, callback) => {
  try {
    const { text, values } = buildUpdate("hoadon", hoadon, "HoaDonID", HoaDonID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật hoadon thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Hoadon.delete = (HoaDonID, callback) => {
  db.query('DELETE FROM hoadon WHERE "HoaDonID" = $1', [HoaDonID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa hoadon thành công" });
  });
};

module.exports = Hoadon;
