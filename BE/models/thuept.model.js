const db = require("../common/db");

function appError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

const bookingDetailSql = `
  SELECT
    tp."ThuePTID",
    tp."HoiVienID",
    tp."PTID",
    tp."LichPTID",
    p."HoTen" AS "HoTenPT",
    p."ChuyenMon",
    p."AnhDaiDien",
    tp."NgayDat",
    TO_CHAR(l."NgayLam", 'YYYY-MM-DD') AS "NgayLam",
    TO_CHAR(l."GioBatDau", 'HH24:MI:SS') AS "GioBatDau",
    TO_CHAR(l."GioKetThuc", 'HH24:MI:SS') AS "GioKetThuc",
    tp."GiaThue",
    tp."TrangThai",
    tp."GhiChu"
  FROM thuept tp
  INNER JOIN pt p ON p."PTID" = tp."PTID"
  INNER JOIN lichpt l ON l."LichPTID" = tp."LichPTID"
`;

const Thuept = (thuept) => {
  this.ThuePTID = thuept.ThuePTID;
  this.HoiVienID = thuept.HoiVienID;
  this.PTID = thuept.PTID;
  this.LichPTID = thuept.LichPTID;
  this.NgayDat = thuept.NgayDat;
  this.GiaThue = thuept.GiaThue;
  this.TrangThai = thuept.TrangThai;
  this.GhiChu = thuept.GhiChu;
};

