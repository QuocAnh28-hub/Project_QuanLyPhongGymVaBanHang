const { test } = require('node:test');
const assert = require('node:assert/strict');

let role = 'STAFF';
const observedSql = [];
let forceMissingConfigOnUpdate = false;
let settingsRow = {
  ConfigID: 1,
  FaceMode: 'OFF',
  QrEnabled: 1,
  SimilarityThreshold: 70,
  DistanceThreshold: 0.55,
  AutoCapture: 1,
  RequiredStableHits: 2,
  CooldownSeconds: 5,
  UpdatedAt: '2026-11-26 10:00:00',
};
let enrolled = [];
let memberAvatar = '/uploads/members/a.png';
let activeSession = null;
let logs = [];
let checkins = [];
let nextCheckInId = 101;

function makeDescriptor(seed = 0.25) {
  return Array.from({ length: 128 }, (_, i) => Number((seed + (i % 5) * 0.01).toFixed(4)));
}

function handleQuery(sql, params = []) {
  observedSql.push(sql);
  if (sql.includes('FROM taikhoan')) {
    return [[{ TaiKhoanID: 9, Email: 'staff@gym.test', VaiTro: role, TrangThai: 'ACTIVE' }]];
  }
  if (sql.includes('information_schema.columns')) {
    return [[{ IS_NULLABLE: 'YES' }]];
  }
  if (sql.startsWith('CREATE TABLE') || sql.startsWith('INSERT IGNORE') || sql.startsWith('ALTER TABLE')) {
    return [{ affectedRows: 1 }];
  }
  if (sql.includes('FROM cauhinhcheckin WHERE "ConfigID" = 1')) {
    return [[{ ...settingsRow }]];
  }
  if (sql.startsWith('UPDATE cauhinhcheckin')) {
    if (forceMissingConfigOnUpdate) {
      return [{ affectedRows: 0 }];
    }
    settingsRow = {
      ...settingsRow,
      FaceMode: params[0],
      QrEnabled: 1,
      SimilarityThreshold: Number(params[1]),
      DistanceThreshold: Number(params[2]),
      AutoCapture: Number(params[3]),
      RequiredStableHits: Number(params[4]),
      CooldownSeconds: Number(params[5]),
    };
    return [[{ ...settingsRow }]];
  }
  if (sql.startsWith('INSERT INTO cauhinhcheckin')) {
    settingsRow = {
      ...settingsRow,
      ConfigID: 1,
      FaceMode: params[0],
      QrEnabled: 1,
      SimilarityThreshold: Number(params[1]),
      DistanceThreshold: Number(params[2]),
      AutoCapture: Number(params[3]),
      RequiredStableHits: Number(params[4]),
      CooldownSeconds: Number(params[5]),
    };
    return [[{ ...settingsRow }]];
  }
  if (sql.includes('AS "totalActiveMembers"')) {
    return [[{ totalActiveMembers: 2, membersWithAvatar: 2, enrolledCount: enrolled.length }]];
  }
  if (sql.includes('FROM nhatkynhandien l')) {
    return [logs.slice().reverse()];
  }
  if (sql.includes('SELECT "HoiVienID", "HoTen", "AnhDaiDien" FROM hoivien WHERE "HoiVienID" = $1')) {
    return [Number(params[0]) === 8 ? [{ HoiVienID: 8, HoTen: 'Nguyen Van A', AnhDaiDien: memberAvatar }] : []];
  }
  if (sql.includes('SELECT hv."HoiVienID", hv."HoTen", hv."SoDienThoai", hv."AnhDaiDien", hv."TrangThai"')) {
    return [[{
      HoiVienID: 8,
      HoTen: 'Nguyen Van A',
      SoDienThoai: '0912345678',
      AnhDaiDien: memberAvatar,
      TrangThai: 'ACTIVE',
      AnhNguon: enrolled[0]?.AnhNguon === memberAvatar ? enrolled[0].AnhNguon : null,
      FaceUpdatedAt: enrolled[0]?.AnhNguon === memberAvatar ? '2026-11-26 10:00:00' : null,
      HasFace: enrolled[0]?.AnhNguon && enrolled[0].AnhNguon === memberAvatar ? 1 : 0,
    }]];
  }
  if (sql.startsWith('INSERT INTO hoivienkhuonmat')) {
    enrolled = enrolled.filter((item) => item.HoiVienID !== params[0]);
    enrolled.push({ HoiVienID: params[0], EmbeddingJson: params[1], AnhNguon: params[2], HoTen: 'Nguyen Van A' });
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith('DELETE km FROM hoivienkhuonmat')) {
    enrolled = enrolled.filter((item) => item.HoiVienID !== 8 || (memberAvatar && item.AnhNguon === memberAvatar));
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith('DELETE FROM hoivienkhuonmat')) {
    const before = enrolled.length;
    enrolled = enrolled.filter((item) => item.HoiVienID !== params[0]);
    return [{ affectedRows: before - enrolled.length }];
  }
  if (sql.includes('FROM hoivienkhuonmat km')) {
    return [enrolled.filter((item) => item.HoiVienID !== 8 || (memberAvatar && item.AnhNguon === memberAvatar))];
  }
  if (sql.includes('FROM hoivien hv') && sql.includes('INNER JOIN taikhoan tk')) {
    return [[{
      HoiVienID: 8,
      TaiKhoanID: 21,
      HoTen: 'Nguyen Van A',
      SoDienThoai: '0912345678',
      AnhDaiDien: memberAvatar,
      TrangThaiHoiVien: 'ACTIVE',
      TrangThaiTaiKhoan: 'ACTIVE',
    }]];
  }
  if (sql.includes('FROM dangkygoitap dk')) {
    return [[{
      DangKyID: 42,
      TrangThaiDangKy: 'ACTIVE',
      NgayBatDau: '2026-11-01',
      NgayKetThuc: '2026-12-31',
      SoNgayConLai: 35,
      TinhTrangNgay: 'OK',
      TenGoi: 'GOLD PASS',
      TrangThaiThanhToan: 'SUCCESS',
    }]];
  }
  if (sql.trimStart().startsWith('SELECT "CheckInID" FROM checkin')) {
    return [activeSession ? [activeSession] : []];
  }
  if (sql.includes('SELECT "HoiVienID" FROM hoivien WHERE "HoiVienID" = $1 FOR UPDATE')) {
    return [[{ HoiVienID: 8 }]];
  }
  if (sql.startsWith('INSERT INTO checkin')) {
    const row = {
      CheckInID: nextCheckInId++,
      HoiVienID: params[0],
      ThoiGianCheckIn: '2026-11-26 14:55:00',
      TrangThai: 'CHECKED_IN',
      PhuongThuc: 'FACE',
    };
    checkins.push(row);
    activeSession = { CheckInID: row.CheckInID };
    return [{ insertId: row.CheckInID }];
  }
  if (sql.includes('FROM checkin WHERE "CheckInID" = $1')) {
    return [[checkins[checkins.length - 1]]];
  }
  if (sql.startsWith('INSERT INTO nhatkynhandien')) {
    logs.push({
      LogID: logs.length + 1,
      HoiVienID: params[0],
      HoTen: params[0] ? 'Nguyen Van A' : null,
      KetQua: params[1],
      DoTuongDong: params[2],
      KhoangCach: params[3],
      LyDo: params[4],
      CheDo: params[5],
      ThoiGian: '2026-11-26 14:55:00',
    });
    return [{ insertId: logs.length }];
  }
  return [[]];
}

