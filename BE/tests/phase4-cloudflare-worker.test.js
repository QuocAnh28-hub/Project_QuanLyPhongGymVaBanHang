const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  hashPassword,
  hashPbkdf2,
  verifyPbkdf2,
  verifyPassword,
  isHash,
  needsRehash,
} = require('../common/password');
const { runWithWorkerContext, getEnvVar, getBinding } = require('../common/runtime-env');
const { createRateLimiter } = require('../middleware/rate-limit');
const { createRecoveryService } = require('../services/recovery');
const conversationMemory = require('../services/conversation-memory.service');

function createMockKv() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value, opts = {}) {
      store.set(key, String(value));
      store.ttls = store.ttls || new Map();
      if (opts.expirationTtl) store.ttls.set(key, opts.expirationTtl);
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

test('PBKDF2 WebCrypto hashing is edge-fast, validates passwords, and flags legacy bcrypt for rehash', async () => {
  const prevDriver = process.env.PASSWORD_HASH_DRIVER;
  try {
    process.env.PASSWORD_HASH_DRIVER = 'pbkdf2';
    const hashed = await hashPassword('EdgePass123!');
    assert.match(hashed, /^\$pbkdf2-sha256\$100000\$/);
    assert.equal(isHash(hashed), true);
    assert.equal(await verifyPbkdf2('EdgePass123!', hashed), true);
    assert.equal(await verifyPassword('EdgePass123!', hashed), true);
    assert.equal(await verifyPassword('WrongPass!', hashed), false);
    assert.equal(needsRehash(hashed), false);
    assert.equal(needsRehash('$2a$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234'), true);

    const directPbkdf2 = await hashPbkdf2('DirectPass9!');
    assert.equal(await verifyPassword('DirectPass9!', directPbkdf2), true);
  } finally {
    if (prevDriver === undefined) delete process.env.PASSWORD_HASH_DRIVER;
    else process.env.PASSWORD_HASH_DRIVER = prevDriver;
  }
});

test('runtime-env isolates concurrent Worker bindings without leaking across contexts', async () => {
  const waitPromises = [];
  const ctxA = { waitUntil: (p) => waitPromises.push(p) };
  const ctxB = { waitUntil: (p) => waitPromises.push(p) };

  const [resA, resB] = await Promise.all([
    runWithWorkerContext({ CORS_ORIGINS: 'https://a.pages.dev', AUTH_KV: { id: 'kv-a' } }, ctxA, async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { cors: getEnvVar('CORS_ORIGINS'), kv: getBinding('AUTH_KV')?.id };
    }),
    runWithWorkerContext({ CORS_ORIGINS: 'https://b.pages.dev', AUTH_KV: { id: 'kv-b' } }, ctxB, async () => {
      return { cors: getEnvVar('CORS_ORIGINS'), kv: getBinding('AUTH_KV')?.id };
    }),
  ]);

  assert.deepEqual(resA, { cors: 'https://a.pages.dev', kv: 'kv-a' });
  assert.deepEqual(resB, { cors: 'https://b.pages.dev', kv: 'kv-b' });
  assert.equal(getBinding('AUTH_KV'), null);
});

