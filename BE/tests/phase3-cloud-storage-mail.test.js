const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  resolveStorageProvider,
  resolveCloudPublicBase,
  resolveLegacyUploadUrl,
  signAwsV4Request,
  uploadImageObject,
  deleteImageObject,
} = require('../common/cloud-storage');
const { isHostInAllowlist, validateImagePath } = require('../common/image-url');
const { validateEquipment } = require('../models/maytap.model');
const {
  sendRecoveryCode,
  resolveMailProvider,
  parseSender,
  buildRecoveryMessage,
} = require('../common/mailer');
const {
  collectUploadFiles,
  rewriteDatabaseImageUrls,
  migrateUploadsToCloud,
} = require('../../database/supabase/migrate-uploads-to-cloud');

test('cloud-storage resolves providers, CDN URLs, and AWS SigV4 signatures deterministically', async () => {
  assert.equal(resolveStorageProvider({}), 'local');
  assert.equal(
    resolveStorageProvider({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-key' }),
    'supabase',
  );
  assert.equal(
    resolveStorageProvider({
      R2_ACCOUNT_ID: 'acc',
      R2_ACCESS_KEY_ID: 'ak',
      R2_SECRET_ACCESS_KEY: 'sk',
      R2_BUCKET: 'qa-gym-media',
    }),
    'r2',
  );
  assert.equal(
    resolveStorageProvider({ MEDIA_STORAGE_DRIVER: 'local', R2_ACCOUNT_ID: 'acc' }),
    'local',
  );

  assert.equal(
    resolveCloudPublicBase({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_STORAGE_BUCKET: 'qa-gym-media' }),
    'https://proj.supabase.co/storage/v1/object/public/qa-gym-media',
  );
  assert.equal(
    resolveLegacyUploadUrl('/uploads/members/avatar.png', { R2_PUBLIC_URL: 'https://media.qagym.vn/' }),
    'https://media.qagym.vn/members/avatar.png',
  );

  const signed = signAwsV4Request({
    method: 'PUT',
    url: 'https://acc.r2.cloudflarestorage.com/qa-gym-media/pt/photo.jpg',
    body: Buffer.from('test-bytes'),
    headers: { 'content-type': 'image/jpeg' },
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    now: new Date('2026-12-17T01:02:03.000Z'),
  });
  assert.equal(signed.amzDate, '20261217T010203Z');
  assert.match(signed.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261217\/auto\/s3\/aws4_request/);
  assert.match(signed.headers.authorization, /SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date/);
  assert.ok(/^[a-f0-9]{64}$/.test(signed.headers['x-amz-content-sha256']));
});

test('cloud-storage uploads and deletes across Cloudflare R2 and Supabase Storage HTTP APIs', async () => {
  const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const calls = [];

  const r2Env = {
    R2_ACCOUNT_ID: 'acc123',
    R2_ACCESS_KEY_ID: 'ak123',
    R2_SECRET_ACCESS_KEY: 'sk123',
    R2_BUCKET: 'qa-gym-media',
    R2_PUBLIC_URL: 'https://media.qagym.vn',
  };
  const r2Upload = await uploadImageObject(
    { folder: 'products', filename: 'whey.png', buffer: pngBytes, contentType: 'image/png' },
    {
      env: r2Env,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return { ok: true, status: 200 };
      },
    },
  );
  assert.equal(r2Upload.storage, 'r2');
  assert.equal(r2Upload.url, 'https://media.qagym.vn/products/whey.png');
  assert.equal(calls[0].init.method, 'PUT');
  assert.match(calls[0].url, /^https:\/\/acc123\.r2\.cloudflarestorage\.com\/qa-gym-media\/products\/whey\.png$/);
  assert.match(calls[0].init.headers.authorization, /^AWS4-HMAC-SHA256 /);

  const r2Delete = await deleteImageObject('/uploads/products/whey.png', {
    env: r2Env,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 204 };
    },
  });
  assert.equal(r2Delete.deleted, true);
  assert.equal(calls[1].init.method, 'DELETE');

  const sbEnv = {
    SUPABASE_URL: 'https://abc.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    SUPABASE_STORAGE_BUCKET: 'qa-gym-media',
  };
  const sbUpload = await uploadImageObject(
    { folder: 'pt', filename: 'coach.png', buffer: pngBytes, contentType: 'image/png' },
    {
      env: sbEnv,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return { ok: true, status: 200 };
      },
    },
  );
  assert.equal(sbUpload.storage, 'supabase');
  assert.equal(sbUpload.url, 'https://abc.supabase.co/storage/v1/object/public/qa-gym-media/pt/coach.png');
  assert.equal(calls[2].init.headers.Authorization, 'Bearer service-secret');
  assert.equal(calls[2].init.headers['x-upsert'], 'true');

  await assert.rejects(
    () =>
      uploadImageObject(
        { folder: 'pt', filename: 'bad.png', buffer: pngBytes, contentType: 'image/png' },
        { env: sbEnv, fetchImpl: async () => ({ ok: false, status: 500 }) },
      ),
    { status: 502, code: 'CLOUD_STORAGE_ERROR' },
  );
});

