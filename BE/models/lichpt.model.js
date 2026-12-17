const db = require("../common/db");
const { buildInsert, quoteIdent } = require("../common/sql-helpers");

function lockedError() {
  const error = new Error("Ca da co lich thue, khong the sua hoac xoa");
  error.status = 409;
  error.code = "SCHEDULE_HAS_BOOKINGS";
  return error;
}

const Lichpt = (lichpt) => {
  this.LichPTID = lichpt.LichPTID;
  this.PTID = lichpt.PTID;
  this.NgayLam = lichpt.NgayLam;
  this.GioBatDau = lichpt.GioBatDau;
  this.GioKetThuc = lichpt.GioKetThuc;
  this.TrangThai = lichpt.TrangThai;
};

Lichpt.getById = (LichPTID, callback) => {
  db.query('SELECT * FROM lichpt WHERE "LichPTID" = $1', [LichPTID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Lichpt.getAll = (callback) => {
  db.query("SELECT * FROM lichpt", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Lichpt.getAvailableByPT = (PTID, from, to, callback) => {
  let sqlString = `
    SELECT
      "LichPTID",
      "PTID",
      TO_CHAR("NgayLam", 'YYYY-MM-DD') AS "NgayLam",
      TO_CHAR("GioBatDau", 'HH24:MI:SS') AS "GioBatDau",
      TO_CHAR("GioKetThuc", 'HH24:MI:SS') AS "GioKetThuc",
      "TrangThai"
    FROM lichpt
    WHERE "PTID" = $1
      AND "TrangThai" = 'AVAILABLE'
      AND "NgayLam" >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      AND (("NgayLam"::timestamp + "GioBatDau") AT TIME ZONE 'Asia/Ho_Chi_Minh') > NOW()
  `;
  const params = [PTID];
  if (from) {
    params.push(from);
    sqlString += ` AND "NgayLam" >= $${params.length}`;
  }
  if (to) {
    params.push(to);
    sqlString += ` AND "NgayLam" <= $${params.length}`;
  }
  sqlString += ' ORDER BY "NgayLam" ASC, "GioBatDau" ASC';
  db.query(sqlString, params, callback);
};

Lichpt.insert = (lichpt, callback) => {
  const { text, values } = buildInsert("lichpt", lichpt, { returning: "LichPTID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { LichPTID: res?.[0]?.LichPTID ?? res?.insertId, ...lichpt });
  });
};

function notFoundError() {
  const error = new Error("Không tìm thấy lịch PT");
  error.status = 404;
  error.code = "SCHEDULE_NOT_FOUND";
  return error;
}

function resolveMutationFailure(LichPTID, callback) {
  db.query('SELECT "LichPTID" FROM lichpt WHERE "LichPTID" = $1 LIMIT 1', [LichPTID], (findErr, rows) => {
    if (findErr) return callback(findErr);
    return callback(rows?.length ? lockedError() : notFoundError());
  });
}

Lichpt.update = (lichpt, LichPTID, callback) => {
  const entries = Object.entries(lichpt || {}).filter(([, value]) => value !== undefined);
  const setClause = entries.map(([col], idx) => `${quoteIdent(col)} = $${idx + 1}`).join(", ");
  const values = [...entries.map(([, val]) => val), LichPTID];
  const sqlString = `UPDATE lichpt SET ${setClause}
    WHERE "LichPTID" = $${values.length}
      AND NOT EXISTS (SELECT 1 FROM thuept WHERE thuept."LichPTID" = lichpt."LichPTID" AND thuept."TrangThai" <> 'CANCELLED')`;
  db.query(sqlString, values, (err, res) => {
    if (err) return callback(err);
    if (Number(res?.affectedRows ?? res?.rowCount ?? 0) !== 1) return resolveMutationFailure(LichPTID, callback);
    callback(null, { message: "Cập nhật lichpt thành công" });
  });
};

Lichpt.delete = (LichPTID, callback) => {
  db.query(
    `DELETE FROM lichpt WHERE "LichPTID" = $1
      AND NOT EXISTS (SELECT 1 FROM thuept WHERE thuept."LichPTID" = lichpt."LichPTID" AND thuept."TrangThai" <> 'CANCELLED')`,
    [LichPTID],
    (err, res) => {
      if (err) return callback(err);
      if (Number(res?.affectedRows ?? res?.rowCount ?? 0) !== 1) return resolveMutationFailure(LichPTID, callback);
      callback(null, { message: "Xóa lichpt thành công" });
    }
  );
};

module.exports = Lichpt;
