const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Sanpham = (sanpham) => {
  this.SanPhamID = sanpham.SanPhamID;
  this.DanhMucID = sanpham.DanhMucID;
  this.TenSanPham = sanpham.TenSanPham;
  this.MoTa = sanpham.MoTa;
  this.GiaBan = sanpham.GiaBan;
  this.DonViTinh = sanpham.DonViTinh;
  this.HinhAnh = sanpham.HinhAnh;
  this.TrangThai = sanpham.TrangThai;
};

Sanpham.getById = (SanPhamID, callback) => {
  const sqlString = 'SELECT * FROM sanpham WHERE "SanPhamID" = $1';
  db.query(sqlString, [SanPhamID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Sanpham.getAll = (callback) => {
  const sqlString = "SELECT * FROM sanpham";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Sanpham.insert = (sanpham, callback) => {
  try {
    const { text, values } = buildInsert("sanpham", sanpham, { returning: "SanPhamID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { SanPhamID: res.insertId, ...sanpham });
    });
  } catch (err) {
    callback(err);
  }
};

Sanpham.update = (sanpham, SanPhamID, callback) => {
  try {
    const { text, values } = buildUpdate("sanpham", sanpham, "SanPhamID", SanPhamID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật sanpham thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Sanpham.delete = (SanPhamID, callback) => {
  db.query('DELETE FROM sanpham WHERE "SanPhamID" = $1', [SanPhamID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa sanpham thành công" });
  });
};

module.exports = Sanpham;
