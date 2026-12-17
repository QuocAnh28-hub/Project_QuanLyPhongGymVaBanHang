const db = require("../common/db");

const VN_TODAY = `(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;

function appError(status, code, message, data) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.data = data;
  return error;
}

function addMonthsClamped(dateString, months) {
  const [year, month, day] = dateString.split("-").map(Number);
  const target = month - 1 + months;
  const targetYear = year + Math.floor(target / 12);
  const targetMonth = ((target % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function nextDay(value) {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

const activationMode = (payment) =>
  String(payment.NoiDung || "").includes("REPLACE_NOW") ? "REPLACE_NOW" : "QUEUE_AFTER_CURRENT";

const packagePaymentDetailSql = `
  SELECT
    tt."ThanhToanID",
    tt."DangKyID",
    tt."HoiVienID",
    dk."GoiTapID",
    dk."GoiTapThoiHanID",
    g."TenGoi",
    th."SoThang",
    th."ThangTang",
    TO_CHAR(dk."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
    TO_CHAR(dk."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
    dk."GiaThanhToan",
    tt."SoTien",
    tt."PhuongThucThanhToan",
    CASE WHEN tt."NoiDung" LIKE '%REPLACE_NOW%' THEN 'REPLACE_NOW' ELSE 'QUEUE_AFTER_CURRENT' END AS "ActivationMode",
    tt."TrangThai" AS "TrangThaiThanhToan",
    dk."TrangThai" AS "TrangThaiDangKy"
  FROM thanhtoan tt
  INNER JOIN dangkygoitap dk ON dk."DangKyID" = tt."DangKyID"
  INNER JOIN goitap g ON g."GoiTapID" = dk."GoiTapID"
  INNER JOIN goitapthoihan th ON th."GoiTapThoiHanID" = dk."GoiTapThoiHanID"
`;

const Thanhtoan = (thanhtoan) => {
  this.ThanhToanID = thanhtoan.ThanhToanID;
  this.DangKyID = thanhtoan.DangKyID;
  this.HoiVienID = thanhtoan.HoiVienID;
  this.NhanVienID = thanhtoan.NhanVienID;
  this.SoTien = thanhtoan.SoTien;
  this.PhuongThucThanhToan = thanhtoan.PhuongThucThanhToan;
  this.NgayThanhToan = thanhtoan.NgayThanhToan;
  this.NoiDung = thanhtoan.NoiDung;
  this.TrangThai = thanhtoan.TrangThai;
};

Thanhtoan.createPackagePayment = (input, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();

    try {
      await query.beginTransaction();
      const [registrations] = await query.query(
        `SELECT "DangKyID", "HoiVienID", "GiaThanhToan", "TrangThai"
         FROM dangkygoitap
         WHERE "DangKyID" = $1
         FOR UPDATE`,
        [input.DangKyID],
      );
      if (!registrations.length) {
        throw appError(404, "REGISTRATION_NOT_FOUND", "Không tìm thấy đăng ký gói tập");
      }

      const registration = registrations[0];
      const [payments] = await query.query(
        `SELECT "ThanhToanID", "DangKyID", "HoiVienID", "SoTien",
                "PhuongThucThanhToan", "TrangThai"
         FROM thanhtoan
         WHERE "DangKyID" = $1
           AND "TrangThai" IN ('PENDING', 'SUCCESS')
         ORDER BY "ThanhToanID" DESC
         LIMIT 1`,
        [input.DangKyID],
      );

      if (payments.length) {
        if (payments[0].TrangThai === "PENDING") {
          const note = `PACKAGE_ACTIVATION:${input.ActivationMode || "QUEUE_AFTER_CURRENT"}; đăng ký #${registration.DangKyID}`;
          await query.query('UPDATE thanhtoan SET "NoiDung" = $1 WHERE "ThanhToanID" = $2', [note, payments[0].ThanhToanID]);
          payments[0].NoiDung = note;
        }
        await query.commit();
        return callback(null, { payment: payments[0], existing: true });
      }
      if (registration.TrangThai !== "PENDING") {
        throw appError(409, "REGISTRATION_NOT_PENDING", "Đăng ký gói tập không còn ở trạng thái PENDING");
      }

      const [result] = await query.query(
        `INSERT INTO thanhtoan
          ("DangKyID", "HoiVienID", "NhanVienID", "SoTien", "PhuongThucThanhToan",
           "NgayThanhToan", "NoiDung", "TrangThai")
         VALUES ($1, $2, NULL, $3, $4, NOW(), $5, 'PENDING')
         RETURNING "ThanhToanID"`,
        [
          registration.DangKyID,
          registration.HoiVienID,
          registration.GiaThanhToan,
          input.PhuongThucThanhToan,
          `PACKAGE_ACTIVATION:${input.ActivationMode || "QUEUE_AFTER_CURRENT"}; đăng ký #${registration.DangKyID}`,
        ],
      );
      const payment = {
        ThanhToanID: result.insertId || result[0]?.ThanhToanID,
        DangKyID: registration.DangKyID,
        HoiVienID: registration.HoiVienID,
        SoTien: registration.GiaThanhToan,
        PhuongThucThanhToan: input.PhuongThucThanhToan,
        TrangThai: "PENDING",
      };
      await query.commit();
      callback(null, { payment, existing: false });
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Thanhtoan.getPackagePaymentDetail = (ThanhToanID, callback) => {
  db.query(
    `${packagePaymentDetailSql} WHERE tt."ThanhToanID" = $1 LIMIT 1`,
    [ThanhToanID],
    (error, rows) => callback(error, rows?.[0] ?? null),
  );
};

