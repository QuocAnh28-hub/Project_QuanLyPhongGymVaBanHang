const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const BE_ROOT = path.resolve(__dirname, '..');

test('Phase 5 deployment artifacts, CI workflow, runbook, and smoke CLI argument parser are properly wired', async () => {
  const ciWorkflow = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ciWorkflow, /npm --prefix BE run worker:check/);
  assert.match(ciWorkflow, /npm --prefix Website run build/);
  assert.match(ciWorkflow, /npm --prefix Mobile run typecheck/);
  assert.match(ciWorkflow, /npm --prefix Website run pages:deploy/);
  assert.match(ciWorkflow, /BE\/scripts\/smoke-live\.mjs/);

  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.ok(rootPkg.scripts['verify:all']);
  assert.ok(rootPkg.scripts['smoke:live']);
  assert.ok(rootPkg.scripts['worker:check']);

  const runbook = fs.readFileSync(path.join(REPO_ROOT, 'DEPLOY_CLOUDFLARE_SUPABASE.md'), 'utf8');
  assert.match(runbook, /migrate-mysql-to-postgres\.js/);
  assert.match(runbook, /migrate-uploads-to-cloud\.js/);
  assert.match(runbook, /wrangler\.toml/);
  assert.match(runbook, /smoke-live\.mjs/);

  const smokeMod = await import('../scripts/smoke-live.mjs');
  const parsed = smokeMod.parseSmokeArgs([
    '--api',
    'https://api.qagym.vn/',
    '--web',
    'https://qa-gym.pages.dev/',
    '--allow-degraded-db',
    '--timeout',
    '5000',
  ]);
  assert.equal(parsed.apiUrl, 'https://api.qagym.vn');
  assert.equal(parsed.webUrl, 'https://qa-gym.pages.dev');
  assert.equal(parsed.origin, 'https://qa-gym.pages.dev');
  assert.equal(parsed.allowDegradedDb, true);
  assert.equal(parsed.timeoutMs, 5000);
});