test('image-url allowlist and maytap equipment SSRF protection work together', () => {
  assert.equal(isHostInAllowlist('media.qagym.vn', 'media.qagym.vn,*.supabase.co'), true);
  assert.equal(isHostInAllowlist('xyz.supabase.co', 'media.qagym.vn,*.supabase.co'), true);
  assert.equal(isHostInAllowlist('evil.example', 'media.qagym.vn,*.supabase.co'), false);

  const valid = validateEquipment({
    MaMay: 'TREAD-09',
    TenMay: 'May chay bo',
    NhomMay: 'CARDIO',
    NhomCo: 'Chan',
    MoTa: 'Cardio',
    SoLuong: 3,
    ViTri: 'Tang 1',
    HinhAnh: 'https://media.qagym.vn/equipment/tread.webp',
    TrangThai: 'ACTIVE',
  });
  assert.equal(valid.HinhAnh, 'https://media.qagym.vn/equipment/tread.webp');

  assert.throws(() =>
    validateEquipment({
      MaMay: 'TREAD-09',
      TenMay: 'May chay bo',
      NhomMay: 'CARDIO',
      MoTa: 'Cardio',
      SoLuong: 1,
      HinhAnh: 'http://127.0.0.1/ssrf.png',
      TrangThai: 'ACTIVE',
    }),
  );

  const prevAllow = process.env.ALLOWED_IMAGE_HOSTS;
  try {
    process.env.ALLOWED_IMAGE_HOSTS = 'media.qagym.vn,*.r2.dev';
    assert.equal(
      validateImagePath('https://pub-123.r2.dev/products/whey.jpg'),
      'https://pub-123.r2.dev/products/whey.jpg',
    );
    assert.throws(() => validateImagePath('https://untrusted.example.com/whey.jpg'), { status: 400 });
  } finally {
    if (prevAllow === undefined) delete process.env.ALLOWED_IMAGE_HOSTS;
    else process.env.ALLOWED_IMAGE_HOSTS = prevAllow;
  }
});

