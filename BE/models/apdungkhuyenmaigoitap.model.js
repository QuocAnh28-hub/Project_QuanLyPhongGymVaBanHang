const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Apdungkhuyenmaigoitap = (apdungkhuyenmaigoitap) => {
  this.ApDungKhuyenMaiID = apdungkhuyenmaigoitap.ApDungKhuyenMaiID;
  this.KhuyenMaiID = apdungkhuyenmaigoitap.KhuyenMaiID;
  this.DangKyID = apdungkhuyenmaigoitap.DangKyID;
  this.SoTienGiam = apdungkhuyenmaigoitap.SoTienGiam;
  this.NgayApDung = apdungkhuyenmaigoitap.NgayApDung;
};

Apdungkhuyenmaigoitap.getById = (ApDungKhuyenMaiID, callback) => {
  db.query('SELECT * FROM apdungkhuyenmaigoitap WHERE "ApDungKhuyenMaiID" = $1', [ApDungKhuyenMaiID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Apdungkhuyenmaigoitap.getAll = (callback) => {
  db.query("SELECT * FROM apdungkhuyenmaigoitap", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Apdungkhuyenmaigoitap.insert = (apdungkhuyenmaigoitap, callback) => {
  const { text, values } = buildInsert("apdungkhuyenmaigoitap", apdungkhuyenmaigoitap, { returning: "ApDungKhuyenMaiID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { ApDungKhuyenMaiID: res?.[0]?.ApDungKhuyenMaiID ?? res?.insertId, ...apdungkhuyenmaigoitap });
  });
};

Apdungkhuyenmaigoitap.update = (apdungkhuyenmaigoitap, ApDungKhuyenMaiID, callback) => {
  const { text, values } = buildUpdate("apdungkhuyenmaigoitap", apdungkhuyenmaigoitap, "ApDungKhuyenMaiID", ApDungKhuyenMaiID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật apdungkhuyenmaigoitap thành công" });
  });
};

Apdungkhuyenmaigoitap.delete = (ApDungKhuyenMaiID, callback) => {
  db.query('DELETE FROM apdungkhuyenmaigoitap WHERE "ApDungKhuyenMaiID" = $1', [ApDungKhuyenMaiID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa apdungkhuyenmaigoitap thành công" });
  });
};

module.exports = Apdungkhuyenmaigoitap;
