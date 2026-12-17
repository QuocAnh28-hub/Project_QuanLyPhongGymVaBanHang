const db = require("../common/db");

const Maqr = (maqr) => {
  this.MaQRID = maqr.MaQRID;
  this.MaCode = maqr.MaCode;
  this.NgayTao = maqr.NgayTao;
  this.NgayHetHan = maqr.NgayHetHan;
  this.TrangThai = maqr.TrangThai;
};

Maqr.getById = (MaQRID, callback) => {
  db.query('SELECT * FROM maqr WHERE "MaQRID" = $1', [MaQRID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Maqr.getAll = (callback) => {
  db.query("SELECT * FROM maqr", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Maqr.getAdmin = (callback) => {
  db.query(
    `SELECT q."MaQRID", q."MaCode",
      TO_CHAR(q."NgayTao" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "NgayTao",
      TO_CHAR(q."NgayHetHan" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "NgayHetHan",
      CASE WHEN q."NgayHetHan" < NOW() THEN 'EXPIRED' ELSE q."TrangThai" END AS "TrangThai",
      (SELECT ci."CheckInID" FROM checkin ci WHERE ci."MaQRID" = q."MaQRID" ORDER BY ci."CheckInID" DESC LIMIT 1) AS "CheckInID"
     FROM maqr q
     ORDER BY q."MaQRID" DESC`,
    callback
  );
};

Maqr.getMembers = (ids, callback) => {
  if (!ids.length) return callback(null, []);
  db.query(
    'SELECT "HoiVienID", "HoTen", "SoDienThoai" FROM hoivien WHERE "HoiVienID" = ANY($1::int[])',
    [ids.map(Number)],
    callback
  );
};

Maqr.cleanupExpired = (callback) => {
  db.query(
    `DELETE FROM maqr WHERE "TrangThai" IN ('EXPIRED', 'INACTIVE') OR "NgayHetHan" <= NOW()`,
    (error, result) => {
      if (error) return callback(error);
      callback(null, { deleted: Number(result?.affectedRows ?? result?.rowCount ?? 0) });
    }
  );
};

Maqr.revoke = (id, callback) => {
  db.query(
    `UPDATE maqr SET "TrangThai" = 'INACTIVE'
     WHERE "MaQRID" = $1 AND "TrangThai" = 'ACTIVE' AND ("NgayHetHan" IS NULL OR "NgayHetHan" >= NOW())`,
    [id],
    (error, result) => {
      if (error) return callback(error);
      if (Number(result?.affectedRows ?? result?.rowCount ?? 0)) {
        return callback(null, { MaQRID: id, TrangThai: "INACTIVE" });
      }
      db.query('SELECT "MaQRID" FROM maqr WHERE "MaQRID" = $1', [id], (readError, rows) => {
        if (readError) return callback(readError);
        const failure = new Error(rows.length ? "Chỉ QR ACTIVE còn hạn mới được thu hồi" : "Không tìm thấy QR");
        failure.status = rows.length ? 409 : 404;
        callback(failure);
      });
    }
  );
};

module.exports = Maqr;