test('imageUpload middleware uploads directly to cloud without writing local files when R2 is enabled', async () => {
  const prevEnv = {
    MEDIA_STORAGE_DRIVER: process.env.MEDIA_STORAGE_DRIVER,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET: process.env.R2_BUCKET,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    AUTH_TOKEN_SECRET: process.env.AUTH_TOKEN_SECRET,
  };
  const origFetch = global.fetch;
  const uploadedUrls = [];

  try {
    process.env.MEDIA_STORAGE_DRIVER = 'r2';
    process.env.R2_ACCOUNT_ID = 'r2acc';
    process.env.R2_ACCESS_KEY_ID = 'r2key';
    process.env.R2_SECRET_ACCESS_KEY = 'r2secret';
    process.env.R2_BUCKET = 'qa-gym-media';
    process.env.R2_PUBLIC_URL = 'https://media.qagym.vn';
    process.env.AUTH_TOKEN_SECRET = 'phase3-cloud-upload-test-secret';

    const dbPath = require.resolve('../common/db');
    const prevDb = require.cache[dbPath];
    require.cache[dbPath] = {
      id: dbPath,
      filename: dbPath,
      loaded: true,
      exports: {
        query(_sql, _params, cb) {
          cb(null, [{ TaiKhoanID: 5, Email: 'admin@qagym.vn', VaiTro: 'ADMIN', TrangThai: 'ACTIVE' }]);
        },
        promise: () => ({ query: async () => [[]] }),
      },
    };

    try {
      const { signToken } = require('../middleware/auth');
      const app = require('../app');
      const server = app.listen(0, '127.0.0.1');
      await new Promise((resolve) => server.once('listening', resolve));
      const port = server.address().port;

      global.fetch = async (url, init) => {
        if (String(url).startsWith('https://r2acc.r2.cloudflarestorage.com/')) {
          uploadedUrls.push({ url: String(url), method: init.method });
          return new Response(null, { status: 200 });
        }
        return origFetch(url, init);
      };

      try {
        const body = new FormData();
        body.append('image', new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }), 'pt.jpg');
        const res = await origFetch(`http://127.0.0.1:${port}/pt/upload-image`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${signToken({ TaiKhoanID: 5 })}` },
          body,
        });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.storage, 'r2');
        assert.match(data.path, /^https:\/\/media\.qagym\.vn\/pt\/[a-f0-9-]+\.jpg$/);
        assert.equal(data.url, data.path);
        assert.equal(uploadedUrls.length, 1);
        assert.equal(uploadedUrls[0].method, 'PUT');
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    } finally {
      if (prevDb) require.cache[dbPath] = prevDb;
      else delete require.cache[dbPath];
    }
  } finally {
    global.fetch = origFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('mailer uses HTTPS APIs (Resend, Brevo, Webhook) cleanly for recovery codes', async () => {
  assert.equal(resolveMailProvider({}), 'none');
  assert.equal(resolveMailProvider({ RESEND_API_KEY: 're_123' }), 'resend');
  assert.equal(resolveMailProvider({ BREVO_API_KEY: 'xkeysib_123' }), 'brevo');
  assert.equal(resolveMailProvider({ MAIL_WEBHOOK_URL: 'https://mail.worker.dev' }), 'webhook');
  assert.equal(resolveMailProvider({ SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'a', SMTP_PASS: 'b' }), 'smtp');
  assert.deepEqual(parseSender('"QA-Gym Support" <support@qagym.vn>'), {
    name: 'QA-Gym Support',
    email: 'support@qagym.vn',
  });
  assert.match(buildRecoveryMessage('user@example.com', '123456').text, /123456/);

  const sent = [];
  await sendRecoveryCode('user@example.com', '654321', {
    env: { RESEND_API_KEY: 're_live_key', MAIL_FROM: 'QA-Gym <no-reply@qagym.vn>' },
    fetchImpl: async (url, init) => {
      sent.push({ url, init, body: JSON.parse(init.body) });
      return { ok: true, status: 200 };
    },
  });
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.equal(sent[0].init.headers.Authorization, 'Bearer re_live_key');
  assert.deepEqual(sent[0].body.to, ['user@example.com']);
  assert.match(sent[0].body.text, /654321/);

  await sendRecoveryCode('user@example.com', '111222', {
    env: { BREVO_API_KEY: 'xkeysib_key', MAIL_FROM: 'QA-Gym <no-reply@qagym.vn>' },
    fetchImpl: async (url, init) => {
      sent.push({ url, init, body: JSON.parse(init.body) });
      return { ok: true, status: 201 };
    },
  });
  assert.equal(sent[1].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(sent[1].init.headers['api-key'], 'xkeysib_key');
  assert.equal(sent[1].body.sender.email, 'no-reply@qagym.vn');
  assert.match(sent[1].body.textContent, /111222/);

  await assert.rejects(
    () =>
      sendRecoveryCode('user@example.com', '999999', {
        env: { RESEND_API_KEY: 're_live_key', MAIL_FROM: 'no-reply@qagym.vn' },
        fetchImpl: async () => ({ ok: false, status: 502 }),
      }),
    { code: 'MAIL_API_ERROR', responseCode: 502 },
  );

  await assert.rejects(
    () => sendRecoveryCode('user@example.com', '999999', { env: {} }),
    { code: 'MAIL_NOT_CONFIGURED' },
  );
});

test('upload migration scans BE/uploads cleanly in dry-run and rewrites all 5 DB columns including face AnhNguon', async () => {
  const { files } = await collectUploadFiles();
  assert.ok(files.length >= 40, `Expected real repository upload assets, got ${files.length}`);
  assert.ok(files.every((f) => ['pt', 'members', 'products', 'equipment'].includes(f.folder)));

  const drySummary = await migrateUploadsToCloud({
    dryRun: true,
    env: {
      R2_ACCOUNT_ID: 'acc',
      R2_ACCESS_KEY_ID: 'ak',
      R2_SECRET_ACCESS_KEY: 'sk',
      R2_BUCKET: 'qa-gym-media',
      R2_PUBLIC_URL: 'https://media.qagym.vn',
    },
  });
  assert.equal(drySummary.provider, 'r2');
  assert.equal(drySummary.dryRun, true);
  assert.equal(drySummary.uploadedCount, files.length);
  assert.ok(drySummary.mappings.every((m) => m.targetUrl.startsWith('https://media.qagym.vn/')));

  const executedUpdates = [];
  const fakeSqlClient = {
    async begin(fn) {
      await fn({
        async unsafe(sql, values) {
          executedUpdates.push({ sql, values });
          return { count: 1 };
        },
      });
    },
  };
  const dbRes = await rewriteDatabaseImageUrls(fakeSqlClient, [
    { legacyPath: '/uploads/members/a.png', targetUrl: 'https://media.qagym.vn/members/a.png' },
  ]);
  assert.equal(dbRes.updatedRows, 5);
  assert.deepEqual(Object.keys(dbRes.byTable), [
    'pt.AnhDaiDien',
    'hoivien.AnhDaiDien',
    'hoivienkhuonmat.AnhNguon',
    'sanpham.HinhAnh',
    'maytap.HinhAnh',
  ]);
  assert.ok(executedUpdates.some((u) => u.sql.includes('UPDATE hoivienkhuonmat SET "AnhNguon"')));

  await assert.rejects(() =>
    rewriteDatabaseImageUrls(fakeSqlClient, [
      { legacyPath: '/uploads/members/a.png', targetUrl: `https://media.qagym.vn/${'a'.repeat(250)}.png` },
    ]),
  );

  const storageSql = fs.readFileSync(
    path.join(__dirname, '../../supabase/migrations/202612170003_storage_bucket.sql'),
    'utf8',
  );
  assert.match(storageSql, /qa-gym-media/);
  assert.match(storageSql, /5242880/);
  assert.match(storageSql, /qa_gym_media_public_read/);

  const { connectPostgres } = require('../../database/supabase/migrate-uploads-to-cloud');
  const pgClient = connectPostgres('postgresql://u:p@aws-1-eu-west-1.pooler.supabase.com:6543/postgres');
  assert.equal(typeof pgClient.begin, 'function');
  assert.equal(pgClient.options.prepare, false);
  await pgClient.end({ timeout: 0 });
});