test('rate-limit, recovery OTP, and AI chat memory persist across stateless Worker contexts via KV', async () => {
  const kv = createMockKv();
  const makeCtx = () => ({ waitUntil: () => {} });

  // 1. Distributed Rate Limiter reading CF-Connecting-IP across separate runs
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, prefix: 'test-kv' });
  const hit = async () =>
    runWithWorkerContext({ RATE_LIMIT_KV: kv }, makeCtx(), async () =>
      new Promise((resolve) => {
        const req = { headers: { 'cf-connecting-ip': '203.0.113.5' }, get(n) { return this.headers[n.toLowerCase()]; } };
        const res = {
          statusCode: 200,
          headers: {},
          set(k, v) { this.headers[k] = v; },
          status(c) { this.statusCode = c; return this; },
          json(b) { resolve({ status: this.statusCode, body: b, headers: this.headers }); return this; },
        };
        limiter(req, res, () => resolve({ status: 200, headers: res.headers }));
      }),
    );

  assert.equal((await hit()).status, 200);
  assert.equal((await hit()).status, 200);
  const blocked = await hit();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, 'RATE_LIMITED');
  assert.ok(Number(blocked.headers['Retry-After']) >= 1);

  // 2. Distributed Recovery OTP flow across separate Worker calls
  let sentOtp = null;
  let updatedPw = null;
  const recovery = createRecoveryService({
    findAccount: async () => ({ TaiKhoanID: 77 }),
    updatePassword: async (id, pw) => { updatedPw = { id, pw }; return true; },
    sendCode: async (_email, code) => { sentOtp = code; },
  });

  await runWithWorkerContext({ AUTH_KV: kv }, makeCtx(), () => recovery.request('edge@example.com', '1.1.1.1'));
  assert.match(sentOtp, /^\d{6}$/);

  const verified = await runWithWorkerContext({ AUTH_KV: kv }, makeCtx(), () =>
    recovery.verify('edge@example.com', sentOtp, '1.1.1.1'),
  );
  assert.match(verified.resetToken, /^[a-f0-9]{64}$/);

  const resetOut = await runWithWorkerContext({ AUTH_KV: kv }, makeCtx(), () =>
    recovery.reset('edge@example.com', verified.resetToken, 'NewEdgePass1'),
  );
  assert.match(resetOut.message, /thành công/);
  assert.deepEqual(updatedPw, { id: 77, pw: 'NewEdgePass1' });

  // 3. Distributed AI conversation memory via KV
  const convId = await runWithWorkerContext({ AUTH_KV: kv }, makeCtx(), () =>
    conversationMemory.createConversationAsync(77),
  );
  await runWithWorkerContext({ AUTH_KV: kv }, makeCtx(), () =>
    conversationMemory.saveMessageAsync(convId, 77, 'user', 'Xin chào AI'),
  );
  const history = await runWithWorkerContext({ AUTH_KV: kv }, makeCtx(), () =>
    conversationMemory.getConversationHistoryAsync(convId, 77),
  );
  assert.deepEqual(history, [{ role: 'user', text: 'Xin chào AI' }]);
});

