const db = require("../common/db");

function appError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

const VN_TODAY = `(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;

const Checkin = (checkin) => {
  this.CheckInID = checkin.CheckInID;
  this.HoiVienID = checkin.HoiVienID;
  this.MaQRID = checkin.MaQRID;
  this.ThoiGianCheckIn = checkin.ThoiGianCheckIn;
  this.ThoiGianCheckOut = checkin.ThoiGianCheckOut;
  this.TrangThai = checkin.TrangThai;
};

Checkin.getById = (CheckInID, callback) => {
  const sqlString = 'SELECT * FROM checkin WHERE "CheckInID" = $1';
  db.query(sqlString, [CheckInID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Checkin.getAll = (callback) => {
  const sqlString = "SELECT * FROM checkin";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Checkin.getCrowding = (callback) => {
  const q = db.promise();
  Promise.all([
    q.query(`SELECT
      COUNT(CASE WHEN "TrangThai" = 'CHECKED_IN' AND "ThoiGianCheckOut" IS NULL
        AND ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN_TODAY}
        THEN 1 END)::int AS "currentCount",
      COUNT(CASE WHEN "TrangThai" = 'CHECKED_OUT' AND "ThoiGianCheckOut" IS NOT NULL
        AND "ThoiGianCheckOut" > "ThoiGianCheckIn"
        AND ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${VN_TODAY}
        AND "ThoiGianCheckOut" > ((${VN_TODAY} - 28)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        AND "ThoiGianCheckOut" <= NOW() THEN 1 END)::int AS "sampleSessions",
      TO_CHAR(${VN_TODAY} - 28, 'YYYY-MM-DD') AS "dateFrom",
      TO_CHAR(${VN_TODAY} - 1, 'YYYY-MM-DD') AS "dateTo"
      FROM checkin`),
    q.query(`WITH days AS (
        SELECT gs::date AS day
        FROM generate_series(
          (${VN_TODAY} - 28)::timestamp,
          (${VN_TODAY} - 1)::timestamp,
          INTERVAL '1 day'
        ) AS gs
      ), hours AS (
        SELECT generate_series(0, 23) AS hour
      ), slots AS (
        SELECT
          h.hour,
          d.day,
          ((d.day::timestamp + make_time(h.hour, 0, 0)) AT TIME ZONE 'Asia/Ho_Chi_Minh') AS start_at,
          ((d.day::timestamp + make_time(h.hour, 0, 0) + INTERVAL '1 hour') AT TIME ZONE 'Asia/Ho_Chi_Minh') AS end_at
        FROM days d CROSS JOIN hours h
      )
      SELECT
        s.hour AS "hour",
        COUNT(DISTINCT c."CheckInID")::int AS "sessions",
        (COALESCE(SUM(EXTRACT(EPOCH FROM (
          LEAST(c."ThoiGianCheckOut", s.end_at) - GREATEST(c."ThoiGianCheckIn", s.start_at)
        ))), 0) / (28.0 * 3600.0)) AS "averageCount"
      FROM slots s
      LEFT JOIN checkin c
        ON c."TrangThai" = 'CHECKED_OUT'
        AND c."ThoiGianCheckOut" IS NOT NULL
        AND c."ThoiGianCheckOut" > c."ThoiGianCheckIn"
        AND c."ThoiGianCheckOut" <= NOW()
        AND c."ThoiGianCheckIn" < s.end_at
        AND c."ThoiGianCheckOut" > s.start_at
      GROUP BY s.hour
      ORDER BY s.hour`),
  ]).then(([[summary], [hours]]) => callback(null, {
    ...summary[0],
    days: 28,
    hours: hours.map((row) => ({
      hour: Number(row.hour),
      sessions: Number(row.sessions),
      averageCount: Number(row.averageCount),
    })),
  }), callback);
};

const adminSelect = `SELECT
  ci."CheckInID",
  ci."HoiVienID",
  hv."HoTen",
  hv."SoDienThoai",
  hv."AnhDaiDien",
  GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (COALESCE(ci."ThoiGianCheckOut", NOW()) - ci."ThoiGianCheckIn")))::bigint) AS "ThoiGianDaTap",
  TO_CHAR(ci."ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "ThoiGianCheckIn",
  TO_CHAR(ci."ThoiGianCheckOut" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "ThoiGianCheckOut",
  ci."TrangThai",
  CASE WHEN ci."MaQRID" IS NULL THEN 'FACE' ELSE 'QR' END AS "PhuongThuc"
  FROM checkin ci INNER JOIN hoivien hv ON hv."HoiVienID" = ci."HoiVienID"`;

Checkin.getAdminToday = (callback) => {
  db.query(
    `${adminSelect} WHERE ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN_TODAY} ORDER BY ci."ThoiGianCheckIn" DESC, ci."CheckInID" DESC`,
    (error, rows) => {
      if (error) return callback(error);
      callback(null, {
        metrics: {
          total: rows.length,
          present: rows.filter((row) => row.TrangThai === "CHECKED_IN" && !row.ThoiGianCheckOut).length,
          checkedOut: rows.filter((row) => row.TrangThai === "CHECKED_OUT").length,
        },
        rows,
      });
    },
  );
};

function parseMemberCodeId(term) {
  const match = String(term || "").trim().match(/^(?:hv[-_\s]*)?0*([1-9]\d*)$/i);
  return match ? Number(match[1]) : null;
}

Checkin.getAdminHistory = (filters, callback) => {
  const where = [];
  const params = [];
  const addParam = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.q) {
    const memberId = parseMemberCodeId(filters.q);
    const term = `%${filters.q}%`;
    const p1 = addParam(term);
    const p2 = addParam(term);
    const p3 = addParam(term);
    const p4 = addParam(memberId);
    const p5 = addParam(memberId);
    where.push(`(hv."HoTen" ILIKE ${p1} OR hv."SoDienThoai" ILIKE ${p2} OR CAST(ci."HoiVienID" AS TEXT) ILIKE ${p3} OR (${p4}::int IS NOT NULL AND ci."HoiVienID" = ${p5}::int))`);
  }
  if (filters.from) {
    const pFrom = addParam(`${filters.from} 00:00:00`);
    where.push(`ci."ThoiGianCheckIn" >= (${pFrom}::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  }
  if (filters.to) {
    const pTo = addParam(filters.to);
    where.push(`ci."ThoiGianCheckIn" < ((${pTo}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  }
  if (filters.status) {
    const pStatus = addParam(filters.status);
    where.push(`ci."TrangThai" = ${pStatus}`);
  }

  const clause = where.length ? ` WHERE ${where.join(" AND ")}` : "";
  db.query(
    `SELECT COUNT(*)::int AS "total" FROM checkin ci INNER JOIN hoivien hv ON hv."HoiVienID" = ci."HoiVienID"${clause}`,
    params,
    (countError, countRows) => {
      if (countError) return callback(countError);
      const limitParam = `$${params.length + 1}`;
      const offsetParam = `$${params.length + 2}`;
      db.query(
        `${adminSelect}${clause} ORDER BY ci."ThoiGianCheckIn" DESC, ci."CheckInID" DESC LIMIT ${limitParam} OFFSET ${offsetParam}`,
        [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
        (error, rows) => {
          if (error) return callback(error);
          callback(null, {
            rows,
            total: Number(countRows[0].total),
            page: filters.page,
            pageSize: filters.pageSize,
          });
        },
      );
    },
  );
};

Checkin.getEligibilityByAccount = (TaiKhoanID, callback) => {
  const sqlString = `
    SELECT
      tk."TaiKhoanID",
      tk."TrangThai" AS "TrangThaiTaiKhoan",
      hv."HoiVienID",
      hv."TrangThai" AS "TrangThaiHoiVien",
      dk."DangKyID",
      dk."NgayBatDau",
      dk."NgayKetThuc",
      dk."TrangThai" AS "TrangThaiDangKy",
      tt."TrangThai" AS "TrangThaiThanhToan",
      CASE
        WHEN dk."NgayBatDau" > ${VN_TODAY} THEN 'MEMBERSHIP_NOT_STARTED'
        WHEN dk."NgayKetThuc" < ${VN_TODAY} THEN 'MEMBERSHIP_EXPIRED'
        ELSE 'OK'
      END AS "TinhTrangNgay"
    FROM taikhoan tk
    LEFT JOIN hoivien hv ON hv."TaiKhoanID" = tk."TaiKhoanID"
    LEFT JOIN dangkygoitap dk
      ON dk."DangKyID" = (
        SELECT selected."DangKyID"
        FROM dangkygoitap selected
        WHERE selected."HoiVienID" = hv."HoiVienID"
        ORDER BY
          CASE
            WHEN selected."TrangThai" = 'ACTIVE'
             AND selected."NgayBatDau" <= ${VN_TODAY}
             AND selected."NgayKetThuc" >= ${VN_TODAY}
             AND EXISTS (
               SELECT 1 FROM thanhtoan paid
               WHERE paid."DangKyID" = selected."DangKyID"
                 AND paid."TrangThai" = 'SUCCESS'
             ) THEN 0
            ELSE 1
          END,
          selected."NgayBatDau" DESC,
          selected."DangKyID" DESC
        LIMIT 1
      )
    LEFT JOIN thanhtoan tt
      ON tt."ThanhToanID" = (
        SELECT payment."ThanhToanID"
        FROM thanhtoan payment
        WHERE payment."DangKyID" = dk."DangKyID"
        ORDER BY payment."ThanhToanID" DESC
        LIMIT 1
      )
    WHERE tk."TaiKhoanID" = $1
    LIMIT 1
  `;

  db.query(sqlString, [TaiKhoanID], (err, result) => {
    if (err) return callback(err);
    callback(null, result?.[0] ?? null);
  });
};

function validateQr(rows) {
  if (!rows.length) throw appError(404, "QR_NOT_ISSUED", "Mã QR chưa được Backend cấp");
  const qr = rows[0];
  if (qr.TrangThai !== "ACTIVE") throw appError(409, "QR_NOT_ACTIVE", "Mã QR đã dùng hoặc bị thu hồi");
  const isExpired = qr.IsExpired !== undefined && qr.IsExpired !== null
    ? Boolean(typeof qr.IsExpired === "boolean" ? qr.IsExpired : Number(qr.IsExpired))
    : new Date(qr.NgayHetHan).getTime() <= Date.now();
  if (isExpired) throw appError(410, "QR_EXPIRED", "Mã QR đã hết hạn");
  return qr;
}

async function readEligibility(query, input, lock = false) {
  const suffix = lock ? " FOR UPDATE" : "";
  // Lock the member too: two different QR codes must not create parallel sessions.
  if (lock) await query.query('SELECT "HoiVienID" FROM hoivien WHERE "HoiVienID" = $1 FOR UPDATE', [input.HoiVienID]);
  const [memberships] = await query.query(
    `SELECT dk."DangKyID", dk."HoiVienID", dk."TrangThai" AS "TrangThaiDangKy",
      TO_CHAR(dk."NgayBatDau", 'YYYY-MM-DD') AS "NgayBatDau",
      TO_CHAR(dk."NgayKetThuc", 'YYYY-MM-DD') AS "NgayKetThuc",
      GREATEST(0, (dk."NgayKetThuc" - ${VN_TODAY}))::int AS "SoNgayConLai",
      CASE WHEN dk."NgayBatDau" IS NULL OR dk."NgayKetThuc" IS NULL THEN 'MEMBERSHIP_DATE_INVALID'
        WHEN dk."NgayBatDau" > ${VN_TODAY} THEN 'MEMBERSHIP_NOT_STARTED'
        WHEN dk."NgayKetThuc" < ${VN_TODAY} THEN 'MEMBERSHIP_EXPIRED' ELSE 'OK' END AS "TinhTrangNgay",
      hv."HoTen", hv."SoDienThoai", hv."AnhDaiDien",
      hv."TrangThai" AS "TrangThaiHoiVien", tk."TrangThai" AS "TrangThaiTaiKhoan", g."TenGoi"
     FROM dangkygoitap dk
     INNER JOIN hoivien hv ON hv."HoiVienID" = dk."HoiVienID"
     INNER JOIN taikhoan tk ON tk."TaiKhoanID" = hv."TaiKhoanID"
     INNER JOIN goitap g ON g."GoiTapID" = dk."GoiTapID"
     WHERE dk."DangKyID" = $1 AND dk."HoiVienID" = $2${suffix ? " FOR UPDATE OF dk" : ""}`,
    [input.DangKyID, input.HoiVienID],
  );
  if (!memberships.length) throw appError(403, "MEMBERSHIP_NOT_ACTIVE", "Không tìm thấy gói tập hợp lệ");
  const membership = memberships[0];
  const [payments] = await query.query(
    `SELECT "TrangThai" FROM thanhtoan WHERE "DangKyID" = $1
      ORDER BY CASE WHEN "TrangThai" = 'SUCCESS' THEN 0 ELSE 1 END, "ThanhToanID" DESC LIMIT 1${suffix}`,
    [input.DangKyID],
  );
  const [sessions] = await query.query(
    `SELECT "CheckInID" FROM checkin WHERE "HoiVienID" = $1 AND "TrangThai" = 'CHECKED_IN'
      AND "ThoiGianCheckOut" IS NULL AND ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN_TODAY}
      ORDER BY "CheckInID" DESC LIMIT 1${suffix}`,
    [input.HoiVienID],
  );
  const reasons = [];
  const add = (condition, code, message) => { if (condition) reasons.push({ code, message }); };
  add(membership.TrangThaiTaiKhoan !== "ACTIVE", "ACCOUNT_NOT_ACTIVE", "Tài khoản chưa hoạt động hoặc đã bị khóa.");
  add(membership.TrangThaiHoiVien !== "ACTIVE", "MEMBER_NOT_ACTIVE", "Hội viên chưa hoạt động hoặc đã bị khóa.");
  add(membership.TrangThaiDangKy !== "ACTIVE", "MEMBERSHIP_NOT_ACTIVE", "Đăng ký gói tập chưa hoạt động.");
  add(payments[0]?.TrangThai !== "SUCCESS", "PAYMENT_NOT_SUCCESS", "Thanh toán gói tập chưa hoàn tất.");
  add(membership.TinhTrangNgay === "MEMBERSHIP_NOT_STARTED", "MEMBERSHIP_NOT_STARTED", "Gói tập chưa đến ngày kích hoạt.");
  add(membership.TinhTrangNgay === "MEMBERSHIP_EXPIRED", "MEMBERSHIP_EXPIRED", "Gói tập đã hết hạn.");
  add(membership.TinhTrangNgay === "MEMBERSHIP_DATE_INVALID", "MEMBERSHIP_DATE_INVALID", "Thời hạn gói tập không hợp lệ.");
  add(sessions.length > 0, "ALREADY_CHECKED_IN", "Hội viên đang có phiên check-in chưa kết thúc.");
  return {
    ...membership,
    TrangThaiThanhToan: payments[0]?.TrangThai || "UNPAID",
    TrangThaiCheckIn: sessions.length ? "CHECKED_IN" : "NOT_CHECKED_IN",
    CheckInID: sessions[0]?.CheckInID || null,
    eligible: reasons.length === 0,
    reasons,
  };
}

Checkin.getTokenById = (id, callback) => {
  db.query('SELECT "MaCode" FROM maqr WHERE "MaQRID" = $1 LIMIT 1', [id], (error, rows) => callback(error, rows?.[0]));
};

Checkin.preview = (input, callback) => {
  (async () => {
    const query = db.promise();
    const [codes] = await query.query(
      'SELECT "MaQRID", "TrangThai", "NgayHetHan", ("NgayHetHan" <= NOW()) AS "IsExpired" FROM maqr WHERE "MaCode" = $1 LIMIT 1',
      [input.token],
    );
    validateQr(codes);
    return readEligibility(query, input);
  })().then((result) => callback(null, result), callback);
};

Checkin.scan = (input, callback) => {
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();

    try {
      await query.beginTransaction();

      const [codes] = await query.query(
        'SELECT "MaQRID", "TrangThai", "NgayHetHan", ("NgayHetHan" <= NOW()) AS "IsExpired" FROM maqr WHERE "MaCode" = $1 LIMIT 1 FOR UPDATE',
        [input.token],
      );
      const qr = validateQr(codes);

      const membership = await readEligibility(query, input, true);
      if (membership.reasons.length) {
        const reason = membership.reasons[0];
        throw appError(reason.code === "ALREADY_CHECKED_IN" ? 409 : 403, reason.code, reason.message);
      }
      // A confirmation can wait for another transaction; recheck expiry after locks.
      const qrExpired = qr.IsExpired !== undefined && qr.IsExpired !== null
        ? Boolean(typeof qr.IsExpired === "boolean" ? qr.IsExpired : Number(qr.IsExpired))
        : new Date(qr.NgayHetHan).getTime() <= Date.now();
      if (input.exp * 1000 <= Date.now() || qrExpired) {
        throw appError(410, "QR_EXPIRED", "Mã QR đã hết hạn");
      }

      const [checkInResult] = await query.query(
        `INSERT INTO checkin
          ("HoiVienID", "MaQRID", "ThoiGianCheckIn", "ThoiGianCheckOut", "TrangThai")
         VALUES ($1, $2, NOW(), NULL, 'CHECKED_IN')
         RETURNING "CheckInID"`,
        [input.HoiVienID, qr.MaQRID],
      );
      await query.query(
        `UPDATE maqr SET "TrangThai" = 'INACTIVE' WHERE "MaQRID" = $1`,
        [qr.MaQRID],
      );
      const createdId = checkInResult.insertId || checkInResult[0]?.CheckInID;
      const [created] = await query.query(
        `SELECT "CheckInID", "HoiVienID", "ThoiGianCheckIn", "TrangThai"
         FROM checkin WHERE "CheckInID" = $1`,
        [createdId],
      );

      await query.commit();
      callback(null, {
        ...created[0],
        DangKyID: membership.DangKyID,
        TenGoi: membership.TenGoi,
      });
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      if (error?.code === "23505" || error?.code === "ER_DUP_ENTRY") {
        return callback(appError(409, "QR_ALREADY_USED", "Mã QR đã được sử dụng"));
      }
      callback(error);
    } finally {
      connection.release();
    }
  });
};

Checkin.searchMembers = (term, callback) => {
  const clean = String(term || "").trim();
  const like = `%${clean}%`;
  const memberId = parseMemberCodeId(clean);
  db.query(
    `SELECT hv."HoiVienID", hv."TaiKhoanID", hv."HoTen", hv."SoDienThoai",
       hv."TrangThai" AS "TrangThaiHoiVien", tk."TrangThai" AS "TrangThaiTaiKhoan"
     FROM hoivien hv INNER JOIN taikhoan tk ON tk."TaiKhoanID" = hv."TaiKhoanID"
     WHERE hv."HoTen" ILIKE $1 OR hv."SoDienThoai" ILIKE $2 OR ($3::int IS NOT NULL AND hv."HoiVienID" = $4::int)
     ORDER BY hv."HoTen" LIMIT 20`,
    [like, like, memberId, memberId],
    callback,
  );
};

Checkin.issueToken = (token, expires, callback) => {
  db.query(
    `INSERT INTO maqr ("MaCode", "NgayTao", "NgayHetHan", "TrangThai") VALUES ($1, NOW(), TO_TIMESTAMP($2), 'ACTIVE') RETURNING "MaQRID"`,
    [token, expires],
    (error, result) => callback(error, { MaQRID: result?.insertId || result?.[0]?.MaQRID }),
  );
};

Checkin.closeStalePreviousDays = (callback) => {
  db.query(
    `UPDATE checkin
     SET "ThoiGianCheckOut" = ((("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::timestamp + TIME '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh'),
         "TrangThai" = 'CHECKED_OUT'
     WHERE "TrangThai" = 'CHECKED_IN'
       AND "ThoiGianCheckOut" IS NULL
       AND ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${VN_TODAY}`,
    (err, result) => {
      if (err) return callback(err);
      callback(null, { closed: result?.affectedRows || 0 });
    },
  );
};

Checkin.getTodayOccupancy = (callback) => {
  (async () => {
    const q = db.promise();
    const [[counts]] = await q.query(
      `SELECT
         COUNT(*)::int AS total,
         COALESCE(SUM(CASE WHEN "TrangThai" = 'CHECKED_IN' AND "ThoiGianCheckOut" IS NULL THEN 1 ELSE 0 END), 0)::int AS "activeToday",
         COALESCE(SUM(CASE WHEN "TrangThai" = 'CHECKED_OUT' THEN 1 ELSE 0 END), 0)::int AS "rowCheckedOut"
       FROM checkin
       WHERE ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN_TODAY}`,
    );
    const [[exitRow]] = await q.query(
      `SELECT "SoKhachRa" FROM demkhachngay WHERE "Ngay" = ${VN_TODAY} LIMIT 1`,
    );
    const total = Number(counts?.total || 0);
    const activeToday = Number(counts?.activeToday || 0);
    const rowCheckedOut = Number(counts?.rowCheckedOut || 0);
    const exitsToday = Math.min(activeToday, Number(exitRow?.SoKhachRa || 0));
    return {
      total,
      present: Math.max(0, activeToday - exitsToday),
      checkedOut: rowCheckedOut + exitsToday,
      exitsToday,
    };
  })().then((result) => callback(null, result), callback);
};

Checkin.checkoutOneToday = (callback) => {
  db.getConnection(async (connErr, connection) => {
    if (connErr) return callback(connErr);
    const q = connection.promise();
    try {
      await q.beginTransaction();
      const [[counts]] = await q.query(
        `WITH locked AS (
           SELECT "TrangThai", "ThoiGianCheckOut"
           FROM checkin
           WHERE ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN_TODAY}
           FOR UPDATE
         )
         SELECT
           COUNT(*)::int AS total,
           COALESCE(SUM(CASE WHEN "TrangThai" = 'CHECKED_IN' AND "ThoiGianCheckOut" IS NULL THEN 1 ELSE 0 END), 0)::int AS "activeToday",
           COALESCE(SUM(CASE WHEN "TrangThai" = 'CHECKED_OUT' THEN 1 ELSE 0 END), 0)::int AS "rowCheckedOut"
         FROM locked`,
      );
      const [exitRows] = await q.query(
        `SELECT "SoKhachRa" FROM demkhachngay WHERE "Ngay" = ${VN_TODAY} LIMIT 1 FOR UPDATE`,
      );
      const total = Number(counts?.total || 0);
      const activeToday = Number(counts?.activeToday || 0);
      const rowCheckedOut = Number(counts?.rowCheckedOut || 0);
      const currentExits = Number(exitRows[0]?.SoKhachRa || 0);
      if (activeToday - currentExits <= 0) {
        await q.rollback();
        return callback(appError(409, "NO_ACTIVE_GUEST", "Hiện không còn khách nào đang ở trong phòng."));
      }
      await q.query(
        `INSERT INTO demkhachngay ("Ngay", "SoKhachRa")
         VALUES (${VN_TODAY}, 1)
         ON CONFLICT ("Ngay") DO UPDATE SET "SoKhachRa" = demkhachngay."SoKhachRa" + 1`,
      );
      const exitsToday = Math.min(activeToday, currentExits + 1);
      await q.commit();
      callback(null, {
        metrics: {
          total,
          present: Math.max(0, activeToday - exitsToday),
          checkedOut: rowCheckedOut + exitsToday,
          exitsToday,
        },
      });
    } catch (err) {
      await q.rollback().catch(() => {});
      callback(err);
    } finally {
      connection.release();
    }
  });
};

Checkin.checkout = (CheckInID, callback) => {
  db.query(
    `UPDATE checkin
     SET "ThoiGianCheckOut" = NOW(),
         "TrangThai" = 'CHECKED_OUT'
     WHERE "CheckInID" = $1 AND "TrangThai" = 'CHECKED_IN' AND "ThoiGianCheckOut" IS NULL`,
    [CheckInID],
    (err, result) => {
      if (err) return callback(err);
      db.query(
        'SELECT "CheckInID", "HoiVienID", "ThoiGianCheckIn", "ThoiGianCheckOut", "TrangThai" FROM checkin WHERE "CheckInID" = $1',
        [CheckInID],
        (readError, rows) => {
          if (readError) return callback(readError);
          if (!rows?.length) return callback(appError(404, "CHECKIN_NOT_FOUND", "Không tìm thấy phiên check-in"));
          if (!result.affectedRows) {
            if (rows[0].TrangThai === "CHECKED_OUT" || rows[0].ThoiGianCheckOut) {
              return callback(appError(409, "ALREADY_CHECKED_OUT", "Hội viên đã check-out"));
            }
            return callback(appError(409, "CHECKIN_NOT_ACTIVE", "Phiên không ở trạng thái CHECKED_IN"));
          }
          callback(null, rows[0]);
        },
      );
    },
  );
};

Checkin.getHistoryByAccount = (TaiKhoanID, callback) => {
  db.query(
    `SELECT
       ci."CheckInID",
       ci."HoiVienID",
       ci."ThoiGianCheckIn",
       ci."ThoiGianCheckOut",
       ci."TrangThai"
     FROM hoivien hv
     INNER JOIN checkin ci ON ci."HoiVienID" = hv."HoiVienID"
     WHERE hv."TaiKhoanID" = $1
     ORDER BY ci."ThoiGianCheckIn" DESC, ci."CheckInID" DESC`,
    [TaiKhoanID],
    (err, result) => callback(err, result),
  );
};

module.exports = Checkin;