Thanhtoan.getByRegistration = (DangKyID, callback) => {
  db.query(
    `${packagePaymentDetailSql}
     WHERE tt."DangKyID" = $1
     ORDER BY tt."ThanhToanID" DESC
     LIMIT 1`,
    [DangKyID],
    (error, rows) => callback(error, rows?.[0] ?? null),
  );
};

Thanhtoan.getHistoryByAccount = (accountId, callback) => {
  db.query(
    `SELECT ('PACKAGE-' || tt."ThanhToanID") AS id, 'PACKAGE' AS type,
      tt."ThanhToanID" AS "referenceId", g."TenGoi" AS title, tt."SoTien" AS amount,
      tt."NgayThanhToan" AS date, tt."TrangThai" AS status,
      tt."PhuongThucThanhToan" AS "paymentMethod"
     FROM thanhtoan tt
     INNER JOIN dangkygoitap dk ON dk."DangKyID" = tt."DangKyID"
     INNER JOIN goitap g ON g."GoiTapID" = dk."GoiTapID"
     INNER JOIN hoivien hv ON hv."HoiVienID" = tt."HoiVienID"
     WHERE hv."TaiKhoanID" = $1
     UNION ALL
     SELECT ('ORDER-' || dh."DonHangID"), 'PRODUCT_ORDER', dh."DonHangID",
      ('Đơn hàng #' || dh."DonHangID"), dh."TongTien", dh."NgayDat", dh."TrangThai", NULL::varchar
     FROM donhang dh
     INNER JOIN hoivien hv ON hv."HoiVienID" = dh."HoiVienID"
     WHERE hv."TaiKhoanID" = $2
     ORDER BY date DESC, id DESC`,
    [accountId, accountId],
    callback,
  );
};