Thuept.getById = (ThuePTID, callback) => {
  const sqlString = 'SELECT * FROM thuept WHERE "ThuePTID" = $1';
  db.query(sqlString, [ThuePTID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Thuept.getAll = (callback) => {
  const sqlString = "SELECT * FROM thuept";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Thuept.book = (input, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();
    try {
      await query.beginTransaction();
      const [members] = await query.query(
        `SELECT hv."HoiVienID"
         FROM taikhoan tk
         INNER JOIN hoivien hv ON hv."TaiKhoanID" = tk."TaiKhoanID"
         WHERE tk."TaiKhoanID" = $1
           AND tk."TrangThai" = 'ACTIVE'
           AND tk."VaiTro" = 'CUSTOMER'
           AND hv."TrangThai" = 'ACTIVE'
         LIMIT 1 FOR UPDATE`,
        [input.TaiKhoanID],
      );
      if (!members.length) {
        throw appError(403, "MEMBER_NOT_ACTIVE", "Tài khoản hội viên không hoạt động");
      }

      const [schedules] = await query.query(
        `SELECT
           l."LichPTID", l."PTID",
           TO_CHAR(l."NgayLam", 'YYYY-MM-DD') AS "NgayLam",
           TO_CHAR(l."GioBatDau", 'HH24:MI:SS') AS "GioBatDau",
           TO_CHAR(l."GioKetThuc", 'HH24:MI:SS') AS "GioKetThuc",
           l."TrangThai" AS "TrangThaiLich",
           p."HoTen", p."GiaThue", p."TrangThai" AS "TrangThaiPT"
         FROM lichpt l
         INNER JOIN pt p ON p."PTID" = l."PTID"
         WHERE l."LichPTID" = $1
         LIMIT 1 FOR UPDATE`,
        [input.LichPTID],
      );
      if (!schedules.length) {
        throw appError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy lịch PT");
      }

      const schedule = schedules[0];
      const [duplicates] = await query.query(
        `SELECT "ThuePTID" FROM thuept
         WHERE "HoiVienID" = $1 AND "LichPTID" = $2
           AND "TrangThai" IN ('PENDING', 'CONFIRMED')
         LIMIT 1 FOR UPDATE`,
        [members[0].HoiVienID, input.LichPTID],
      );
      if (duplicates.length) {
        throw appError(409, "BOOKING_EXISTS", "Bạn đã đăng ký khung giờ này");
      }
      if (schedule.TrangThaiPT !== "ACTIVE" || schedule.TrangThaiLich !== "AVAILABLE") {
        throw appError(409, "SLOT_NOT_AVAILABLE", "Lịch PT không còn trống");
      }
      const [timeCheck] = await query.query(
        `SELECT (($1::date + $2::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') > NOW() AS "IsFuture"`,
        [schedule.NgayLam, schedule.GioBatDau],
      );
      if (!timeCheck[0].IsFuture) {
        throw appError(409, "SLOT_NOT_AVAILABLE", "Lịch PT đã qua");
      }

      const [insertResult] = await query.query(
        `INSERT INTO thuept
          ("HoiVienID", "PTID", "LichPTID", "NgayDat", "GiaThue", "TrangThai", "GhiChu")
         VALUES ($1, $2, $3, NOW(), $4, 'PENDING', $5)
         RETURNING "ThuePTID"`,
        [
          members[0].HoiVienID,
          schedule.PTID,
          schedule.LichPTID,
          schedule.GiaThue,
          input.GhiChu,
        ],
      );
      const [updateResult] = await query.query(
        `UPDATE lichpt SET "TrangThai" = 'BOOKED' WHERE "LichPTID" = $1 AND "TrangThai" = 'AVAILABLE'`,
        [schedule.LichPTID],
      );
      if (updateResult.affectedRows !== 1) {
        throw appError(409, "SLOT_NOT_AVAILABLE", "Lịch này vừa được người khác đặt");
      }

      const createdId = insertResult.insertId || insertResult[0]?.ThuePTID;
      const [created] = await query.query(
        `${bookingDetailSql} WHERE tp."ThuePTID" = $1`,
        [createdId],
      );
      await query.commit();
      callback(null, created[0]);
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Thuept.getByAccount = (TaiKhoanID, callback) => {
  db.query(
    `${bookingDetailSql}
     INNER JOIN hoivien hv ON hv."HoiVienID" = tp."HoiVienID"
     WHERE hv."TaiKhoanID" = $1
     ORDER BY l."NgayLam" DESC, l."GioBatDau" DESC`,
    [TaiKhoanID],
    callback,
  );
};

Thuept.getDetail = (ThuePTID, callback) => {
  db.query(
    `${bookingDetailSql} WHERE tp."ThuePTID" = $1 LIMIT 1`,
    [ThuePTID],
    (err, result) => callback(err, result?.[0] ?? null),
  );
};

Thuept.confirmBooking = (ThuePTID, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();
    try {
      await query.beginTransaction();
      const [bookings] = await query.query(
        `SELECT
           tp.*,
           TO_CHAR(l."NgayLam", 'YYYY-MM-DD') AS "NgayLam",
           TO_CHAR(l."GioBatDau", 'HH24:MI:SS') AS "GioBatDau",
           TO_CHAR(l."GioKetThuc", 'HH24:MI:SS') AS "GioKetThuc",
           l."TrangThai" AS "TrangThaiLich",
           p."HoTen"
         FROM thuept tp
         INNER JOIN lichpt l ON l."LichPTID" = tp."LichPTID"
         INNER JOIN pt p ON p."PTID" = tp."PTID"
         WHERE tp."ThuePTID" = $1
         LIMIT 1 FOR UPDATE`,
        [ThuePTID],
      );
      if (!bookings.length) {
        throw appError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lịch thuê PT");
      }

      const booking = bookings[0];
      if (booking.TrangThai === "CONFIRMED") {
        const [current] = await query.query(
          `${bookingDetailSql} WHERE tp."ThuePTID" = $1`,
          [ThuePTID],
        );
        await query.commit();
        return callback(null, { ...current[0], alreadyConfirmed: true });
      }
      if (booking.TrangThai !== "PENDING") {
        throw appError(409, "INVALID_BOOKING_STATUS", "Trạng thái lịch thuê PT không thể xác nhận");
      }
      if (booking.TrangThaiLich !== "BOOKED") {
        throw appError(409, "INVALID_SCHEDULE_STATUS", "Lịch PT không còn ở trạng thái BOOKED");
      }

      const [updateResult] = await query.query(
        `UPDATE thuept SET "TrangThai" = 'CONFIRMED' WHERE "ThuePTID" = $1 AND "TrangThai" = 'PENDING'`,
        [ThuePTID],
      );
      if (updateResult.affectedRows !== 1) {
        throw appError(409, "INVALID_BOOKING_STATUS", "Lịch thuê PT không còn ở trạng thái PENDING");
      }

      const [updated] = await query.query(
        `${bookingDetailSql} WHERE tp."ThuePTID" = $1`,
        [ThuePTID],
      );
      await query.commit();
      callback(null, updated[0]);
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Thuept.completeBooking = (ThuePTID, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();
    try {
      await query.beginTransaction();
      const [bookings] = await query.query(
        `SELECT
           tp."TrangThai",
           TO_CHAR(l."NgayLam", 'YYYY-MM-DD') AS "NgayLam",
           TO_CHAR(l."GioKetThuc", 'HH24:MI:SS') AS "GioKetThuc"
         FROM thuept tp
         INNER JOIN lichpt l ON l."LichPTID" = tp."LichPTID"
         WHERE tp."ThuePTID" = $1 LIMIT 1 FOR UPDATE`,
        [ThuePTID],
      );
      if (!bookings.length) {
        throw appError(404, "BOOKING_NOT_FOUND", "Khong tim thay lich thue PT");
      }
      if (bookings[0].TrangThai !== "CONFIRMED") {
        throw appError(409, "INVALID_BOOKING_STATUS", "Chi co the hoan thanh lich da xac nhan");
      }
      const [timeCheck] = await query.query(
        `SELECT (($1::date + $2::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') <= NOW() AS "HasEnded"`,
        [bookings[0].NgayLam, bookings[0].GioKetThuc],
      );
      if (!timeCheck[0].HasEnded) {
        throw appError(409, "BOOKING_NOT_ENDED", "Lich PT chua ket thuc");
      }
      await query.query(
        `UPDATE thuept SET "TrangThai" = 'COMPLETED' WHERE "ThuePTID" = $1 AND "TrangThai" = 'CONFIRMED'`,
        [ThuePTID],
      );
      const [updated] = await query.query(`${bookingDetailSql} WHERE tp."ThuePTID" = $1`, [ThuePTID]);
      await query.commit();
      callback(null, updated[0]);
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Thuept.cancel = (input, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();
    try {
      await query.beginTransaction();
      const [bookings] = await query.query(
        `SELECT
           tp."ThuePTID",
           tp."LichPTID",
           tp."TrangThai",
           TO_CHAR(l."NgayLam", 'YYYY-MM-DD') AS "NgayLam",
           TO_CHAR(l."GioBatDau", 'HH24:MI:SS') AS "GioBatDau"
         FROM thuept tp
         INNER JOIN hoivien hv ON hv."HoiVienID" = tp."HoiVienID"
         INNER JOIN lichpt l ON l."LichPTID" = tp."LichPTID"
         WHERE tp."ThuePTID" = $1 AND hv."TaiKhoanID" = $2
         LIMIT 1 FOR UPDATE`,
        [input.ThuePTID, input.TaiKhoanID],
      );
      if (!bookings.length) {
        throw appError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lịch thuê PT");
      }
      const booking = bookings[0];
      if (!["PENDING", "CONFIRMED"].includes(booking.TrangThai)) {
        throw appError(409, "BOOKING_NOT_CANCELLABLE", "Lịch này không thể hủy");
      }
      const [timeCheck] = await query.query(
        `SELECT (($1::date + $2::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') > NOW() AS "IsFuture"`,
        [booking.NgayLam, booking.GioBatDau],
      );
      if (!timeCheck[0].IsFuture) {
        throw appError(409, "BOOKING_NOT_CANCELLABLE", "Lịch PT đã diễn ra");
      }
      await query.query(
        `UPDATE thuept SET "TrangThai" = 'CANCELLED' WHERE "ThuePTID" = $1`,
        [booking.ThuePTID],
      );
      await query.query(
        `UPDATE lichpt SET "TrangThai" = 'AVAILABLE' WHERE "LichPTID" = $1 AND "TrangThai" = 'BOOKED'`,
        [booking.LichPTID],
      );
      const [updated] = await query.query(
        `${bookingDetailSql} WHERE tp."ThuePTID" = $1`,
        [booking.ThuePTID],
      );
      await query.commit();
      callback(null, updated[0]);
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

module.exports = Thuept;