const dbPath = require.resolve('../common/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query(sql, params, callback) {
      if (typeof params === 'function') {
        callback = params;
        params = [];
      }
      try {
        const [rows] = handleQuery(sql, params);
        callback(null, rows);
      } catch (err) {
        callback(err);
      }
    },
    promise() {
      return {
        query: async (sql, params) => handleQuery(sql, params),
        getConnection: async () => ({
          beginTransaction: async () => {},
          commit: async () => {},
          rollback: async () => {},
          release: () => {},
          query: async (sql, params) => handleQuery(sql, params),
        }),
      };
    },
  },
};

process.env.AUTH_TOKEN_SECRET = 'face-checkin-local-test-secret';
const { signToken } = require('../middleware/auth');
const FaceCheckin = require('../models/face-checkin.model');
const app = require('../app');

test('FaceCheckin distance and similarity scale work cleanly', () => {
  const v1 = makeDescriptor(0.2);
  const v2 = makeDescriptor(0.2);
  assert.equal(FaceCheckin.euclideanDistance(v1, v2), 0);
  assert.equal(FaceCheckin.computeSimilarity(0, 0.55), 100);
  assert.equal(FaceCheckin.computeSimilarity(0.55, 0.55), 70);
  assert.equal(FaceCheckin.computeSimilarity(0.88, 0.55), 0);
  assert.throws(() => FaceCheckin.validateDescriptor([1, 2, 3]));
});