Thanhtoan.confirmPackagePayment = (input, callback) => {
  const ThanhToanID = typeof input === "object" && input !== null ? input.paymentId : input;
  const confirmedByAccountId = typeof input === "object" && input !== null ? Number(input.confirmedByAccountId || 0) : 0;
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();

    try {
      await query.beginTransaction();
      const [payments] = await query.query(
        'SELECT * FROM thanhtoan WHERE "ThanhToanID" = $1 FOR UPDATE',
        [ThanhToanID],
      );
      if (!payments.length) {
        throw appError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy thanh toán");
      }
      const payment = payments[0];
      if (payment.TrangThai === "SUCCESS") {
        const [invoice] = await query.query(
          `INSERT INTO hoadon ("ThanhToanID", "NhanVienID", "TongTien", "TrangThai")
           VALUES ($1, $2, $3, 'ACTIVE')
           ON CONFLICT ("ThanhToanID") DO UPDATE
           SET "ThanhToanID" = EXCLUDED."ThanhToanID"
           RETURNING "HoaDonID"`,
          [payment.ThanhToanID, payment.NhanVienID, payment.SoTien],
        );
        const [invoices] = await query.query('SELECT "HoaDonID" FROM hoadon WHERE "ThanhToanID" = $1', [ThanhToanID]);
        await query.commit();
        return callback(null, { ...payment, HoaDonID: invoice.insertId || invoices[0].HoaDonID, alreadyConfirmed: true });
      }
      if (payment.TrangThai !== "PENDING") {
        throw appError(409, "PAYMENT_NOT_PENDING", "Chỉ thanh toán PENDING mới được xác nhận");
      }

      const [registrations] = await query.query(
        `SELECT
          d."DangKyID",
          d."HoiVienID",
          TO_CHAR(d."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
          TO_CHAR(d."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
          d."TrangThai",
          th."SoThang",
          th."ThangTang",
          TO_CHAR(${VN_TODAY}, 'YYYY-MM-DD') AS "Today"
         FROM dangkygoitap d
         INNER JOIN goitapthoihan th ON th."GoiTapThoiHanID" = d."GoiTapThoiHanID"
         WHERE d."DangKyID" = $1 FOR UPDATE OF d`,
        [payment.DangKyID],
      );
      if (!registrations.length) {
        throw appError(409, "REGISTRATION_NOT_FOUND", "Không tìm thấy đăng ký của thanh toán");
      }
      if (registrations[0].TrangThai !== "PENDING") {
        throw appError(409, "REGISTRATION_NOT_PENDING", "Đăng ký gói tập không còn ở trạng thái PENDING");
      }

      let confirmedEmployeeId = payment.NhanVienID || null;
      if (confirmedByAccountId > 0) {
        const [employees] = await query.query(
          `SELECT "NhanVienID" FROM nhanvien WHERE "TaiKhoanID" = $1 AND "TrangThai" = 'ACTIVE' LIMIT 1`,
          [confirmedByAccountId],
        );
        if (employees[0]?.NhanVienID) {
          confirmedEmployeeId = employees[0].NhanVienID;
        }
      }

      const registration = registrations[0];
      await query.query('SELECT "HoiVienID" FROM hoivien WHERE "HoiVienID" = $1 FOR UPDATE', [registration.HoiVienID]);
      const mode = activationMode(payment);
      const months = Number(registration.SoThang) + Number(registration.ThangTang || 0);
      let start = registration.NgayBatDau;
      if (mode === "REPLACE_NOW") {
        start = registration.Today;
        await query.query(
          `UPDATE dangkygoitap d
           SET "NgayKetThuc" = (${VN_TODAY} - 1)
           FROM thanhtoan p
           WHERE p."DangKyID" = d."DangKyID"
             AND p."TrangThai" = 'SUCCESS'
             AND d."HoiVienID" = $1
             AND d."DangKyID" <> $2
             AND d."TrangThai" = 'ACTIVE'
             AND d."NgayBatDau" <= ${VN_TODAY}
             AND d."NgayKetThuc" >= ${VN_TODAY}`,
          [registration.HoiVienID, payment.DangKyID],
        );
      } else {
        const [queue] = await query.query(
          `SELECT TO_CHAR(MAX(d."NgayKetThuc"), 'YYYY-MM-DD') AS "MaxNgayKetThuc"
           FROM dangkygoitap d
           INNER JOIN thanhtoan p ON p."DangKyID" = d."DangKyID" AND p."TrangThai" = 'SUCCESS'
           WHERE d."HoiVienID" = $1
             AND d."DangKyID" <> $2
             AND d."TrangThai" = 'ACTIVE'
             AND d."NgayKetThuc" >= ${VN_TODAY}`,
          [registration.HoiVienID, payment.DangKyID],
        );
        if (queue[0].MaxNgayKetThuc) start = nextDay(queue[0].MaxNgayKetThuc);
        if (registration.Today && start < registration.Today) start = registration.Today;
      }
      const end = addMonthsClamped(start, months);
      await query.query(
        `UPDATE thanhtoan SET "TrangThai" = 'SUCCESS', "NhanVienID" = $1, "NgayThanhToan" = NOW() WHERE "ThanhToanID" = $2`,
        [confirmedEmployeeId, ThanhToanID],
      );
      const [registrationUpdate] = await query.query(
        `UPDATE dangkygoitap SET "TrangThai" = 'ACTIVE', "NgayBatDau" = $1, "NgayKetThuc" = $2 WHERE "DangKyID" = $3 AND "TrangThai" = 'PENDING'`,
        [start, end, payment.DangKyID],
      );
      if (registrationUpdate.affectedRows !== 1) {
        throw appError(409, "REGISTRATION_UPDATE_FAILED", "Không thể kích hoạt đăng ký gói tập");
      }
      if (mode === "REPLACE_NOW") {
        const [upcoming] = await query.query(
          `SELECT d."DangKyID", th."SoThang", th."ThangTang"
           FROM dangkygoitap d
           INNER JOIN goitapthoihan th ON th."GoiTapThoiHanID" = d."GoiTapThoiHanID"
           INNER JOIN thanhtoan p ON p."DangKyID" = d."DangKyID" AND p."TrangThai" = 'SUCCESS'
           WHERE d."HoiVienID" = $1
             AND d."DangKyID" <> $2
             AND d."TrangThai" = 'ACTIVE'
             AND d."NgayBatDau" > ${VN_TODAY}
           ORDER BY d."NgayBatDau", d."DangKyID"
           FOR UPDATE OF d`,
          [registration.HoiVienID, payment.DangKyID],
        );
        let cursor = end;
        for (const item of upcoming) {
          const itemStart = nextDay(cursor);
          const itemEnd = addMonthsClamped(itemStart, Number(item.SoThang) + Number(item.ThangTang || 0));
          await query.query('UPDATE dangkygoitap SET "NgayBatDau" = $1, "NgayKetThuc" = $2 WHERE "DangKyID" = $3', [itemStart, itemEnd, item.DangKyID]);
          cursor = itemEnd;
        }
      }

      const [invoice] = await query.query(
        `INSERT INTO hoadon ("ThanhToanID", "NhanVienID", "TongTien", "TrangThai")
         VALUES ($1, $2, $3, 'ACTIVE')
         ON CONFLICT ("ThanhToanID") DO UPDATE
         SET "NhanVienID" = COALESCE(EXCLUDED."NhanVienID", hoadon."NhanVienID"),
             "ThanhToanID" = EXCLUDED."ThanhToanID"
         RETURNING "HoaDonID"`,
        [payment.ThanhToanID, confirmedEmployeeId, payment.SoTien],
      );
      const [invoices] = await query.query('SELECT "HoaDonID" FROM hoadon WHERE "ThanhToanID" = $1', [ThanhToanID]);

      await query.commit();
      callback(null, {
        ...payment,
        NhanVienID: confirmedEmployeeId,
        TrangThai: "SUCCESS",
        TrangThaiDangKy: "ACTIVE",
        ActivationMode: mode,
        NgayBatDau: start,
        NgayKetThuc: end,
        TinhTrangSuDung: start > registration.Today ? "UPCOMING" : "CURRENT",
        HoaDonID: invoice.insertId || invoices[0].HoaDonID,
        alreadyConfirmed: false,
      });
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Thanhtoan.cancelPackagePayment = (ThanhToanID, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();
    try {
      await query.beginTransaction();
      const [payments] = await query.query(
        'SELECT "ThanhToanID", "DangKyID", "TrangThai" FROM thanhtoan WHERE "ThanhToanID" = $1 FOR UPDATE',
        [ThanhToanID],
      );
      const payment = payments[0];
      if (!payment) throw appError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy thanh toán");
      if (payment.TrangThai !== "PENDING") {
        throw appError(409, "PAYMENT_NOT_PENDING", payment.TrangThai === "CANCELLED" ? "Thanh toán đã bị hủy" : "Chỉ thanh toán PENDING mới được từ chối");
      }
      if (!payment.DangKyID) throw appError(409, "REGISTRATION_NOT_FOUND", "Thanh toán không thuộc đăng ký gói tập");
      const [registrations] = await query.query(
        'SELECT "DangKyID", "TrangThai" FROM dangkygoitap WHERE "DangKyID" = $1 FOR UPDATE',
        [payment.DangKyID],
      );
      const registration = registrations[0];
      if (!registration) throw appError(404, "REGISTRATION_NOT_FOUND", "Không tìm thấy đăng ký gói tập");
      if (registration.TrangThai !== "PENDING") {
        throw appError(409, "REGISTRATION_NOT_PENDING", registration.TrangThai === "CANCELLED" ? "Đăng ký đã bị hủy" : "Chỉ đăng ký PENDING mới được từ chối");
      }
      const [paymentUpdate] = await query.query(
        `UPDATE thanhtoan SET "TrangThai" = 'CANCELLED' WHERE "ThanhToanID" = $1 AND "TrangThai" = 'PENDING'`,
        [ThanhToanID],
      );
      if (paymentUpdate.affectedRows !== 1) throw appError(409, "PAYMENT_UPDATE_FAILED", "Không thể hủy thanh toán");
      const [registrationUpdate] = await query.query(
        `UPDATE dangkygoitap SET "TrangThai" = 'CANCELLED' WHERE "DangKyID" = $1 AND "TrangThai" = 'PENDING'`,
        [payment.DangKyID],
      );
      if (registrationUpdate.affectedRows !== 1) throw appError(409, "REGISTRATION_UPDATE_FAILED", "Không thể từ chối đăng ký");
      await query.commit();
      callback(null, { ThanhToanID, DangKyID: payment.DangKyID, TrangThai: "CANCELLED", TrangThaiDangKy: "CANCELLED" });
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Thanhtoan.getById = (ThanhToanID, callback) => {
  const sqlString = 'SELECT * FROM thanhtoan WHERE "ThanhToanID" = $1';
  db.query(sqlString, [ThanhToanID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Thanhtoan.backfillMissingPackageInvoices = (callback) => {
  db.query(
    `INSERT INTO hoadon ("ThanhToanID", "NhanVienID", "NgayLap", "TongTien", "TrangThai")
     SELECT tt."ThanhToanID", tt."NhanVienID", tt."NgayThanhToan", tt."SoTien", 'ACTIVE'
     FROM thanhtoan tt
     LEFT JOIN hoadon hd ON hd."ThanhToanID" = tt."ThanhToanID"
     WHERE tt."TrangThai" = 'SUCCESS'
       AND tt."DangKyID" IS NOT NULL
       AND hd."HoaDonID" IS NULL
     ON CONFLICT ("ThanhToanID") DO NOTHING`,
    callback,
  );
};

Thanhtoan.getAll = (callback) => {
  const sqlString = `
    SELECT tt."ThanhToanID", tt."HoiVienID", hv."HoTen" AS "HoiVien",
      tt."NoiDung", tt."SoTien", tt."PhuongThucThanhToan", tt."NgayThanhToan",
      tt."TrangThai", hd."HoaDonID",
      CASE WHEN tt."DangKyID" IS NOT NULL THEN 'PACKAGE'
           WHEN sc."DonHangID" IS NOT NULL THEN 'SHOP'
           ELSE 'UNKNOWN' END AS "Loai",
      tt."DangKyID", sc."DonHangID"
    FROM thanhtoan tt
    JOIN hoivien hv ON hv."HoiVienID" = tt."HoiVienID"
    LEFT JOIN hoadon hd ON hd."ThanhToanID" = tt."ThanhToanID"
    LEFT JOIN shopcheckout sc ON sc."ThanhToanID" = tt."ThanhToanID"
    ORDER BY tt."NgayThanhToan" DESC, tt."ThanhToanID" DESC`;
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

module.exports = Thanhtoan;