test('FaceCheckinController.getAvatar falls back to cloud CDN safely when local file is absent', async () => {
  const prevUrl = process.env.R2_PUBLIC_URL;
  process.env.R2_PUBLIC_URL = 'https://media.qagym.vn';

  const faceModelPath = require.resolve('../models/face-checkin.model');
  const imageUrlPath = require.resolve('../common/image-url');
  const ctrlPath = require.resolve('../controllers/face-checkin.controller');
  const prevModel = require.cache[faceModelPath];
  const prevImageUrl = require.cache[imageUrlPath];
  const prevCtrl = require.cache[ctrlPath];

  const fetched = [];
  try {
    delete require.cache[ctrlPath];
    require.cache[faceModelPath] = {
      id: faceModelPath,
      filename: faceModelPath,
      loaded: true,
      exports: {
        async getAvatarSource() {
          return { HoiVienID: 8, HoTen: 'Member', AnhDaiDien: '/uploads/members/cloud-only-avatar.png' };
        },
      },
    };
    require.cache[imageUrlPath] = {
      id: imageUrlPath,
      filename: imageUrlPath,
      loaded: true,
      exports: {
        async fetchSafeImage(url) {
          fetched.push(url);
          return { buffer: Buffer.from([137, 80, 78, 71]), contentType: 'image/png' };
        },
      },
    };
    const FaceCheckinController = require('../controllers/face-checkin.controller');
    const headers = {};
    let sentBody = null;
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      set(k, v) { headers[k] = v; },
      send(body) { sentBody = body; return this; },
      json(body) { sentBody = body; return this; },
    };
    await FaceCheckinController.getAvatar({ params: { HoiVienID: '8' } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(fetched, ['https://media.qagym.vn/members/cloud-only-avatar.png']);
    assert.equal(headers['Content-Type'], 'image/png');
    assert.equal(headers['X-Content-Type-Options'], 'nosniff');
    assert.deepEqual(sentBody, Buffer.from([137, 80, 78, 71]));
  } finally {
    delete require.cache[ctrlPath];
    if (prevModel) require.cache[faceModelPath] = prevModel;
    else delete require.cache[faceModelPath];
    if (prevImageUrl) require.cache[imageUrlPath] = prevImageUrl;
    else delete require.cache[imageUrlPath];
    if (prevCtrl) require.cache[ctrlPath] = prevCtrl;
    if (prevUrl === undefined) delete process.env.R2_PUBLIC_URL;
    else process.env.R2_PUBLIC_URL = prevUrl;
  }
});
