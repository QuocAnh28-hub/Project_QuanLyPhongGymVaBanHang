const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Taikhoan = (taikhoan) => {
  this.TaiKhoanID = taikhoan.TaiKhoanID;
  this.Email = taikhoan.Email;
  this.MatKhau = taikhoan.MatKhau;
  this.VaiTro = taikhoan.VaiTro;
  this.TrangThai = taikhoan.TrangThai;
  this.NgayTao = taikhoan.NgayTao;
};

Taikhoan.getById = (TaiKhoanID, callback) => {
  const sqlString = 'SELECT "TaiKhoanID", "Email", "VaiTro", "TrangThai", "NgayTao" FROM taikhoan WHERE "TaiKhoanID" = $1';
  db.query(sqlString, [TaiKhoanID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Taikhoan.getAll = (callback) => {
  const sqlString = 'SELECT "TaiKhoanID", "Email", "VaiTro", "TrangThai", "NgayTao" FROM taikhoan';
  db.query(sqlString, (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Taikhoan.getPasswordById = (TaiKhoanID, callback) => {
  db.query('SELECT "TaiKhoanID", "MatKhau", "TrangThai" FROM taikhoan WHERE "TaiKhoanID" = $1', [TaiKhoanID], callback);
};

Taikhoan.changePassword = (id, newPassword, callback) => {
  db.query(
    'UPDATE taikhoan SET "MatKhau" = $1, "TokenVersion" = "TokenVersion" + 1 WHERE "TaiKhoanID" = $2 AND "TrangThai" = \'ACTIVE\'',
    [newPassword, id],
    (error, result) => {
      if (error) return callback(error);
      callback(null, Number(result?.affectedRows ?? result?.rowCount ?? 0) === 1);
    }
  );
};

Taikhoan.insert = (taikhoan, callback) => {
  const { text, values } = buildInsert("taikhoan", taikhoan, { returning: "TaiKhoanID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    const { MatKhau, ...account } = taikhoan;
    callback(null, { TaiKhoanID: res?.[0]?.TaiKhoanID ?? res?.insertId, ...account });
  });
};

Taikhoan.update = (taikhoan, TaiKhoanID, callback) => {
  const { text, values } = buildUpdate("taikhoan", taikhoan, "TaiKhoanID", TaiKhoanID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật taikhoan thành công" });
  });
};

Taikhoan.delete = (TaiKhoanID, callback) => {
  db.query('DELETE FROM taikhoan WHERE "TaiKhoanID" = $1', [TaiKhoanID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa taikhoan thành công" });
  });
};

module.exports = Taikhoan;
