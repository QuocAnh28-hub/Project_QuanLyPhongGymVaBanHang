const db = require('../common/db');

const DEFAULT_SETTINGS = {
  ConfigID: 1,
  FaceMode: 'OFF',
  QrEnabled: true,
  SimilarityThreshold: 70,
  DistanceThreshold: 0.55,
  AutoCapture: true,
  RequiredStableHits: 2,
  CooldownSeconds: 5,
};

let schemaPromise = null;

function appError(status, code, message, extra = {}) {
  return Object.assign(new Error(message), { status, code, ...extra });
}

function euclideanDistance(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length) {
    return 1.0;
  }
  let sum = 0;
  for (let i = 0; i < left.length; i += 1) {
    const diff = Number(left[i]) - Number(right[i]);
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function computeSimilarity(distance, distanceThreshold = 0.55) {
  const th = Math.max(0.2, Math.min(0.85, Number(distanceThreshold) || 0.55));
  const maxPractical = Math.max(th + 0.25, 0.88);
  let similarity;
  if (distance <= th) {
    similarity = 100.0 - (distance / th) * 30.0;
  } else if (distance >= maxPractical) {
    similarity = 0.0;
  } else {
    similarity = 70.0 - ((distance - th) / (maxPractical - th)) * 70.0;
  }
  return Math.max(0.0, Math.min(100.0, Number(similarity.toFixed(2))));
}

function normalizeSettingsRow(row = {}) {
  return {
    ConfigID: Number(row.ConfigID || 1),
    FaceMode: ['OFF', 'FACE_VERIFY', 'FACE_AUTO'].includes(row.FaceMode) ? row.FaceMode : 'OFF',
    QrEnabled: true,
    SimilarityThreshold: Number(row.SimilarityThreshold ?? DEFAULT_SETTINGS.SimilarityThreshold),
    DistanceThreshold: Number(row.DistanceThreshold ?? DEFAULT_SETTINGS.DistanceThreshold),
    AutoCapture: Boolean(row.AutoCapture ?? DEFAULT_SETTINGS.AutoCapture),
    RequiredStableHits: Number(row.RequiredStableHits ?? DEFAULT_SETTINGS.RequiredStableHits),
    CooldownSeconds: Number(row.CooldownSeconds ?? DEFAULT_SETTINGS.CooldownSeconds),
    UpdatedAt: row.UpdatedAt || null,
  };
}

async function ensureFaceSchema() {
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    const q = db.promise();
    await q.query(`
      CREATE TABLE IF NOT EXISTS cauhinhcheckin (
        ConfigID TINYINT PRIMARY KEY,
        FaceMode ENUM('OFF', 'FACE_VERIFY', 'FACE_AUTO') NOT NULL DEFAULT 'OFF',
        QrEnabled TINYINT(1) NOT NULL DEFAULT 1,
        SimilarityThreshold DECIMAL(5,2) NOT NULL DEFAULT 70.00,
        DistanceThreshold DECIMAL(6,4) NOT NULL DEFAULT 0.5500,
        AutoCapture TINYINT(1) NOT NULL DEFAULT 1,
        RequiredStableHits INT NOT NULL DEFAULT 2,
        CooldownSeconds INT NOT NULL DEFAULT 5,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    const [qrSettingCols] = await q.query(`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'cauhinhcheckin' AND column_name = 'QrEnabled'
      LIMIT 1
    `);
    if (!qrSettingCols.length) {
      await q.query('ALTER TABLE cauhinhcheckin ADD COLUMN QrEnabled TINYINT(1) NOT NULL DEFAULT 1 AFTER FaceMode');
    }
    await q.query(`
      INSERT IGNORE INTO cauhinhcheckin
        (ConfigID, FaceMode, QrEnabled, SimilarityThreshold, DistanceThreshold, AutoCapture, RequiredStableHits, CooldownSeconds)
      VALUES (1, 'OFF', 1, 70.00, 0.5500, 1, 2, 5)
    `);
    await q.query(`
      CREATE TABLE IF NOT EXISTS hoivienkhuonmat (
        HoiVienID INT PRIMARY KEY,
        EmbeddingJson LONGTEXT NOT NULL,
        AnhNguon VARCHAR(255) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT FK_HoiVienKhuonMat_HoiVien
          FOREIGN KEY (HoiVienID) REFERENCES hoivien(HoiVienID)
          ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await q.query(`
      CREATE TABLE IF NOT EXISTS nhatkynhandien (
        LogID INT AUTO_INCREMENT PRIMARY KEY,
        HoiVienID INT NULL,
        KetQua ENUM('SUCCESS', 'REJECTED') NOT NULL,
        DoTuongDong DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        KhoangCach DECIMAL(6,4) NOT NULL DEFAULT 1.0000,
        LyDo VARCHAR(255) NOT NULL,
        CheDo VARCHAR(30) NOT NULL DEFAULT 'FACE_VERIFY',
        ThoiGian DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX IX_NhatKyNhanDien_ThoiGian (ThoiGian),
        CONSTRAINT FK_NhatKyNhanDien_HoiVien
          FOREIGN KEY (HoiVienID) REFERENCES hoivien(HoiVienID)
          ON DELETE SET NULL ON UPDATE CASCADE
      )
    `);
    await q.query(`
      DELETE km FROM hoivienkhuonmat km
      INNER JOIN hoivien hv ON hv.HoiVienID = km.HoiVienID
      WHERE hv.AnhDaiDien IS NULL OR hv.AnhDaiDien = '' OR km.AnhNguon IS NULL OR km.AnhNguon <> hv.AnhDaiDien
    `);

    const [qrCols] = await q.query(`
      SELECT IS_NULLABLE FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'checkin' AND column_name = 'MaQRID'
      LIMIT 1
    `);
    if (qrCols[0]?.IS_NULLABLE === 'NO') {
      await q.query('ALTER TABLE checkin MODIFY COLUMN MaQRID INT NULL');
    }

    const [methodCols] = await q.query(`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'checkin' AND column_name = 'PhuongThuc'
      LIMIT 1
    `);
    if (!methodCols.length) {
      await q.query("ALTER TABLE checkin ADD COLUMN PhuongThuc VARCHAR(20) NOT NULL DEFAULT 'QR'");
    }
  })().catch((error) => {
    schemaPromise = null;
    throw error;
  });
  return schemaPromise;
}

function validateDescriptor(input) {
  if (!Array.isArray(input) || input.length !== 128) {
    throw appError(400, 'INVALID_DESCRIPTOR', 'Dữ liệu đặc trưng khuôn mặt phải gồm đúng 128 giá trị.');
  }
  const vector = input.map((value) => Number(value));
  if (vector.some((value) => !Number.isFinite(value) || Math.abs(value) > 100)) {
    throw appError(400, 'INVALID_DESCRIPTOR', 'Dữ liệu đặc trưng khuôn mặt không hợp lệ.');
  }
  return vector;
}

async function readSettings(query = db.promise()) {
  const [rows] = await query.query('SELECT * FROM cauhinhcheckin WHERE ConfigID = 1 LIMIT 1');
  return normalizeSettingsRow(rows[0] || DEFAULT_SETTINGS);
}

async function readMemberEligibility(query, hoiVienId, lock = false) {
  const suffix = lock ? ' FOR UPDATE' : '';
  if (lock) {
    await query.query('SELECT HoiVienID FROM hoivien WHERE HoiVienID = ? FOR UPDATE', [hoiVienId]);
  }
  const [members] = await query.query(
    `SELECT hv.HoiVienID, hv.TaiKhoanID, hv.HoTen, hv.SoDienThoai, hv.AnhDaiDien,
      hv.TrangThai AS TrangThaiHoiVien, tk.TrangThai AS TrangThaiTaiKhoan
     FROM hoivien hv
     INNER JOIN taikhoan tk ON tk.TaiKhoanID = hv.TaiKhoanID
     WHERE hv.HoiVienID = ? LIMIT 1${suffix}`,
    [hoiVienId]
  );
  if (!members.length) {
    throw appError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy hội viên.');
  }
  const member = members[0];
  const [registrations] = await query.query(
    `SELECT dk.DangKyID, dk.TrangThai AS TrangThaiDangKy,
      DATE_FORMAT(dk.NgayBatDau, '%Y-%m-%d') AS NgayBatDau,
      DATE_FORMAT(dk.NgayKetThuc, '%Y-%m-%d') AS NgayKetThuc,
      GREATEST(0, DATEDIFF(dk.NgayKetThuc, CURDATE())) AS SoNgayConLai,
      CASE WHEN dk.NgayBatDau IS NULL OR dk.NgayKetThuc IS NULL THEN 'MEMBERSHIP_DATE_INVALID'
        WHEN dk.NgayBatDau > CURDATE() THEN 'MEMBERSHIP_NOT_STARTED'
        WHEN dk.NgayKetThuc < CURDATE() THEN 'MEMBERSHIP_EXPIRED'
        ELSE 'OK' END AS TinhTrangNgay,
      g.TenGoi,
      (SELECT tt.TrangThai FROM thanhtoan tt
       WHERE tt.DangKyID = dk.DangKyID
       ORDER BY (tt.TrangThai = 'SUCCESS') DESC, tt.ThanhToanID DESC LIMIT 1) AS TrangThaiThanhToan
     FROM dangkygoitap dk
     INNER JOIN goitap g ON g.GoiTapID = dk.GoiTapID
     WHERE dk.HoiVienID = ?
     ORDER BY
       CASE WHEN dk.TrangThai = 'ACTIVE' AND dk.NgayBatDau <= CURDATE() AND dk.NgayKetThuc >= CURDATE()
         AND EXISTS (SELECT 1 FROM thanhtoan paid WHERE paid.DangKyID = dk.DangKyID AND paid.TrangThai = 'SUCCESS') THEN 0 ELSE 1 END,
       dk.NgayBatDau DESC, dk.DangKyID DESC
     LIMIT 1${suffix}`,
    [hoiVienId]
  );
  const reg = registrations[0] || null;
  const [sessions] = await query.query(
    `SELECT CheckInID FROM checkin
     WHERE HoiVienID = ? AND TrangThai = 'CHECKED_IN' AND ThoiGianCheckOut IS NULL AND DATE(ThoiGianCheckIn) = CURDATE()
     ORDER BY CheckInID DESC LIMIT 1${suffix}`,
    [hoiVienId]
  );

  const reasons = [];
  const add = (cond, code, message) => { if (cond) reasons.push({ code, message }); };
  add(member.TrangThaiTaiKhoan !== 'ACTIVE', 'ACCOUNT_NOT_ACTIVE', 'Tài khoản chưa hoạt động hoặc đã bị khóa.');
  add(member.TrangThaiHoiVien !== 'ACTIVE', 'MEMBER_NOT_ACTIVE', 'Hội viên chưa hoạt động hoặc đã bị khóa.');
  if (!reg) {
    add(true, 'MEMBERSHIP_NOT_ACTIVE', 'Hội viên chưa có gói tập đăng ký.');
  } else {
    add(reg.TrangThaiDangKy !== 'ACTIVE', 'MEMBERSHIP_NOT_ACTIVE', 'Đăng ký gói tập chưa hoạt động.');
    add(reg.TrangThaiThanhToan !== 'SUCCESS', 'PAYMENT_NOT_SUCCESS', 'Thanh toán gói tập chưa hoàn tất.');
    add(reg.TinhTrangNgay === 'MEMBERSHIP_NOT_STARTED', 'MEMBERSHIP_NOT_STARTED', 'Gói tập chưa đến ngày kích hoạt.');
    add(reg.TinhTrangNgay === 'MEMBERSHIP_EXPIRED', 'MEMBERSHIP_EXPIRED', 'Gói tập đã hết hạn.');
    add(reg.TinhTrangNgay === 'MEMBERSHIP_DATE_INVALID', 'MEMBERSHIP_DATE_INVALID', 'Thời hạn gói tập không hợp lệ.');
  }
  add(sessions.length > 0, 'ALREADY_CHECKED_IN', 'Hội viên đang có phiên check-in chưa kết thúc.');

  return {
    HoiVienID: member.HoiVienID,
    HoTen: member.HoTen,
    SoDienThoai: member.SoDienThoai,
    AnhDaiDien: member.AnhDaiDien,
    TrangThaiTaiKhoan: member.TrangThaiTaiKhoan,
    TrangThaiHoiVien: member.TrangThaiHoiVien,
    DangKyID: reg?.DangKyID || null,
    TenGoi: reg?.TenGoi || 'Chưa có gói tập',
    NgayBatDau: reg?.NgayBatDau || null,
    NgayKetThuc: reg?.NgayKetThuc || null,
    SoNgayConLai: reg?.SoNgayConLai ?? 0,
    TrangThaiDangKy: reg?.TrangThaiDangKy || 'NONE',
    TrangThaiThanhToan: reg?.TrangThaiThanhToan || 'UNPAID',
    TrangThaiCheckIn: sessions.length ? 'CHECKED_IN' : 'NOT_CHECKED_IN',
    CheckInID: sessions[0]?.CheckInID || null,
    eligible: reasons.length === 0,
    reasons,
  };
}

async function writeFaceLog(query, { hoiVienId = null, status, similarity = 0, distance = 1, reason, mode = 'FACE_VERIFY' }) {
  await query.query(
    `INSERT INTO nhatkynhandien (HoiVienID, KetQua, DoTuongDong, KhoangCach, LyDo, CheDo, ThoiGian)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`,
    [hoiVienId, status, Number(similarity || 0), Number(distance ?? 1), String(reason || '').slice(0, 255), String(mode || 'FACE_VERIFY').slice(0, 30)]
  );
}

async function insertFaceCheckIn(hoiVienId, { similarity = 100, distance = 0, mode = 'FACE_AUTO' } = {}) {
  const connection = await db.promise().getConnection();
  try {
    await connection.beginTransaction();
    const eligibility = await readMemberEligibility(connection, hoiVienId, true);
    if (!eligibility.eligible) {
      const first = eligibility.reasons[0];
      await writeFaceLog(connection, {
        hoiVienId,
        status: 'REJECTED',
        similarity,
        distance,
        reason: first.message,
        mode,
      });
      await connection.commit();
      throw appError(first.code === 'ALREADY_CHECKED_IN' ? 409 : 403, first.code, first.message, {
        data: { member: eligibility },
      });
    }

    const [insertResult] = await connection.query(
      `INSERT INTO checkin (HoiVienID, MaQRID, ThoiGianCheckIn, ThoiGianCheckOut, TrangThai, PhuongThuc)
       VALUES (?, NULL, NOW(), NULL, 'CHECKED_IN', 'FACE')`,
      [hoiVienId]
    );
    const [created] = await connection.query(
      `SELECT CheckInID, HoiVienID, DATE_FORMAT(ThoiGianCheckIn, '%Y-%m-%d %H:%i:%s') AS ThoiGianCheckIn, TrangThai, PhuongThuc
       FROM checkin WHERE CheckInID = ?`,
      [insertResult.insertId]
    );
    await writeFaceLog(connection, {
      hoiVienId,
      status: 'SUCCESS',
      similarity,
      distance,
      reason: 'Check-in khuôn mặt thành công',
      mode,
    });
    await connection.commit();
    return {
      checkin: created[0],
      member: eligibility,
    };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

const FaceCheckin = {
  DEFAULT_SETTINGS,
  euclideanDistance,
  computeSimilarity,
  validateDescriptor,
  ensureFaceSchema,

  async getOverview() {
    await ensureFaceSchema();
    const q = db.promise();
    const settings = await readSettings(q);
    const [[counts]] = await q.query(`
      SELECT
        (SELECT COUNT(*) FROM hoivien WHERE TrangThai = 'ACTIVE') AS totalActiveMembers,
        (SELECT COUNT(*) FROM hoivien WHERE TrangThai = 'ACTIVE' AND AnhDaiDien IS NOT NULL AND AnhDaiDien <> '') AS membersWithAvatar,
        (SELECT COUNT(*) FROM hoivienkhuonmat km INNER JOIN hoivien hv ON hv.HoiVienID = km.HoiVienID
         WHERE hv.TrangThai = 'ACTIVE' AND hv.AnhDaiDien IS NOT NULL AND hv.AnhDaiDien <> '' AND km.AnhNguon = hv.AnhDaiDien) AS enrolledCount
    `);
    const [recentLogs] = await q.query(`
      SELECT l.LogID, l.HoiVienID, hv.HoTen, l.KetQua, l.DoTuongDong, l.KhoangCach, l.LyDo, l.CheDo,
        DATE_FORMAT(l.ThoiGian, '%Y-%m-%d %H:%i:%s') AS ThoiGian
      FROM nhatkynhandien l
      LEFT JOIN hoivien hv ON hv.HoiVienID = l.HoiVienID
      ORDER BY l.LogID DESC
      LIMIT 15
    `);
    return {
      settings,
      stats: {
        totalActiveMembers: Number(counts.totalActiveMembers || 0),
        membersWithAvatar: Number(counts.membersWithAvatar || 0),
        enrolledCount: Number(counts.enrolledCount || 0),
      },
      recentLogs: recentLogs.map((row) => ({
        ...row,
        DoTuongDong: Number(row.DoTuongDong),
        KhoangCach: Number(row.KhoangCach),
      })),
    };
  },

  async updateSettings(input = {}) {
    await ensureFaceSchema();
    const current = await readSettings();
    const faceMode = input.FaceMode ?? current.FaceMode;
    if (!['OFF', 'FACE_VERIFY', 'FACE_AUTO'].includes(faceMode)) {
      throw appError(400, 'INVALID_SETTINGS', 'Chế độ nhận diện không hợp lệ.');
    }
    const similarityThreshold = Number(input.SimilarityThreshold ?? current.SimilarityThreshold);
    if (!Number.isFinite(similarityThreshold) || similarityThreshold < 50 || similarityThreshold > 95) {
      throw appError(400, 'INVALID_SETTINGS', 'Ngưỡng tương đồng phải nằm trong khoảng 50% đến 95%.');
    }
    const distanceThreshold = Number(input.DistanceThreshold ?? current.DistanceThreshold);
    if (!Number.isFinite(distanceThreshold) || distanceThreshold < 0.3 || distanceThreshold > 0.8) {
      throw appError(400, 'INVALID_SETTINGS', 'Ngưỡng khoảng cách phải nằm trong khoảng 0.30 đến 0.80.');
    }
    const requiredStableHits = Number(input.RequiredStableHits ?? current.RequiredStableHits);
    if (!Number.isInteger(requiredStableHits) || requiredStableHits < 1 || requiredStableHits > 5) {
      throw appError(400, 'INVALID_SETTINGS', 'Số khung hình ổn định phải là số nguyên từ 1 đến 5.');
    }
    const cooldownSeconds = Number(input.CooldownSeconds ?? current.CooldownSeconds);
    if (!Number.isInteger(cooldownSeconds) || cooldownSeconds < 1 || cooldownSeconds > 30) {
      throw appError(400, 'INVALID_SETTINGS', 'Thời gian chờ giữa các lần quét phải từ 1 đến 30 giây.');
    }
    const autoCapture = input.AutoCapture === undefined ? current.AutoCapture : Boolean(input.AutoCapture);

    await db.promise().query(
      `UPDATE cauhinhcheckin
       SET FaceMode = ?, QrEnabled = 1, SimilarityThreshold = ?, DistanceThreshold = ?, AutoCapture = ?, RequiredStableHits = ?, CooldownSeconds = ?
       WHERE ConfigID = 1`,
      [faceMode, similarityThreshold.toFixed(2), distanceThreshold.toFixed(4), autoCapture ? 1 : 0, requiredStableHits, cooldownSeconds]
    );
    return readSettings();
  },

  async listMembers() {
    await ensureFaceSchema();
    const [rows] = await db.promise().query(`
      SELECT hv.HoiVienID, hv.HoTen, hv.SoDienThoai, hv.AnhDaiDien, hv.TrangThai,
        km.AnhNguon,
        DATE_FORMAT(km.UpdatedAt, '%Y-%m-%d %H:%i:%s') AS FaceUpdatedAt,
        CASE WHEN km.HoiVienID IS NOT NULL
          AND hv.AnhDaiDien IS NOT NULL AND hv.AnhDaiDien <> ''
          AND km.AnhNguon = hv.AnhDaiDien THEN 1 ELSE 0 END AS HasFace
      FROM hoivien hv
      LEFT JOIN hoivienkhuonmat km ON km.HoiVienID = hv.HoiVienID
      ORDER BY HasFace DESC, hv.HoTen ASC
    `);
    return rows.map((row) => ({ ...row, HasFace: Boolean(row.HasFace) }));
  },

  async getAvatarSource(hoiVienId) {
    const id = Number(hoiVienId);
    if (!Number.isInteger(id) || id <= 0) {
      throw appError(400, 'INVALID_MEMBER_ID', 'HoiVienID không hợp lệ.');
    }
    const [rows] = await db.promise().query(
      'SELECT HoiVienID, HoTen, AnhDaiDien FROM hoivien WHERE HoiVienID = ? LIMIT 1',
      [id]
    );
    if (!rows.length) {
      throw appError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy hội viên.');
    }
    return rows[0];
  },

  async enrollFace(hoiVienId, descriptorInput) {
    await ensureFaceSchema();
    const id = Number(hoiVienId);
    if (!Number.isInteger(id) || id <= 0) {
      throw appError(400, 'INVALID_MEMBER_ID', 'HoiVienID không hợp lệ.');
    }
    const q = db.promise();
    const [members] = await q.query('SELECT HoiVienID, HoTen, AnhDaiDien FROM hoivien WHERE HoiVienID = ? LIMIT 1', [id]);
    if (!members.length) {
      throw appError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy hội viên.');
    }
    const avatarPath = typeof members[0].AnhDaiDien === 'string' ? members[0].AnhDaiDien.trim() : '';
    if (!avatarPath) {
      await q.query('DELETE FROM hoivienkhuonmat WHERE HoiVienID = ?', [id]);
      throw appError(400, 'AVATAR_MISSING', 'Hội viên chưa có ảnh đại diện để đối chiếu khuôn mặt.');
    }
    if (descriptorInput === null) {
      await q.query('DELETE FROM hoivienkhuonmat WHERE HoiVienID = ?', [id]);
      return {
        HoiVienID: id,
        HoTen: members[0].HoTen,
        AnhNguon: null,
        HasFace: false,
      };
    }
    const vector = validateDescriptor(descriptorInput);
    await q.query(
      `INSERT INTO hoivienkhuonmat (HoiVienID, EmbeddingJson, AnhNguon)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE EmbeddingJson = VALUES(EmbeddingJson), AnhNguon = VALUES(AnhNguon), UpdatedAt = NOW()`,
      [id, JSON.stringify(vector), avatarPath.slice(0, 255)]
    );
    return {
      HoiVienID: id,
      HoTen: members[0].HoTen,
      AnhNguon: avatarPath,
      HasFace: true,
    };
  },

  async removeFace(hoiVienId) {
    await ensureFaceSchema();
    const id = Number(hoiVienId);
    if (!Number.isInteger(id) || id <= 0) {
      throw appError(400, 'INVALID_MEMBER_ID', 'HoiVienID không hợp lệ.');
    }
    const [result] = await db.promise().query('DELETE FROM hoivienkhuonmat WHERE HoiVienID = ?', [id]);
    return { deleted: result.affectedRows > 0 };
  },

  async recognize(descriptorInput, { confirm } = {}) {
    await ensureFaceSchema();
    const probe = validateDescriptor(descriptorInput);
    const q = db.promise();
    const settings = await readSettings(q);
    if (settings.FaceMode === 'OFF') {
      throw appError(409, 'FACE_MODE_OFF', 'Nhận diện khuôn mặt đang tắt trong cài đặt.');
    }

    const [enrolledRows] = await q.query(`
      SELECT km.HoiVienID, km.EmbeddingJson, hv.HoTen
      FROM hoivienkhuonmat km
      INNER JOIN hoivien hv ON hv.HoiVienID = km.HoiVienID
      WHERE hv.AnhDaiDien IS NOT NULL
        AND hv.AnhDaiDien <> ''
        AND km.AnhNguon = hv.AnhDaiDien
    `);

    if (!enrolledRows.length) {
      const reason = 'Hệ thống chưa có dữ liệu khuôn mặt hội viên. Hãy đồng bộ hoặc chụp ảnh hội viên trước.';
      await writeFaceLog(q, { status: 'REJECTED', similarity: 0, distance: 1, reason, mode: settings.FaceMode });
      return {
        matched: false,
        eligible: false,
        checkedIn: false,
        requiresConfirmation: false,
        similarity: 0,
        distance: 1,
        reason,
        member: null,
        checkin: null,
      };
    }

    let best = null;
    for (const row of enrolledRows) {
      let stored;
      try {
        stored = JSON.parse(row.EmbeddingJson);
      } catch {
        continue;
      }
      const distance = euclideanDistance(probe, stored);
      if (!best || distance < best.distance) {
        best = { HoiVienID: row.HoiVienID, HoTen: row.HoTen, distance };
      }
    }

    if (!best) {
      const reason = 'Không đọc được dữ liệu vector khuôn mặt đã lưu.';
      await writeFaceLog(q, { status: 'REJECTED', similarity: 0, distance: 1, reason, mode: settings.FaceMode });
      return {
        matched: false,
        eligible: false,
        checkedIn: false,
        requiresConfirmation: false,
        similarity: 0,
        distance: 1,
        reason,
        member: null,
        checkin: null,
      };
    }

    const distance = Number(best.distance.toFixed(4));
    const similarity = computeSimilarity(distance, settings.DistanceThreshold);
    const isMatch = distance <= settings.DistanceThreshold && similarity >= settings.SimilarityThreshold;

    if (!isMatch) {
      const reason = `Khuôn mặt không khớp dữ liệu hội viên (độ tương đồng ${similarity.toFixed(1)}% < ${settings.SimilarityThreshold}%).`;
      await writeFaceLog(q, { status: 'REJECTED', similarity, distance, reason, mode: settings.FaceMode });
      return {
        matched: false,
        eligible: false,
        checkedIn: false,
        requiresConfirmation: false,
        similarity,
        distance,
        reason,
        member: null,
        checkin: null,
      };
    }

    const member = await readMemberEligibility(q, best.HoiVienID, false);
    if (!member.eligible) {
      const reason = member.reasons[0]?.message || 'Hội viên chưa đủ điều kiện check-in.';
      await writeFaceLog(q, {
        hoiVienId: member.HoiVienID,
        status: 'REJECTED',
        similarity,
        distance,
        reason,
        mode: settings.FaceMode,
      });
      return {
        matched: true,
        eligible: false,
        checkedIn: false,
        requiresConfirmation: false,
        similarity,
        distance,
        reason,
        member,
        checkin: null,
      };
    }

    const shouldAutoCheckIn = confirm === true || (settings.FaceMode === 'FACE_AUTO' && confirm !== false);
    if (!shouldAutoCheckIn) {
      return {
        matched: true,
        eligible: true,
        checkedIn: false,
        requiresConfirmation: true,
        similarity,
        distance,
        reason: 'Nhận diện khuôn mặt hợp lệ. Chờ xác nhận Check-In.',
        member,
        checkin: null,
      };
    }

    try {
      const created = await insertFaceCheckIn(member.HoiVienID, {
        similarity,
        distance,
        mode: settings.FaceMode,
      });
      return {
        matched: true,
        eligible: true,
        checkedIn: true,
        requiresConfirmation: false,
        similarity,
        distance,
        reason: 'Check-in khuôn mặt thành công',
        member: created.member,
        checkin: created.checkin,
      };
    } catch (error) {
      if (error.status && error.data?.member) {
        return {
          matched: true,
          eligible: false,
          checkedIn: false,
          requiresConfirmation: false,
          similarity,
          distance,
          reason: error.message,
          member: error.data.member,
          checkin: null,
        };
      }
      throw error;
    }
  },

  async confirmCheckIn(hoiVienId, { similarity = 100, distance = 0 } = {}) {
    await ensureFaceSchema();
    const id = Number(hoiVienId);
    if (!Number.isInteger(id) || id <= 0) {
      throw appError(400, 'INVALID_MEMBER_ID', 'HoiVienID không hợp lệ.');
    }
    const settings = await readSettings();
    return insertFaceCheckIn(id, { similarity, distance, mode: settings.FaceMode });
  },
};

module.exports = FaceCheckin;
