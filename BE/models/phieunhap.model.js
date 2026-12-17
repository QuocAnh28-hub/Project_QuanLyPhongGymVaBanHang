const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Phieunhap = (phieunhap) => {
  this.PhieuNhapID = phieunhap.PhieuNhapID;
  this.KhoID = phieunhap.KhoID;
  this.NhanVienID = phieunhap.NhanVienID;
  this.NgayNhap = phieunhap.NgayNhap;
  this.TongTien = phieunhap.TongTien;
  this.GhiChu = phieunhap.GhiChu;
  this.TrangThai = phieunhap.TrangThai;
};

Phieunhap.getById = (PhieuNhapID, callback) => {
  const sqlString = 'SELECT * FROM phieunhap WHERE "PhieuNhapID" = $1';
  db.query(sqlString, [PhieuNhapID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Phieunhap.getAll = (callback) => {
  const sqlString = "SELECT * FROM phieunhap";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Phieunhap.getAdminOverview = async () => {
  const pool = db.promise();
  const [[warehouses], [receipts], [lines], [products], [employees], [inventory]] = await Promise.all([
    pool.query('SELECT * FROM kho ORDER BY "KhoID"'),
    pool.query('SELECT * FROM phieunhap ORDER BY "PhieuNhapID" DESC'),
    pool.query('SELECT * FROM chitietphieunhap ORDER BY "ChiTietPhieuNhapID"'),
    pool.query('SELECT * FROM sanpham ORDER BY "SanPhamID"'),
    pool.query('SELECT "NhanVienID", "HoTen", "TrangThai" FROM nhanvien ORDER BY "NhanVienID"'),
    pool.query('SELECT "KhoID", "SanPhamID", "SoLuongTon" FROM tonkho ORDER BY "KhoID", "SanPhamID"'),
  ]);
  return { warehouses, receipts, lines, products, employees, inventory };
};

Phieunhap.getDetailById = async (PhieuNhapID) => {
  const pool = db.promise();
  const [receipts] = await pool.query('SELECT * FROM phieunhap WHERE "PhieuNhapID" = $1 LIMIT 1', [PhieuNhapID]);
  if (!receipts.length) return null;
  const [items] = await pool.query(
    `SELECT c.*, s."TenSanPham", s."DonViTinh"
     FROM chitietphieunhap c
     LEFT JOIN sanpham s ON s."SanPhamID" = c."SanPhamID"
     WHERE c."PhieuNhapID" = $1
     ORDER BY c."ChiTietPhieuNhapID"`,
    [PhieuNhapID],
  );
  return { receipt: receipts[0], items };
};

Phieunhap.insert = (phieunhap, callback) => {
  try {
    const { text, values } = buildInsert("phieunhap", phieunhap, { returning: "PhieuNhapID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { PhieuNhapID: res.insertId, ...phieunhap });
    });
  } catch (err) {
    callback(err);
  }
};

Phieunhap.update = (phieunhap, PhieuNhapID, callback) => {
  try {
    const { text, values } = buildUpdate("phieunhap", phieunhap, "PhieuNhapID", PhieuNhapID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật phieunhap thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Phieunhap.delete = (PhieuNhapID, callback) => {
  db.query('DELETE FROM phieunhap WHERE "PhieuNhapID" = $1', [PhieuNhapID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa phieunhap thành công" });
  });
};

module.exports = Phieunhap;
