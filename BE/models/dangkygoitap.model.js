const db = require("../common/db");

function appError(status, code, message, data) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.data = data;
  return error;
}

function addMonthsClamped(dateString, months) {
  const [year, month, day] = dateString.split("-").map(Number);
  const targetMonthIndex = month - 1 + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const result = new Date(
    Date.UTC(targetYear, normalizedMonth, Math.min(day, lastDay)),
  );

  return [
    result.getUTCFullYear(),
    String(result.getUTCMonth() + 1).padStart(2, "0"),
    String(result.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function ymd(value) {
  if (typeof value === "string") return value.slice(0, 10);
  return value?.toISOString().slice(0, 10);
}

function nextDay(value) {
  const date = new Date(`${ymd(value)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

const Dangkygoitap = (dangkygoitap) => {
  this.DangKyID = dangkygoitap.DangKyID;
  this.HoiVienID = dangkygoitap.HoiVienID;
  this.GoiTapID = dangkygoitap.GoiTapID;
  this.GoiTapThoiHanID = dangkygoitap.GoiTapThoiHanID;
  this.NgayDangKy = dangkygoitap.NgayDangKy;
  this.NgayBatDau = dangkygoitap.NgayBatDau;
  this.NgayKetThuc = dangkygoitap.NgayKetThuc;
  this.GiaThanhToan = dangkygoitap.GiaThanhToan;
  this.TrangThai = dangkygoitap.TrangThai;
};

Dangkygoitap.getById = (DangKyID, callback) => {
  db.query('SELECT * FROM dangkygoitap WHERE "DangKyID" = $1', [DangKyID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Dangkygoitap.getDetailById = (DangKyID, callback) => {
  const sqlString = `
    SELECT
      d."DangKyID",
      d."HoiVienID",
      d."GoiTapID",
      d."GoiTapThoiHanID",
      d."NgayDangKy",
      TO_CHAR(d."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
      TO_CHAR(d."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
      d."GiaThanhToan",
      d."TrangThai",
      g."TenGoi",
      t."SoThang",
      t."ThangTang",
      t."GiaGoc",
      t."GiaBan",
      COALESCE(SUM(km."SoTienGiam"), 0) AS "SoTienGiam"
    FROM dangkygoitap d
    INNER JOIN goitap g
      ON g."GoiTapID" = d."GoiTapID"
    INNER JOIN goitapthoihan t
      ON t."GoiTapThoiHanID" = d."GoiTapThoiHanID"
    LEFT JOIN apdungkhuyenmaigoitap km
      ON km."DangKyID" = d."DangKyID"
    WHERE d."DangKyID" = $1
    GROUP BY
      d."DangKyID",
      d."HoiVienID",
      d."GoiTapID",
      d."GoiTapThoiHanID",
      d."NgayDangKy",
      d."NgayBatDau",
      d."NgayKetThuc",
      d."GiaThanhToan",
      d."TrangThai",
      g."TenGoi",
      t."SoThang",
      t."ThangTang",
      t."GiaGoc",
      t."GiaBan"
    LIMIT 1
  `;

  db.query(sqlString, [DangKyID], (err, result) => {
    if (err) return callback(err);
    callback(null, result?.[0] ?? null);
  });
};

Dangkygoitap.getCurrentMembershipByAccount = (TaiKhoanID, callback) => {
  const todaySql = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
  const sqlString = `
    SELECT
      dk."DangKyID",
      dk."HoiVienID",
      dk."GoiTapID",
      dk."GoiTapThoiHanID",
      g."TenGoi",
      th."SoThang",
      th."ThangTang",
      TO_CHAR(dk."NgayDangKy" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "NgayDangKy",
      TO_CHAR(dk."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
      TO_CHAR(dk."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
      dk."GiaThanhToan",
      dk."TrangThai" AS "TrangThaiDangKy",
      tt."ThanhToanID",
      tt."SoTien",
      tt."PhuongThucThanhToan",
      tt."TrangThai" AS "TrangThaiThanhToan",
      CASE
        WHEN dk."NgayBatDau" > ${todaySql} THEN 'UPCOMING'
        ELSE 'ACTIVE'
      END AS "TinhTrangSuDung"
    FROM hoivien hv
    INNER JOIN dangkygoitap dk ON dk."HoiVienID" = hv."HoiVienID"
    INNER JOIN goitap g ON g."GoiTapID" = dk."GoiTapID"
    INNER JOIN goitapthoihan th
      ON th."GoiTapThoiHanID" = dk."GoiTapThoiHanID"
    INNER JOIN thanhtoan tt
      ON tt."DangKyID" = dk."DangKyID"
      AND tt."TrangThai" = 'SUCCESS'
    WHERE hv."TaiKhoanID" = $1
      AND dk."TrangThai" = 'ACTIVE'
      AND dk."NgayKetThuc" >= ${todaySql}
    ORDER BY
      CASE
        WHEN dk."NgayBatDau" <= ${todaySql}
         AND dk."NgayKetThuc" >= ${todaySql} THEN 0
        ELSE 1
      END,
      dk."NgayBatDau" DESC,
      dk."DangKyID" DESC,
      tt."ThanhToanID" DESC
    LIMIT 1
  `;

  db.query(sqlString, [TaiKhoanID], (err, result) => {
    if (err) return callback(err);
    callback(null, result?.[0] ?? null);
  });
};

Dangkygoitap.getOwnedMembershipsByAccount = (TaiKhoanID, callback) => {
  const todaySql = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
  db.query(
    `SELECT dk."DangKyID", dk."HoiVienID", dk."GoiTapID", dk."GoiTapThoiHanID",
      g."TenGoi", th."SoThang", th."ThangTang",
      TO_CHAR(dk."NgayDangKy" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "NgayDangKy",
      TO_CHAR(dk."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
      TO_CHAR(dk."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
      dk."GiaThanhToan", dk."TrangThai" AS "TrangThaiDangKy",
      tt."ThanhToanID", tt."SoTien", tt."PhuongThucThanhToan",
      tt."TrangThai" AS "TrangThaiThanhToan",
      CASE WHEN dk."NgayBatDau" <= ${todaySql} AND dk."NgayKetThuc" >= ${todaySql}
        THEN 'CURRENT' ELSE 'UPCOMING' END AS "TinhTrangSuDung"
    FROM hoivien hv
    INNER JOIN dangkygoitap dk ON dk."HoiVienID" = hv."HoiVienID" AND dk."TrangThai" = 'ACTIVE'
    INNER JOIN goitap g ON g."GoiTapID" = dk."GoiTapID"
    INNER JOIN goitapthoihan th ON th."GoiTapThoiHanID" = dk."GoiTapThoiHanID"
    INNER JOIN thanhtoan tt ON tt."ThanhToanID" = (
      SELECT MAX(p."ThanhToanID") FROM thanhtoan p
      WHERE p."DangKyID" = dk."DangKyID" AND p."TrangThai" = 'SUCCESS'
    )
    WHERE hv."TaiKhoanID" = $1 AND dk."NgayKetThuc" >= ${todaySql}
    ORDER BY dk."NgayBatDau" ASC, dk."DangKyID" ASC`,
    [TaiKhoanID],
    (error, rows) => {
      if (error) return callback(error);
      callback(null, {
        current: rows.find((row) => row.TinhTrangSuDung === "CURRENT") || null,
        upcoming: rows.filter((row) => row.TinhTrangSuDung === "UPCOMING"),
      });
    }
  );
};

Dangkygoitap.getPendingByAccount = (TaiKhoanID, callback) => {
  db.query(
    `SELECT d."DangKyID", d."GoiTapID", d."GoiTapThoiHanID", d."GiaThanhToan",
      g."TenGoi", th."SoThang", th."ThangTang"
    FROM dangkygoitap d
    JOIN hoivien h ON h."HoiVienID" = d."HoiVienID"
    JOIN goitap g ON g."GoiTapID" = d."GoiTapID"
    JOIN goitapthoihan th ON th."GoiTapThoiHanID" = d."GoiTapThoiHanID"
    WHERE h."TaiKhoanID" = $1 AND d."TrangThai" = 'PENDING'
      AND NOT EXISTS (
        SELECT 1 FROM thanhtoan p WHERE p."DangKyID" = d."DangKyID"
          AND p."TrangThai" IN ('SUCCESS', 'CANCELLED')
      )
    ORDER BY d."DangKyID" DESC LIMIT 1`,
    [TaiKhoanID],
    (e, rows) => callback(e, rows?.[0] || null)
  );
};

Dangkygoitap.getAll = (callback) => {
  db.query("SELECT * FROM dangkygoitap", (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Dangkygoitap.expireElapsedSubscriptions = (callback) => {
  db.query(
    `UPDATE dangkygoitap SET "TrangThai" = 'EXPIRED'
     WHERE "TrangThai" = 'ACTIVE' AND "NgayKetThuc" < (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`,
    (err, result) => {
      if (err) return callback(err);
      callback(null, { expired: Number(result?.affectedRows ?? result?.rowCount ?? 0) });
    },
  );
};

Dangkygoitap.getAdminAll = (callback) => {
  const todaySql = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
  db.query(
    `SELECT d."DangKyID", d."HoiVienID", h."HoTen", h."SoDienThoai", d."GoiTapID", g."TenGoi",
      d."GoiTapThoiHanID", t."SoThang", t."ThangTang",
      TO_CHAR(d."NgayDangKy" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "NgayDangKy",
      TO_CHAR(d."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
      TO_CHAR(d."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
      d."GiaThanhToan",
      CASE WHEN d."TrangThai" = 'ACTIVE' AND d."NgayKetThuc" < ${todaySql} THEN 'EXPIRED' ELSE d."TrangThai" END AS "TrangThaiDangKy",
      tt."ThanhToanID", tt."SoTien",
      COALESCE(tt."TrangThai", 'UNPAID') AS "TrangThaiThanhToan", tt."PhuongThucThanhToan",
      GREATEST((d."NgayKetThuc" - ${todaySql}), 0)::int AS "SoNgayConLai"
    FROM dangkygoitap d
    INNER JOIN hoivien h ON h."HoiVienID" = d."HoiVienID"
    INNER JOIN goitap g ON g."GoiTapID" = d."GoiTapID"
    INNER JOIN goitapthoihan t ON t."GoiTapThoiHanID" = d."GoiTapThoiHanID"
    LEFT JOIN thanhtoan tt ON tt."ThanhToanID" = (
      SELECT tt2."ThanhToanID" FROM thanhtoan tt2
      WHERE tt2."DangKyID" = d."DangKyID"
      ORDER BY CASE tt2."TrangThai" WHEN 'SUCCESS' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END,
        tt2."ThanhToanID" DESC
      LIMIT 1
    )
    ORDER BY d."DangKyID" DESC`,
    callback
  );
};

Dangkygoitap.renew = (input, callback) => {
  const registrationId = typeof input === "object" && input !== null ? input.registrationId : input;
  const authAccountId = typeof input === "object" && input !== null ? input.authAccountId : null;
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const q = connection.promise();
    try {
      await q.beginTransaction();
      const [rows] = await q.query(
        `SELECT d.*, t."SoThang", t."ThangTang", t."GiaBan", g."TrangThai" AS "GoiTapTrangThai", t."TrangThai" AS "ThoiHanTrangThai",
          h."TaiKhoanID", h."TrangThai" AS "HoiVienTrangThai", tk."TrangThai" AS "TaiKhoanTrangThai"
         FROM dangkygoitap d
         INNER JOIN goitap g ON g."GoiTapID" = d."GoiTapID"
         INNER JOIN goitapthoihan t ON t."GoiTapThoiHanID" = d."GoiTapThoiHanID"
         INNER JOIN hoivien h ON h."HoiVienID" = d."HoiVienID"
         INNER JOIN taikhoan tk ON tk."TaiKhoanID" = h."TaiKhoanID"
         WHERE d."DangKyID" = $1 FOR UPDATE`,
        [registrationId]
      );
      if (!rows.length) throw appError(404, "REGISTRATION_NOT_FOUND", "Không tìm thấy đăng ký");
      const old = rows[0];
      if (authAccountId && Number(old.TaiKhoanID) !== Number(authAccountId)) {
        throw appError(403, "FORBIDDEN", "Không được truy cập dữ liệu của tài khoản khác.");
      }
      if (old.HoiVienTrangThai !== "ACTIVE" || old.TaiKhoanTrangThai !== "ACTIVE") {
        throw appError(403, "MEMBER_INACTIVE", "Hội viên không được phép gia hạn gói tập");
      }
      if (old.GoiTapTrangThai !== "ACTIVE" || old.ThoiHanTrangThai !== "ACTIVE") {
        throw appError(409, "PACKAGE_INACTIVE", "Gói hoặc thời hạn đã ngừng hoạt động");
      }
      await q.query('SELECT "HoiVienID" FROM hoivien WHERE "HoiVienID" = $1 FOR UPDATE', [old.HoiVienID]);
      const [pending] = await q.query(
        `SELECT d."DangKyID" FROM dangkygoitap d
         WHERE d."HoiVienID" = $1 AND d."TrangThai" = 'PENDING'
           AND NOT EXISTS (SELECT 1 FROM thanhtoan p WHERE p."DangKyID" = d."DangKyID" AND p."TrangThai" IN ('SUCCESS', 'CANCELLED'))
         ORDER BY d."DangKyID" DESC LIMIT 1`,
        [old.HoiVienID]
      );
      if (pending.length) {
        throw appError(409, "PENDING_EXISTS", "Đã có lần gia hạn đang chờ thanh toán", { DangKyID: pending[0].DangKyID });
      }
      const todaySql = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
      const [queue] = await q.query(
        `SELECT TO_CHAR(MAX(d."NgayKetThuc"), 'YYYY-MM-DD') AS "MaxNgayKetThuc",
          TO_CHAR(${todaySql}, 'YYYY-MM-DD') AS "Today"
         FROM dangkygoitap d
         INNER JOIN thanhtoan p ON p."DangKyID" = d."DangKyID" AND p."TrangThai" = 'SUCCESS'
         WHERE d."HoiVienID" = $1 AND d."TrangThai" = 'ACTIVE' AND d."NgayKetThuc" >= ${todaySql}`,
        [old.HoiVienID]
      );
      const today = ymd(queue[0]?.Today) || new Date().toISOString().slice(0, 10);
      const start = queue[0].MaxNgayKetThuc ? nextDay(queue[0].MaxNgayKetThuc) : today;
      const end = addMonthsClamped(start, Number(old.SoThang) + Number(old.ThangTang || 0));
      const [created] = await q.query(
        `INSERT INTO dangkygoitap
          ("HoiVienID", "GoiTapID", "GoiTapThoiHanID", "NgayDangKy", "NgayBatDau", "NgayKetThuc", "GiaThanhToan", "TrangThai")
         VALUES ($1, $2, $3, NOW(), $4, $5, $6, 'PENDING')
         RETURNING "DangKyID"`,
        [old.HoiVienID, old.GoiTapID, old.GoiTapThoiHanID, start, end, old.GiaBan]
      );
      await q.commit();
      callback(null, { DangKyID: created?.[0]?.DangKyID ?? created.insertId, TrangThaiDangKy: "PENDING", NgayBatDau: start, NgayKetThuc: end });
    } catch (e) {
      try {
        await q.rollback();
      } catch (_) {}
      callback(e);
    } finally {
      connection.release();
    }
  });
};

Dangkygoitap.register = (input, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);

    const query = connection.promise();

    try {
      await query.beginTransaction();

      const [members] = await query.query(
        `SELECT
           h."HoiVienID",
           h."TaiKhoanID",
           h."TrangThai" AS "HoiVienTrangThai",
           t."VaiTro",
           t."TrangThai" AS "TaiKhoanTrangThai"
         FROM hoivien h
         INNER JOIN taikhoan t ON t."TaiKhoanID" = h."TaiKhoanID"
         WHERE h."TaiKhoanID" = $1
         LIMIT 1
         FOR UPDATE`,
        [input.TaiKhoanID],
      );

      if (!members.length) {
        throw appError(404, "MEMBER_NOT_FOUND", "Không tìm thấy hồ sơ hội viên");
      }

      const member = members[0];
      if (
        member.HoiVienTrangThai !== "ACTIVE" ||
        member.TaiKhoanTrangThai !== "ACTIVE" ||
        member.VaiTro !== "CUSTOMER"
      ) {
        throw appError(403, "MEMBER_INACTIVE", "Hội viên không được phép đăng ký gói tập");
      }

      const [packages] = await query.query(
        `SELECT
           g."GoiTapID",
           g."TenGoi",
           g."TrangThai" AS "GoiTapTrangThai",
           th."GoiTapThoiHanID",
           th."SoThang",
           th."ThangTang",
           th."GiaGoc",
           th."GiaBan",
           th."TrangThai" AS "ThoiHanTrangThai"
         FROM goitap g
         INNER JOIN goitapthoihan th
           ON th."GoiTapID" = g."GoiTapID"
         WHERE g."GoiTapID" = $1
           AND th."GoiTapThoiHanID" = $2
         LIMIT 1`,
        [input.GoiTapID, input.GoiTapThoiHanID],
      );

      if (!packages.length) {
        throw appError(
          404,
          "PACKAGE_DURATION_NOT_FOUND",
          "Không tìm thấy gói tập hoặc thời hạn đã chọn",
        );
      }

      const selectedPackage = packages[0];
      if (
        selectedPackage.GoiTapTrangThai !== "ACTIVE" ||
        selectedPackage.ThoiHanTrangThai !== "ACTIVE"
      ) {
        throw appError(409, "PACKAGE_INACTIVE", "Gói tập hoặc thời hạn hiện không mở đăng ký");
      }

      const [duplicates] = await query.query(
        `SELECT d."DangKyID" FROM dangkygoitap d
         WHERE d."HoiVienID" = $1 AND d."TrangThai" = 'PENDING'
           AND NOT EXISTS (
             SELECT 1 FROM thanhtoan p WHERE p."DangKyID" = d."DangKyID"
               AND p."TrangThai" IN ('SUCCESS', 'CANCELLED')
           )
         ORDER BY d."DangKyID" DESC LIMIT 1`,
        [member.HoiVienID],
      );

      if (duplicates.length) {
        throw appError(
          409,
          "PENDING_EXISTS",
          "Bạn đã có đăng ký gói này đang chờ xử lý",
          { DangKyID: duplicates[0].DangKyID },
        );
      }

      const giaBan = Number(selectedPackage.GiaBan);
      let discount = 0;
      let promotion = null;

      if (input.MaKhuyenMai) {
        const [promotions] = await query.query(
          `SELECT
             "KhuyenMaiID",
             "MaKhuyenMai",
             "PhanTramGiam",
             "SoTienGiam"
           FROM khuyenmai
           WHERE "MaKhuyenMai" = $1
             AND "TrangThai" = 'ACTIVE'
             AND "NgayBatDau" <= NOW()
             AND "NgayKetThuc" >= NOW()
           LIMIT 1`,
          [input.MaKhuyenMai],
        );

        if (!promotions.length) {
          throw appError(400, "INVALID_VOUCHER", "Mã khuyến mãi không hợp lệ hoặc đã hết hạn");
        }

        promotion = promotions[0];
        const fixedDiscount = Number(promotion.SoTienGiam || 0);
        const percentDiscount = Number(promotion.PhanTramGiam || 0);

        if (fixedDiscount > 0) {
          discount = fixedDiscount;
        } else if (percentDiscount > 0) {
          discount = Math.round((giaBan * percentDiscount) / 100);
        }

        discount = Math.min(giaBan, Math.max(0, discount));
      }

      const giaThanhToan = Math.max(0, giaBan - discount);
      const totalMonths =
        Number(selectedPackage.SoThang) + Number(selectedPackage.ThangTang || 0);
      const todaySql = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
      const [queue] = await query.query(
        `SELECT TO_CHAR(MAX(d."NgayKetThuc"), 'YYYY-MM-DD') AS "MaxNgayKetThuc",
                TO_CHAR(${todaySql}, 'YYYY-MM-DD') AS "Today"
         FROM dangkygoitap d
         INNER JOIN thanhtoan p ON p."DangKyID" = d."DangKyID" AND p."TrangThai" = 'SUCCESS'
         WHERE d."HoiVienID" = $1 AND d."TrangThai" = 'ACTIVE'
           AND d."NgayKetThuc" >= ${todaySql}`,
        [member.HoiVienID],
      );
      const activationMode = input.ActivationMode || "QUEUE_AFTER_CURRENT";
      const effectiveStart = activationMode === "REPLACE_NOW"
        ? ymd(queue[0].Today)
        : queue[0].MaxNgayKetThuc
          ? nextDay(queue[0].MaxNgayKetThuc)
          : input.NgayBatDau;
      const ngayKetThuc = addMonthsClamped(effectiveStart, totalMonths);

      const [insertResult] = await query.query(
        `INSERT INTO dangkygoitap
          (
            "HoiVienID",
            "GoiTapID",
            "GoiTapThoiHanID",
            "NgayDangKy",
            "NgayBatDau",
            "NgayKetThuc",
            "GiaThanhToan",
            "TrangThai"
          )
         VALUES ($1, $2, $3, NOW(), $4, $5, $6, 'PENDING')
         RETURNING "DangKyID"`,
        [
          member.HoiVienID,
          input.GoiTapID,
          input.GoiTapThoiHanID,
          effectiveStart,
          ngayKetThuc,
          giaThanhToan,
        ],
      );

      const dangKyID = insertResult?.[0]?.DangKyID ?? insertResult.insertId;

      if (promotion && discount > 0) {
        await query.query(
          `INSERT INTO apdungkhuyenmaigoitap
            ("KhuyenMaiID", "DangKyID", "SoTienGiam", "NgayApDung")
           VALUES ($1, $2, $3, NOW())`,
          [promotion.KhuyenMaiID, dangKyID, discount],
        );
      }

      await query.commit();

      callback(null, {
        DangKyID: dangKyID,
        HoiVienID: member.HoiVienID,
        GoiTapID: input.GoiTapID,
        GoiTapThoiHanID: input.GoiTapThoiHanID,
        TenGoi: selectedPackage.TenGoi,
        SoThang: Number(selectedPackage.SoThang),
        ThangTang: Number(selectedPackage.ThangTang || 0),
        ActivationMode: activationMode,
        NgayBatDau: effectiveStart,
        NgayKetThuc: ngayKetThuc,
        TinhTrangSuDung: effectiveStart > ymd(queue[0].Today) ? "UPCOMING" : "CURRENT",
        GiaGoc: Number(selectedPackage.GiaGoc),
        GiaBan: giaBan,
        SoTienGiam: discount,
        GiaThanhToan: giaThanhToan,
        MaKhuyenMai: promotion?.MaKhuyenMai ?? null,
        TrangThai: "PENDING",
      });
    } catch (error) {
      try {
        await query.rollback();
      } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

module.exports = Dangkygoitap;
