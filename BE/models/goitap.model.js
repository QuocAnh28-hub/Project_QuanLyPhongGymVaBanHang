const crypto = require("node:crypto");
const db = require("../common/db");
const { buildInsert, buildUpdate } = require("../common/sql-helpers");

const Goitap = (goitap) => {
  this.GoiTapID = goitap.GoiTapID;
  this.TenGoi = goitap.TenGoi;
  this.MoTa = goitap.MoTa;
  this.ThoiHan = goitap.ThoiHan;
  this.Gia = goitap.Gia;
  this.TrangThai = goitap.TrangThai;
  this.NgayTao = goitap.NgayTao;
};

Goitap.getById = (GoiTapID, callback) => {
  db.query('SELECT * FROM goitap WHERE "GoiTapID" = $1', [GoiTapID], (err, result) => {
    if (err) return callback(err);
    callback(null, result);
  });
};

Goitap.getAll = (callback) => {
  const sqlString = `SELECT g."GoiTapID", g."TenGoi", g."MoTa", g."ThoiHan", g."Gia",
    g."TrangThai", g."NgayTao", th."GoiTapThoiHanID", th."SoThang", th."ThangTang",
    th."GiaGoc", th."GiaBan", th."TrangThai" AS "TrangThaiThoiHan",
    COUNT(DISTINCT CASE WHEN dk."TrangThai" = 'ACTIVE' AND dk."NgayKetThuc" >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN dk."HoiVienID" END)::int AS "SoHoiVienActive",
    (SELECT STRING_AGG(q2."TenQuyenLoi", '||' ORDER BY q2."ThuTu", q2."QuyenLoiID")
       FROM quyenloigoitap q2
       WHERE q2."GoiTapID" = g."GoiTapID" AND q2."TrangThai" = 'ACTIVE') AS "QuyenLoi"
    FROM goitap g
    LEFT JOIN goitapthoihan th ON th."GoiTapID" = g."GoiTapID"
      AND th."GoiTapThoiHanID" = (
        SELECT MIN(t2."GoiTapThoiHanID") FROM goitapthoihan t2 WHERE t2."GoiTapID" = g."GoiTapID"
      )
    LEFT JOIN dangkygoitap dk ON dk."GoiTapID" = g."GoiTapID"
    GROUP BY g."GoiTapID", th."GoiTapThoiHanID"
    ORDER BY g."GoiTapID" DESC`;

  db.query(sqlString, (err, packages) => {
    if (err || !packages.length) return callback(err, packages || []);
    const ids = packages.map((row) => Number(row.GoiTapID));
    db.query(
      `SELECT "GoiTapThoiHanID", "GoiTapID", "SoThang", "ThangTang", "GiaGoc", "GiaBan", "TrangThai"
       FROM goitapthoihan WHERE "GoiTapID" = ANY($1::int[]) ORDER BY "SoThang", "GoiTapThoiHanID"`,
      [ids],
      (durationError, durations) => {
        if (durationError) return callback(durationError);
        db.query(
          `SELECT "QuyenLoiID", "GoiTapID", "TenQuyenLoi", "MoTa", "TrangThai" FROM quyenloigoitap
           WHERE "GoiTapID" = ANY($1::int[]) ORDER BY "ThuTu", "QuyenLoiID"`,
          [ids],
          (privilegeError, privileges) => {
            if (privilegeError) return callback(privilegeError);
            callback(
              null,
              packages.map((row) => ({
                ...row,
                ThoiHan: durations.filter((duration) => Number(duration.GoiTapID) === Number(row.GoiTapID)),
                QuyenLoiChiTiet: privileges.filter((privilege) => Number(privilege.GoiTapID) === Number(row.GoiTapID)),
              }))
            );
          }
        );
      }
    );
  });
};

