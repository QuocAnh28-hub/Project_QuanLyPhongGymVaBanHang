const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Danhmuc = (danhmuc) => {
  this.DanhMucID = danhmuc.DanhMucID;
  this.TenDanhMuc = danhmuc.TenDanhMuc;
  this.MoTa = danhmuc.MoTa;
  this.TrangThai = danhmuc.TrangThai;
};

Danhmuc.getById = (DanhMucID, callback) => {
  const sqlString = 'SELECT * FROM danhmuc WHERE "DanhMucID" = $1';
  db.query(sqlString, [DanhMucID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Danhmuc.getAll = (callback) => {
  const sqlString = "SELECT * FROM danhmuc";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Danhmuc.insert = (danhmuc, callback) => {
  try {
    const { text, values } = buildInsert("danhmuc", danhmuc, { returning: "DanhMucID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { DanhMucID: res.insertId, ...danhmuc });
    });
  } catch (err) {
    callback(err);
  }
};

Danhmuc.update = (danhmuc, DanhMucID, callback) => {
  try {
    const { text, values } = buildUpdate("danhmuc", danhmuc, "DanhMucID", DanhMucID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật danhmuc thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Danhmuc.delete = (DanhMucID, callback) => {
  db.query('DELETE FROM danhmuc WHERE "DanhMucID" = $1', [DanhMucID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa danhmuc thành công" });
  });
};

module.exports = Danhmuc;
