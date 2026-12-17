const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Apdungkhuyenmaipt = (apdungkhuyenmaipt) => {
  this.ApDungKhuyenMaiID = apdungkhuyenmaipt.ApDungKhuyenMaiID;
  this.KhuyenMaiID = apdungkhuyenmaipt.KhuyenMaiID;
  this.ThuePTID = apdungkhuyenmaipt.ThuePTID;
  this.SoTienGiam = apdungkhuyenmaipt.SoTienGiam;
  this.NgayApDung = apdungkhuyenmaipt.NgayApDung;
};

Apdungkhuyenmaipt.getById = (ApDungKhuyenMaiID, callback) => {
  db.query('SELECT * FROM apdungkhuyenmaipt WHERE "ApDungKhuyenMaiID" = $1', [ApDungKhuyenMaiID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Apdungkhuyenmaipt.getAll = (callback) => {
  db.query("SELECT * FROM apdungkhuyenmaipt", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Apdungkhuyenmaipt.insert = (apdungkhuyenmaipt, callback) => {
  const { text, values } = buildInsert("apdungkhuyenmaipt", apdungkhuyenmaipt, { returning: "ApDungKhuyenMaiID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { ApDungKhuyenMaiID: res?.[0]?.ApDungKhuyenMaiID ?? res?.insertId, ...apdungkhuyenmaipt });
  });
};

Apdungkhuyenmaipt.update = (apdungkhuyenmaipt, ApDungKhuyenMaiID, callback) => {
  const { text, values } = buildUpdate("apdungkhuyenmaipt", apdungkhuyenmaipt, "ApDungKhuyenMaiID", ApDungKhuyenMaiID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật apdungkhuyenmaipt thành công" });
  });
};

Apdungkhuyenmaipt.delete = (ApDungKhuyenMaiID, callback) => {
  db.query('DELETE FROM apdungkhuyenmaipt WHERE "ApDungKhuyenMaiID" = $1', [ApDungKhuyenMaiID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa apdungkhuyenmaipt thành công" });
  });
};

module.exports = Apdungkhuyenmaipt;