Goitap.saveAdmin = (id, data, callback) => {
  db.getConnection(async (error, connection) => {
    if (error) return callback(error);
    const q = connection.promise();
    try {
      await q.beginTransaction();
      const preferred =
        [...data.ThoiHan].filter((x) => x.TrangThai === "ACTIVE").sort((a, b) => a.SoThang - b.SoThang)[0] ||
        [...data.ThoiHan].sort((a, b) => a.SoThang - b.SoThang)[0];
      let packageId = id;
      if (id) {
        const [packages] = await q.query('SELECT "GoiTapID" FROM goitap WHERE "GoiTapID" = $1 FOR UPDATE', [id]);
        if (!packages.length) throw Object.assign(new Error("Khong tim thay goi tap"), { status: 404 });
        await q.query(
          'UPDATE goitap SET "TenGoi" = $1, "MoTa" = $2, "ThoiHan" = $3, "Gia" = $4, "TrangThai" = $5 WHERE "GoiTapID" = $6',
          [data.TenGoi, data.MoTa, preferred.SoThang * 30, preferred.GiaBan, data.TrangThai, id]
        );
      } else {
        const [created] = await q.query(
          'INSERT INTO goitap ("TenGoi", "MoTa", "ThoiHan", "Gia", "TrangThai") VALUES ($1, $2, $3, $4, $5) RETURNING "GoiTapID"',
          [data.TenGoi, data.MoTa, preferred.SoThang * 30, preferred.GiaBan, data.TrangThai]
        );
        packageId = created?.[0]?.GoiTapID ?? created.insertId;
      }

      const [current] = await q.query(
        'SELECT "GoiTapThoiHanID", "SoThang" FROM goitapthoihan WHERE "GoiTapID" = $1 FOR UPDATE',
        [packageId]
      );
      const byId = new Map(current.map((row) => [Number(row.GoiTapThoiHanID), row]));
      const byMonths = new Map(current.map((row) => [Number(row.SoThang), row]));
      const kept = [];
      for (const duration of data.ThoiHan) {
        const existing = duration.GoiTapThoiHanID ? byId.get(duration.GoiTapThoiHanID) : byMonths.get(duration.SoThang);
        if (duration.GoiTapThoiHanID && !existing) {
          throw Object.assign(new Error("Thoi han khong thuoc goi tap"), { status: 400 });
        }
        if (existing) {
          await q.query(
            'UPDATE goitapthoihan SET "SoThang" = $1, "ThangTang" = $2, "GiaGoc" = $3, "GiaBan" = $4, "TrangThai" = $5 WHERE "GoiTapThoiHanID" = $6 AND "GoiTapID" = $7',
            [duration.SoThang, duration.ThangTang, duration.GiaGoc, duration.GiaBan, duration.TrangThai, existing.GoiTapThoiHanID, packageId]
          );
          kept.push(Number(existing.GoiTapThoiHanID));
        } else {
          const [created] = await q.query(
            'INSERT INTO goitapthoihan ("GoiTapID", "SoThang", "ThangTang", "GiaGoc", "GiaBan", "TrangThai") VALUES ($1, $2, $3, $4, $5, $6) RETURNING "GoiTapThoiHanID"',
            [packageId, duration.SoThang, duration.ThangTang, duration.GiaGoc, duration.GiaBan, duration.TrangThai]
          );
          kept.push(Number(created?.[0]?.GoiTapThoiHanID ?? created.insertId));
        }
      }
      await q.query(
        'UPDATE goitapthoihan SET "TrangThai" = \'INACTIVE\' WHERE "GoiTapID" = $1 AND NOT ("GoiTapThoiHanID" = ANY($2::int[]))',
        [packageId, kept]
      );
      await q.query('UPDATE quyenloigoitap SET "TrangThai" = \'INACTIVE\' WHERE "GoiTapID" = $1', [packageId]);
      for (const [index, input] of data.QuyenLoi.entries()) {
        const benefit = typeof input === "string" ? { TenQuyenLoi: input, MoTa: "" } : input;
        if (benefit.QuyenLoiID) {
          const [existing] = await q.query(
            'SELECT "QuyenLoiID" FROM quyenloigoitap WHERE "QuyenLoiID" = $1 AND "GoiTapID" = $2',
            [benefit.QuyenLoiID, packageId]
          );
          if (!existing.length) throw Object.assign(new Error("Quyền lợi không thuộc gói tập"), { status: 400 });
          await q.query(
            'UPDATE quyenloigoitap SET "TenQuyenLoi" = $1, "MoTa" = $2, "ThuTu" = $3, "TrangThai" = \'ACTIVE\' WHERE "QuyenLoiID" = $4 AND "GoiTapID" = $5',
            [benefit.TenQuyenLoi, benefit.MoTa || null, index, benefit.QuyenLoiID, packageId]
          );
        } else {
          const code = `ADMIN_${crypto.randomUUID()}`;
          await q.query(
            'INSERT INTO quyenloigoitap ("GoiTapID", "MaQuyenLoi", "TenQuyenLoi", "MoTa", "ThuTu", "TrangThai") VALUES ($1, $2, $3, $4, $5, \'ACTIVE\')',
            [packageId, code, benefit.TenQuyenLoi, benefit.MoTa || null, index]
          );
        }
      }
      await q.commit();
      callback(null, { GoiTapID: packageId });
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

Goitap.setStatus = (id, status, callback) => {
  db.getConnection(async (error, connection) => {
    if (error) return callback(error);
    const q = connection.promise();
    try {
      await q.beginTransaction();
      if (status === "ACTIVE") {
        const [durations] = await q.query(
          'SELECT 1 FROM goitapthoihan WHERE "GoiTapID" = $1 AND "TrangThai" = \'ACTIVE\' LIMIT 1',
          [id]
        );
        if (!durations.length) {
          throw Object.assign(new Error("Goi tap phai co it nhat mot thoi han ACTIVE"), { status: 400 });
        }
      }
      const [result] = await q.query('UPDATE goitap SET "TrangThai" = $1 WHERE "GoiTapID" = $2', [status, id]);
      await q.commit();
      callback(null, result);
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

Goitap.safeDelete = (id, callback) => {
  db.query(
    'SELECT g."GoiTapID", COUNT(d."DangKyID")::int AS "total" FROM goitap g LEFT JOIN dangkygoitap d ON d."GoiTapID" = g."GoiTapID" WHERE g."GoiTapID" = $1 GROUP BY g."GoiTapID"',
    [id],
    (error, rows) => {
      if (error) return callback(error);
      if (!rows.length) return callback(Object.assign(new Error("Không tìm thấy gói tập"), { status: 404 }));
      if (Number(rows[0].total)) {
        return db.query('UPDATE goitap SET "TrangThai" = \'INACTIVE\' WHERE "GoiTapID" = $1', [id], (e) =>
          callback(e, { deleted: false })
        );
      }
      db.query('DELETE FROM goitap WHERE "GoiTapID" = $1', [id], (e, result) =>
        callback(e, { deleted: Boolean(result?.affectedRows ?? result?.rowCount) })
      );
    }
  );
};

Goitap.getAdminDetailById = (GoiTapID, callback) => {
  db.query(
    'SELECT "GoiTapID", "TenGoi", "MoTa", "TrangThai" FROM goitap WHERE "GoiTapID" = $1 LIMIT 1',
    [GoiTapID],
    (packageError, packages) => {
      if (packageError || !packages.length) return callback(packageError, null);
      db.query(
        'SELECT "GoiTapThoiHanID", "SoThang", "ThangTang", "GiaGoc", "GiaBan", "TrangThai" FROM goitapthoihan WHERE "GoiTapID" = $1 ORDER BY "SoThang", "GoiTapThoiHanID"',
        [GoiTapID],
        (durationError, durations) => {
          if (durationError) return callback(durationError);
          db.query(
            'SELECT "QuyenLoiID", "MaQuyenLoi", "TenQuyenLoi", "MoTa", "SoLuong", "ThuTu", "TrangThai" FROM quyenloigoitap WHERE "GoiTapID" = $1 ORDER BY "ThuTu", "QuyenLoiID"',
            [GoiTapID],
            (privilegeError, privileges) => {
              if (privilegeError) return callback(privilegeError);
              callback(null, { ...packages[0], ThoiHan: durations, QuyenLoi: privileges });
            }
          );
        }
      );
    }
  );
};

Goitap.getActive = (callback) => {
  const sqlString = `SELECT "GoiTapID", "TenGoi", "MoTa", "ThoiHan", "Gia", "TrangThai", "NgayTao"
    FROM goitap
    WHERE "TrangThai" = 'ACTIVE'
    ORDER BY "Gia" ASC, "GoiTapID" ASC`;
  db.query(sqlString, callback);
};

Goitap.getActiveDetailById = (GoiTapID, callback) => {
  const packageSql = `SELECT
      "GoiTapID",
      "TenGoi",
      "MoTa",
      "ThoiHan" AS "ThoiHanNgay",
      "Gia",
      "TrangThai",
      "NgayTao"
    FROM goitap
    WHERE "GoiTapID" = $1
      AND "TrangThai" = 'ACTIVE'
    LIMIT 1`;

  db.query(packageSql, [GoiTapID], (packageError, packageRows) => {
    if (packageError) return callback(packageError);
    if (!packageRows || packageRows.length === 0) return callback(null, null);

    const durationSql = `SELECT
        "GoiTapThoiHanID",
        "SoThang",
        "ThangTang",
        "GiaGoc",
        "GiaBan",
        "TrangThai"
      FROM goitapthoihan
      WHERE "GoiTapID" = $1
        AND "TrangThai" = 'ACTIVE'
      ORDER BY "SoThang" ASC, "GoiTapThoiHanID" ASC`;

    db.query(durationSql, [GoiTapID], (durationError, durationRows) => {
      if (durationError) return callback(durationError);

      const privilegeSql = `SELECT
          "QuyenLoiID",
          "MaQuyenLoi",
          "TenQuyenLoi",
          "MoTa",
          "SoLuong",
          "ThuTu",
          "TrangThai"
        FROM quyenloigoitap
        WHERE "GoiTapID" = $1
          AND "TrangThai" = 'ACTIVE'
        ORDER BY "ThuTu" ASC, "QuyenLoiID" ASC`;

      db.query(privilegeSql, [GoiTapID], (privilegeError, privilegeRows) => {
        if (privilegeError) return callback(privilegeError);

        callback(null, {
          ...packageRows[0],
          ThoiHan: durationRows,
          QuyenLoi: privilegeRows,
        });
      });
    });
  });
};

Goitap.insert = (goitap, callback) => {
  const { text, values } = buildInsert("goitap", goitap, { returning: "GoiTapID" });
  db.query(text, values, (err, res) => {
    if (err) return callback(err);
    callback(null, { GoiTapID: res?.[0]?.GoiTapID ?? res?.insertId, ...goitap });
  });
};

Goitap.update = (goitap, GoiTapID, callback) => {
  const { text, values } = buildUpdate("goitap", goitap, "GoiTapID", GoiTapID);
  db.query(text, values, (err) => {
    if (err) return callback(err);
    callback(null, { message: "Cập nhật goitap thành công" });
  });
};

Goitap.delete = (GoiTapID, callback) => {
  db.query('DELETE FROM goitap WHERE "GoiTapID" = $1', [GoiTapID], (err) => {
    if (err) return callback(err);
    callback(null, { message: "Xóa goitap thành công" });
  });
};

module.exports = Goitap;
