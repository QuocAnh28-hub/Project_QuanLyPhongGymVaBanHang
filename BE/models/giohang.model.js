const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Giohang = (giohang) => {
  this.GioHangID = giohang.GioHangID;
  this.HoiVienID = giohang.HoiVienID;
  this.NgayTao = giohang.NgayTao;
  this.TrangThai = giohang.TrangThai;
};

Giohang.getById = (GioHangID, callback) => {
  const sqlString = 'SELECT * FROM giohang WHERE "GioHangID" = $1';
  db.query(sqlString, [GioHangID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Giohang.getAll = (callback) => {
  const sqlString = "SELECT * FROM giohang";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Giohang.insert = (giohang, callback) => {
  try {
    const { text, values } = buildInsert("giohang", giohang, { returning: "GioHangID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { GioHangID: res.insertId, ...giohang });
    });
  } catch (err) {
    callback(err);
  }
};

Giohang.update = (giohang, GioHangID, callback) => {
  try {
    const { text, values } = buildUpdate("giohang", giohang, "GioHangID", GioHangID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật giohang thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Giohang.delete = (GioHangID, callback) => {
  db.query('DELETE FROM giohang WHERE "GioHangID" = $1', [GioHangID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa giohang thành công" });
  });
};

module.exports = Giohang;