test('End-to-end smoke check verifies Cloudflare Worker API, strict CORS, R2 media headers, and Pages static assets', async () => {
  const dbPath = require.resolve('../common/db');
  const prevDb = require.cache[dbPath];

  const mockDb = {
    isConfigured: () => true,
    query(sql, paramsOrCb, maybeCb) {
      const cb = typeof paramsOrCb === 'function' ? paramsOrCb : maybeCb;
      if (/SELECT 1 AS ok/i.test(sql)) return cb(null, [{ ok: 1 }]);
      if (/FROM taikhoan/i.test(sql)) {
        return cb(null, [{ TaiKhoanID: 10, Email: 'smoke@qagym.vn', VaiTro: 'CUSTOMER', TrangThai: 'ACTIVE', TokenVersion: 1 }]);
      }
      if (/FROM maytap/i.test(sql)) return cb(null, [{ MayTapID: 1, TenMay: 'Power Rack', TrangThai: 'HOAT_DONG' }]);
      if (/FROM goitap/i.test(sql)) return cb(null, [{ GoiTapID: 1, TenGoi: 'Gói 1 Tháng', TrangThai: 'DANG_HOAT_DONG' }]);
      if (/FROM sanpham/i.test(sql)) return cb(null, [{ SanPhamID: 1, TenSanPham: 'Whey Isolate', TrangThai: 'DANG_BAN' }]);
      if (/FROM pt/i.test(sql)) return cb(null, [{ PTID: 1, HoTen: 'Coach An', TrangThai: 'HOAT_DONG' }]);
      return cb(null, []);
    },
    promise() {
      return {
        query: async (sql, params) =>
          new Promise((resolve, reject) => {
            mockDb.query(sql, params, (err, rows) => (err ? reject(err) : resolve([rows])));
          }),
      };
    },
    getConnection(cb) {
      cb(null, {
        query: (sql, paramsOrCb, maybeCb) => mockDb.query(sql, paramsOrCb, maybeCb),
        beginTransaction: (done) => done(null),
        commit: (done) => done(null),
        rollback: (done) => done(null),
        release() {},
      });
    },
  };
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: mockDb };

  try {
    const { signToken } = require('../middleware/auth');
    const runtimeEnv = require('../common/runtime-env');
    const workerModule = await import('../src/worker.mjs');
    const worker = workerModule.default;
    const smokeMod = await import('../scripts/smoke-live.mjs');

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const env = {
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://qa-gym.pages.dev',
      AUTH_TOKEN_SECRET: 'phase5-e2e-smoke-secret',
      PASSWORD_HASH_DRIVER: 'pbkdf2',
      MEDIA_BUCKET: {
        async get(key) {
          if (key !== 'pt/demo.png') return null;
          return {
            body: pngBytes,
            httpEtag: '"demo-etag"',
            writeHttpMetadata(headers) {
              headers.set('content-type', 'image/png');
            },
          };
        },
      },
    };
    const ctx = { waitUntil() {} };

      // Virtual fetch routing both Cloudflare Worker (api.qagym.vn) and Cloudflare Pages (qa-gym.pages.dev)
    const distDir = path.join(REPO_ROOT, 'Website/dist');
    const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
    const webHtmlPath = hasDist ? path.join(distDir, 'index.html') : path.join(REPO_ROOT, 'Website/index.html');
    const manifestPath = hasDist
      ? path.join(distDir, 'face-models/tiny_face_detector_model-weights_manifest.json')
      : path.join(REPO_ROOT, 'Website/public/face-models/tiny_face_detector_model-weights_manifest.json');

    const virtualFetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);

      if (url.hostname === 'api.qagym.vn') {
        return worker.fetch(req, env, ctx);
      }

      if (url.hostname === 'qa-gym.pages.dev') {
        if (url.pathname === '/face-models/tiny_face_detector_model-weights_manifest.json') {
          const manifest = fs.readFileSync(manifestPath, 'utf8');
          return new Response(manifest, {
            status: 200,
            headers: { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' },
          });
        }
        const indexHtml = fs.readFileSync(webHtmlPath, 'utf8');
        return new Response(indexHtml, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' },
        });
      }

      throw new Error(`Unexpected external fetch host in test: ${url.hostname}`);
    };

    const summary = await smokeMod.runSmokeChecks({
      apiUrl: 'https://api.qagym.vn',
      webUrl: 'https://qa-gym.pages.dev',
      origin: 'https://qa-gym.pages.dev',
      mediaUrl: 'https://api.qagym.vn/uploads/pt/demo.png',
      fetchFn: virtualFetch,
    });

    assert.equal(summary.ok, true, JSON.stringify(summary.results, null, 2));
    assert.equal(summary.failed, 0);
    assert.equal(summary.total, 10);

    let customerToken;
    await runtimeEnv.runWithWorkerContext(env, ctx, async () => {
      customerToken = signToken({ TaiKhoanID: 10, TokenVersion: 1 });
    });

    const authedSummary = await smokeMod.runSmokeChecks({
      apiUrl: 'https://api.qagym.vn',
      webUrl: 'https://qa-gym.pages.dev',
      origin: 'https://qa-gym.pages.dev',
      mediaUrl: 'https://api.qagym.vn/uploads/pt/demo.png',
      token: customerToken,
      fetchFn: virtualFetch,
    });
    assert.equal(authedSummary.ok, true, JSON.stringify(authedSummary.results, null, 2));
    assert.equal(authedSummary.failed, 0);
    assert.equal(authedSummary.total, 13);

    // Verify media CORS matches allowed Pages origin and omits disallowed origins
    const allowedMediaRes = await virtualFetch('https://api.qagym.vn/uploads/pt/demo.png', {
      headers: { Origin: 'https://qa-gym.pages.dev' },
    });
    assert.equal(allowedMediaRes.status, 200);
    assert.equal(allowedMediaRes.headers.get('access-control-allow-origin'), 'https://qa-gym.pages.dev');
    assert.equal(allowedMediaRes.headers.get('x-content-type-options'), 'nosniff');

    const blockedMediaRes = await virtualFetch('https://api.qagym.vn/uploads/pt/demo.png', {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(blockedMediaRes.status, 200);
    assert.equal(blockedMediaRes.headers.get('access-control-allow-origin'), null);

    // Verify disallowed origin receives 403 on CORS preflight
    const blockedPreflight = await virtualFetch('https://api.qagym.vn/auth/admin/login', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com', 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(blockedPreflight.status, 403);
  } finally {
    if (prevDb) require.cache[dbPath] = prevDb;
    else delete require.cache[dbPath];
  }
});