test('Face Check-In settings, enrollment, verification, auto check-in and RBAC', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/checkin/admin/face`;
  const headers = {
    Authorization: `Bearer ${signToken({ TaiKhoanID: 9 })}`,
    'Content-Type': 'application/json',
  };

  try {
    role = 'CUSTOMER';
    assert.equal((await fetch(`${base}/settings`, { headers })).status, 403);

    role = 'STAFF';
    const initial = await (await fetch(`${base}/settings`, { headers })).json();
    assert.equal(initial.settings.FaceMode, 'OFF');
    assert.equal(initial.settings.QrEnabled, true);

    const enrollRes = await fetch(`${base}/enroll`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ HoiVienID: 8, descriptor: makeDescriptor(0.25), AnhNguon: 'CAMERA' }),
    });
    assert.equal(enrollRes.status, 200);
    const enrollBody = await enrollRes.json();
    assert.equal(enrollBody.data.AnhNguon, '/uploads/members/a.png');

    // OFF mode rejects recognize
    const offRecognize = await fetch(`${base}/recognize`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ descriptor: makeDescriptor(0.25) }),
    });
    assert.equal(offRecognize.status, 409);

    // Switch to FACE_VERIFY
    const putVerify = await fetch(`${base}/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ FaceMode: 'FACE_VERIFY', SimilarityThreshold: 70, DistanceThreshold: 0.55 }),
    });
    assert.equal(putVerify.status, 200);

    // Non-matching face rejected
    const mismatch = await (await fetch(`${base}/recognize`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ descriptor: makeDescriptor(-0.8) }),
    })).json();
    assert.equal(mismatch.matched, false);
    assert.equal(mismatch.checkedIn, false);

    // Matching face awaits staff confirmation in FACE_VERIFY
    const verifyMatch = await (await fetch(`${base}/recognize`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ descriptor: makeDescriptor(0.25) }),
    })).json();
    assert.equal(verifyMatch.matched, true);
    assert.equal(verifyMatch.eligible, true);
    assert.equal(verifyMatch.requiresConfirmation, true);
    assert.equal(verifyMatch.checkedIn, false);

    // Confirm check-in
    const confirmRes = await fetch(`${base}/confirm`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ HoiVienID: 8, similarity: verifyMatch.similarity, distance: verifyMatch.distance }),
    });
    assert.equal(confirmRes.status, 201);
    const confirmBody = await confirmRes.json();
    assert.equal(confirmBody.data.PhuongThuc, 'FACE');

    // Duplicate check-in is blocked while still CHECKED_IN
    const dupRes = await (await fetch(`${base}/recognize`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ descriptor: makeDescriptor(0.25) }),
    })).json();
    assert.equal(dupRes.matched, true);
    assert.equal(dupRes.eligible, false);
    assert.equal(dupRes.checkedIn, false);

    // Clear active session, switch to FACE_AUTO; QrEnabled stays true even if false is sent
    activeSession = null;
    const autoSettings = await (await fetch(`${base}/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ FaceMode: 'FACE_AUTO', QrEnabled: false }),
    })).json();
    assert.equal(autoSettings.settings.FaceMode, 'FACE_AUTO');
    assert.equal(autoSettings.settings.QrEnabled, true);
    const autoRes = await (await fetch(`${base}/recognize`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ descriptor: makeDescriptor(0.25) }),
    })).json();
    assert.equal(autoRes.matched, true);
    assert.equal(autoRes.checkedIn, true);
    assert.equal(autoRes.checkin.PhuongThuc, 'FACE');

    // Changing member's Avatar invalidates the stale face descriptor immediately
    memberAvatar = '/uploads/members/cartoon-brain.png';
    const staleRes = await (await fetch(`${base}/recognize`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ descriptor: makeDescriptor(0.25) }),
    })).json();
    assert.equal(staleRes.matched, false);
    assert.equal(staleRes.checkedIn, false);

    const membersAfterAvatarChange = await (await fetch(`${base}/members`, { headers })).json();
    assert.equal(membersAfterAvatarChange[0].HasFace, false);

    // Non-face avatar sends null descriptor -> stays cleared; missing avatar rejects 400
    const clearNullRes = await fetch(`${base}/enroll`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ HoiVienID: 8, descriptor: null }),
    });
    assert.equal(clearNullRes.status, 200);

    memberAvatar = null;
    const noAvatarRes = await fetch(`${base}/enroll`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ HoiVienID: 8, descriptor: makeDescriptor(0.25) }),
    });
    assert.equal(noAvatarRes.status, 400);

    // Re-enroll with fresh avatar then remove
    memberAvatar = '/uploads/members/b.png';
    assert.equal(
      (await fetch(`${base}/enroll`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ HoiVienID: 8, descriptor: makeDescriptor(0.25) }),
      })).status,
      200
    );

    // Remove enrolled face
    const delRes = await (await fetch(`${base}/enroll/8`, { method: 'DELETE', headers })).json();
    assert.equal(delRes.deleted, true);

    // Hyperdrive safety: settings reads include NOW(), updates return RETURNING *, and upsert recovers missing row 1.
    const settingsReadSql = observedSql.find((s) => s.includes('FROM cauhinhcheckin WHERE "ConfigID" = 1'));
    assert.ok(settingsReadSql && /\bNOW\(\)/.test(settingsReadSql));
    const settingsUpdateSql = observedSql.find((s) => s.startsWith('UPDATE cauhinhcheckin'));
    assert.ok(settingsUpdateSql && /\bRETURNING \*/.test(settingsUpdateSql));

    forceMissingConfigOnUpdate = true;
    const upsertRes = await (await fetch(`${base}/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ FaceMode: 'FACE_VERIFY', SimilarityThreshold: 65 }),
    })).json();
    forceMissingConfigOnUpdate = false;
    assert.equal(upsertRes.settings.FaceMode, 'FACE_VERIFY');
    assert.equal(upsertRes.settings.SimilarityThreshold, 65);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
