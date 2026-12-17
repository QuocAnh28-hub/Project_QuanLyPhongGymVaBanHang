const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Chitietgiohang = (chitietgiohang) => {
  this.ChiTietGioHangID = chitietgiohang.ChiTietGioHangID;
  this.GioHangID = chitietgiohang.GioHangID;
  this.SanPhamID = chitietgiohang.SanPhamID;
  this.SoLuong = chitietgiohang.SoLuong;
};

Chitietgiohang.getById = (ChiTietGioHangID, callback) => {
  const sqlString = 'SELECT * FROM chitietgiohang WHERE "ChiTietGioHangID" = $1';
  db.query(sqlString, [ChiTietGioHangID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Chitietgiohang.getAll = (callback) => {
  const sqlString = "SELECT * FROM chitietgiohang";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Chitietgiohang.insert = (chitietgiohang, callback) => {
  try {
    const { text, values } = buildInsert("chitietgiohang", chitietgiohang, { returning: "ChiTietGioHangID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { ChiTietGioHangID: res.insertId, ...chitietgiohang });
    });
  } catch (err) {
    callback(err);
  }
};

Chitietgiohang.update = (chitietgiohang, ChiTietGioHangID, callback) => {
  try {
    const { text, values } = buildUpdate("chitietgiohang", chitietgiohang, "ChiTietGioHangID", ChiTietGioHangID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật chitietgiohang thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Chitietgiohang.delete = (ChiTietGioHangID, callback) => {
  db.query('DELETE FROM chitietgiohang WHERE "ChiTietGioHangID" = $1', [ChiTietGioHangID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa chitietgiohang thành công" });
  });
};

module.exports = Chitietgiohang;
