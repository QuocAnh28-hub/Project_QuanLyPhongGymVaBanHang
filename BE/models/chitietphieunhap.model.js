const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Chitietphieunhap = (chitietphieunhap) => {
  this.ChiTietPhieuNhapID = chitietphieunhap.ChiTietPhieuNhapID;
  this.PhieuNhapID = chitietphieunhap.PhieuNhapID;
  this.SanPhamID = chitietphieunhap.SanPhamID;
  this.SoLuong = chitietphieunhap.SoLuong;
  this.DonGia = chitietphieunhap.DonGia;
  this.ThanhTien = chitietphieunhap.ThanhTien;
};

Chitietphieunhap.getById = (ChiTietPhieuNhapID, callback) => {
  const sqlString = 'SELECT * FROM chitietphieunhap WHERE "ChiTietPhieuNhapID" = $1';
  db.query(sqlString, [ChiTietPhieuNhapID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Chitietphieunhap.getAll = (callback) => {
  const sqlString = "SELECT * FROM chitietphieunhap";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Chitietphieunhap.insert = (chitietphieunhap, callback) => {
  try {
    const { text, values } = buildInsert("chitietphieunhap", chitietphieunhap, { returning: "ChiTietPhieuNhapID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { ChiTietPhieuNhapID: res.insertId, ...chitietphieunhap });
    });
  } catch (err) {
    callback(err);
  }
};

Chitietphieunhap.update = (chitietphieunhap, ChiTietPhieuNhapID, callback) => {
  try {
    const { text, values } = buildUpdate("chitietphieunhap", chitietphieunhap, "ChiTietPhieuNhapID", ChiTietPhieuNhapID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật chitietphieunhap thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Chitietphieunhap.delete = (ChiTietPhieuNhapID, callback) => {
  db.query('DELETE FROM chitietphieunhap WHERE "ChiTietPhieuNhapID" = $1', [ChiTietPhieuNhapID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa chitietphieunhap thành công" });
  });
};

module.exports = Chitietphieunhap;