test('Worker entrypoint handles HTTP routes, R2 uploads/gets, KV token revocation, TokenVersion, and Cron', async () => {
  const kv = createMockKv();
  const r2Objects = new Map();
  const sqlCalls = [];
  let tokenVersion = 1;

  const mockR2Bucket = {
    async put(key, body, opts = {}) {
      r2Objects.set(key, {
        body: Buffer.from(body),
        httpMetadata: opts.httpMetadata || {},
        httpEtag: '"etag-1"',
      });
    },
    async get(key) {
      const obj = r2Objects.get(key);
      if (!obj) return null;
      return {
        body: obj.body,
        httpEtag: obj.httpEtag,
        writeHttpMetadata(headers) {
          if (obj.httpMetadata.contentType) headers.set('content-type', obj.httpMetadata.contentType);
        },
      };
    },
    async delete(key) {
      r2Objects.delete(key);
    },
  };

  const mockDb = {
    query(sql, params, callback) {
      const cb = typeof params === 'function' ? params : callback;
      const args = typeof params === 'function' ? [] : params;
      sqlCalls.push({ sql, args });
      if (sql.includes('SELECT "TaiKhoanID", "Email", "VaiTro", "TrangThai", "TokenVersion"')) {
        return cb(null, [{ TaiKhoanID: 5, Email: 'admin@qagym.vn', VaiTro: 'ADMIN', TrangThai: 'ACTIVE', TokenVersion: tokenVersion }]);
      }
      if (sql.includes('UPDATE checkin') || sql.includes('UPDATE dangkygoitap')) {
        return cb(null, { affectedRows: 1 });
      }
      return cb(null, [{ ok: 1 }]);
    },
    promise() {
      return {
        query: async (sql, args = []) => {
          sqlCalls.push({ sql, args });
          return [[{ ok: 1 }]];
        },
      };
    },
  };

  const dbPath = require.resolve('../common/db');
  const prevDb = require.cache[dbPath];
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: mockDb };

  try {
    const auth = require('../middleware/auth');
    const workerModule = await import('../src/worker.mjs');
    const worker = workerModule.default;

    const env = {
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://qa-gym.pages.dev',
      AUTH_TOKEN_SECRET: 'worker-integration-test-secret',
      PASSWORD_HASH_DRIVER: 'pbkdf2',
      MEDIA_STORAGE_DRIVER: 'r2',
      R2_PUBLIC_URL: 'https://media.qagym.vn',
      MEDIA_BUCKET: mockR2Bucket,
      AUTH_KV: kv,
      RATE_LIMIT_KV: kv,
    };

    const waitTasks = [];
    const ctx = { waitUntil: (p) => waitTasks.push(Promise.resolve(p).catch(() => {})) };

    // 1. Root & CORS origin validation
    const rootRes = await worker.fetch(
      new Request('https://api.qagym.vn/', { headers: { Origin: 'https://qa-gym.pages.dev' } }),
      env,
      ctx,
    );
    assert.equal(rootRes.status, 200);
    assert.equal((await rootRes.json()).health, '/health');

    // 2. Mint JWT with TokenVersion=1 inside Worker env and upload PNG via multipart FormData into R2 binding
    let adminToken;
    await runWithWorkerContext(env, ctx, async () => {
      adminToken = auth.signToken({ TaiKhoanID: 5, TokenVersion: 1 });
    });

    const uploadBody = new FormData();
    uploadBody.append('image', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'coach.png');
    const uploadRes = await worker.fetch(
      new Request('https://api.qagym.vn/pt/upload-image', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: uploadBody,
      }),
      env,
      ctx,
    );
    assert.equal(uploadRes.status, 200);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.storage, 'r2');
    assert.match(uploadJson.path, /^https:\/\/media\.qagym\.vn\/pt\/[a-f0-9-]+\.png$/);
    assert.equal(r2Objects.size, 1);

    // 3. GET /uploads/:folder/:filename serves object directly from R2 MEDIA_BUCKET
    const key = [...r2Objects.keys()][0];
    const assetRes = await worker.fetch(new Request(`https://api.qagym.vn/uploads/${key}`), env, ctx);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('content-type'), 'image/png');
    assert.equal(assetRes.headers.get('etag'), '"etag-1"');

    // 4. TokenVersion bump rejects old token even without local Map revocation
    tokenVersion = 2;
    const staleVersionRes = await worker.fetch(
      new Request('https://api.qagym.vn/auth/me', { headers: { Authorization: `Bearer ${adminToken}` } }),
      env,
      ctx,
    );
    assert.equal(staleVersionRes.status, 401);

    // 5. Logout writes token hash to AUTH_KV and blocks reuse across isolates
    let freshToken;
    await runWithWorkerContext(env, ctx, async () => {
      freshToken = auth.signToken({ TaiKhoanID: 5, TokenVersion: 2 });
    });
    const logoutRes = await worker.fetch(
      new Request('https://api.qagym.vn/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${freshToken}` },
      }),
      env,
      ctx,
    );
    assert.equal(logoutRes.status, 204);
    await Promise.all(waitTasks);
    assert.ok([...kv.store.keys()].some((k) => k.startsWith('revoked:')));

    const postLogoutRes = await worker.fetch(
      new Request('https://api.qagym.vn/auth/me', { headers: { Authorization: `Bearer ${freshToken}` } }),
      env,
      ctx,
    );
    assert.equal(postLogoutRes.status, 401);

    // 6. Cron scheduled handler triggers maintenance queries + revoked_tokens prune
    await worker.scheduled({ cron: '* * * * *' }, env, ctx);
    await Promise.all(waitTasks);
    assert.ok(sqlCalls.some((c) => c.sql.includes('UPDATE checkin')));
    assert.ok(sqlCalls.some((c) => c.sql.includes('UPDATE dangkygoitap')));
    assert.ok(sqlCalls.some((c) => c.sql.includes('DELETE FROM revoked_tokens')));
  } finally {
    if (prevDb) require.cache[dbPath] = prevDb;
    else delete require.cache[dbPath];
  }

  const wranglerToml = fs.readFileSync(path.join(__dirname, '../wrangler.toml'), 'utf8');
  assert.match(wranglerToml, /main\s*=\s*"src\/worker\.mjs"/);
  assert.match(wranglerToml, /nodejs_compat/);
  assert.match(wranglerToml, /crons\s*=\s*\["\* \* \* \* \*"\]/);
});
