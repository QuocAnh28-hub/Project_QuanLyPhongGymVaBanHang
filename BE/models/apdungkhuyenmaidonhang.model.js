const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Apdungkhuyenmaidonhang = (apdungkhuyenmaidonhang) => {
  this.ApDungKhuyenMaiID = apdungkhuyenmaidonhang.ApDungKhuyenMaiID;
  this.KhuyenMaiID = apdungkhuyenmaidonhang.KhuyenMaiID;
  this.DonHangID = apdungkhuyenmaidonhang.DonHangID;
  this.SoTienGiam = apdungkhuyenmaidonhang.SoTienGiam;
  this.NgayApDung = apdungkhuyenmaidonhang.NgayApDung;
};

Apdungkhuyenmaidonhang.getById = (ApDungKhuyenMaiID, callback) => {
  db.query('SELECT * FROM apdungkhuyenmaidonhang WHERE "ApDungKhuyenMaiID" = $1', [ApDungKhuyenMaiID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Apdungkhuyenmaidonhang.getAll = (callback) => {
  db.query("SELECT * FROM apdungkhuyenmaidonhang", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Apdungkhuyenmaidonhang.insert = (apdungkhuyenmaidonhang, callback) => {
  const { text, values } = buildInsert("apdungkhuyenmaidonhang", apdungkhuyenmaidonhang, { returning: "ApDungKhuyenMaiID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { ApDungKhuyenMaiID: res?.[0]?.ApDungKhuyenMaiID ?? res?.insertId, ...apdungkhuyenmaidonhang });
  });
};

Apdungkhuyenmaidonhang.update = (apdungkhuyenmaidonhang, ApDungKhuyenMaiID, callback) => {
  const { text, values } = buildUpdate("apdungkhuyenmaidonhang", apdungkhuyenmaidonhang, "ApDungKhuyenMaiID", ApDungKhuyenMaiID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật apdungkhuyenmaidonhang thành công" });
  });
};

Apdungkhuyenmaidonhang.delete = (ApDungKhuyenMaiID, callback) => {
  db.query('DELETE FROM apdungkhuyenmaidonhang WHERE "ApDungKhuyenMaiID" = $1', [ApDungKhuyenMaiID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa apdungkhuyenmaidonhang thành công" });
  });
};

module.exports = Apdungkhuyenmaidonhang;
