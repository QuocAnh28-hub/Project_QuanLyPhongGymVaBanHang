const db = require("../common/db");

function lockedError() {
  const error = new Error('Ca da co lich thue, khong the sua hoac xoa');
  error.status = 409;
  error.code = 'SCHEDULE_HAS_BOOKINGS';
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
  const sqlString = "SELECT * FROM `lichpt` WHERE `LichPTID` = ?";
  db.query(sqlString, [LichPTID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Lichpt.getAll = (callback) => {
  const sqlString = "SELECT * FROM `lichpt`";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Lichpt.getAvailableByPT = (PTID, from, to, callback) => {
  let sqlString = `
    SELECT
      LichPTID,
      PTID,
      DATE_FORMAT(NgayLam, '%Y-%m-%d') AS NgayLam,
      TIME_FORMAT(GioBatDau, '%H:%i:%s') AS GioBatDau,
      TIME_FORMAT(GioKetThuc, '%H:%i:%s') AS GioKetThuc,
      TrangThai
    FROM lichpt
    WHERE PTID = ?
      AND TrangThai = 'AVAILABLE'
      AND NgayLam >= CURDATE()
      AND TIMESTAMP(NgayLam, GioBatDau) > NOW()
  `;
  const params = [PTID];
  if (from) {
    sqlString += " AND NgayLam >= ?";
    params.push(from);
  }
  if (to) {
    sqlString += " AND NgayLam <= ?";
    params.push(to);
  }
  sqlString += " ORDER BY NgayLam ASC, GioBatDau ASC";
  db.query(sqlString, params, callback);
};

Lichpt.insert = (lichpt, callback) => {
  const sqlString = "INSERT INTO `lichpt` SET ?";
  db.query(sqlString, lichpt, (err, res) => {
    if (err) {
      return callback(err);
    }
    callback(null, { LichPTID: res.insertId, ...lichpt });
  });
};

function notFoundError() {
  const error = new Error('Không tìm thấy lịch PT');
  error.status = 404;
  error.code = 'SCHEDULE_NOT_FOUND';
  return error;
}

function resolveMutationFailure(LichPTID, callback) {
  db.query('SELECT LichPTID FROM lichpt WHERE LichPTID = ? LIMIT 1', [LichPTID], (findErr, rows) => {
    if (findErr) return callback(findErr);
    return callback(rows?.length ? lockedError() : notFoundError());
  });
}

Lichpt.update = (lichpt, LichPTID, callback) => {
  const sqlString = `UPDATE lichpt SET ? WHERE LichPTID = ?
    AND NOT EXISTS (SELECT 1 FROM thuept WHERE thuept.LichPTID = lichpt.LichPTID AND thuept.TrangThai <> 'CANCELLED')`;
  db.query(sqlString, [lichpt, LichPTID], (err, res) => {
    if (err) {
      return callback(err);
    }
    if (res.affectedRows !== 1) return resolveMutationFailure(LichPTID, callback);
    callback(null, { message: "Cập nhật lichpt thành công" });
  });
};

Lichpt.delete = (LichPTID, callback) => {
  db.query(`DELETE FROM lichpt WHERE LichPTID = ?
    AND NOT EXISTS (SELECT 1 FROM thuept WHERE thuept.LichPTID = lichpt.LichPTID AND thuept.TrangThai <> 'CANCELLED')`, [LichPTID], (err, res) => {
    if (err) {
      return callback(err);
    }
    if (res.affectedRows !== 1) return resolveMutationFailure(LichPTID, callback);
    callback(null, { message: "Xóa lichpt thành công" });
  });
};

module.exports = Lichpt;
