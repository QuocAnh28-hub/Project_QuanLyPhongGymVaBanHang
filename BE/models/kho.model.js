const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Kho = (kho) => {
  this.KhoID = kho.KhoID;
  this.TenKho = kho.TenKho;
  this.DiaChi = kho.DiaChi;
  this.MoTa = kho.MoTa;
  this.TrangThai = kho.TrangThai;
};

Kho.getById = (KhoID, callback) => {
  const sqlString = 'SELECT * FROM kho WHERE "KhoID" = $1';
  db.query(sqlString, [KhoID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Kho.getAll = (callback) => {
  const sqlString = "SELECT * FROM kho";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Kho.insert = (kho, callback) => {
  try {
    const { text, values } = buildInsert("kho", kho, { returning: "KhoID" });
    db.query(text, values, (err, res) => {
      if (err) {
        return callback(err);
      }
      callback(null, { KhoID: res.insertId, ...kho });
    });
  } catch (err) {
    callback(err);
  }
};

Kho.update = (kho, KhoID, callback) => {
  try {
    const { text, values } = buildUpdate("kho", kho, "KhoID", KhoID);
    db.query(text, values, (err) => {
      if (err) {
        return callback(err);
      }
      callback(null, { message: "Cập nhật kho thành công" });
    });
  } catch (err) {
    callback(err);
  }
};

Kho.delete = (KhoID, callback) => {
  db.query('DELETE FROM kho WHERE "KhoID" = $1', [KhoID], (err) => {
    if (err) {
      return callback(err);
    }
    callback(null, { message: "Xóa kho thành công" });
  });
};

module.exports = Kho;
