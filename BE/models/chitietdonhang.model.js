const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Chitietdonhang = (chitietdonhang) => {
  this.ChiTietDonHangID = chitietdonhang.ChiTietDonHangID;
  this.DonHangID = chitietdonhang.DonHangID;
  this.SanPhamID = chitietdonhang.SanPhamID;
  this.SoLuong = chitietdonhang.SoLuong;
  this.DonGia = chitietdonhang.DonGia;
  this.ThanhTien = chitietdonhang.ThanhTien;
};

Chitietdonhang.getById = (ChiTietDonHangID, callback) => {
  const sqlString = 'SELECT * FROM chitietdonhang WHERE "ChiTietDonHangID" = $1';
  db.query(sqlString, [ChiTietDonHangID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Chitietdonhang.getAll = (callback) => {
  const sqlString = "SELECT * FROM chitietdonhang";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Chitietdonhang.insert = (chitietdonhang, callback) => {
  try {
    const { text, values } = buildInsert("chitietdonhang", chitietdonhang, { returning: "ChiTietDonHangID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { ChiTietDonHangID: res.insertId, ...chitietdonhang });
    });
  } catch (err) {
    callback(err);
  }
};

Chitietdonhang.update = (chitietdonhang, ChiTietDonHangID, callback) => {
  try {
    const { text, values } = buildUpdate("chitietdonhang", chitietdonhang, "ChiTietDonHangID", ChiTietDonHangID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật chitietdonhang thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Chitietdonhang.delete = (ChiTietDonHangID, callback) => {
  db.query('DELETE FROM chitietdonhang WHERE "ChiTietDonHangID" = $1', [ChiTietDonHangID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa chitietdonhang thành công" });
  });
};

module.exports = Chitietdonhang;
