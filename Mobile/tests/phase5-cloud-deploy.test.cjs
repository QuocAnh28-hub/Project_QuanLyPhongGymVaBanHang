const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const MOBILE_ROOT = path.resolve(__dirname, '..');

function loadMobileTs(relPath, { apiUrl = '', mediaBaseUrl = '', isDev = false } = {}) {
  const source = fs.readFileSync(path.join(MOBILE_ROOT, relPath), 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: path.basename(relPath),
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

  const moduleObj = { exports: {} };
  const context = {
    module: moduleObj,
    exports: moduleObj.exports,
    console,
    require: (id) => {
      if (id === './env') {
        return {
          readRuntimeEnv: () => ({ apiUrl, mediaBaseUrl, isDev }),
        };
      }
      if (id === './local-store') {
        return { readLocal: async () => null, writeLocal: async () => {} };
      }
      if (id === './account-api') {
        return loadMobileTs('src/lib/account-api.ts', {
          apiUrl,
          mediaBaseUrl,
          isDev,
        });
      }
      throw new Error(`Unexpected module import in test: ${id}`);
    },
  };
  vm.runInNewContext(compiled, context);
  return moduleObj.exports;
}

test('Mobile PWA .env.example, wrangler.toml, public headers/redirects, and scripts support Cloudflare Pages + Worker API', () => {
  const envExample = fs.readFileSync(path.join(MOBILE_ROOT, '.env.example'), 'utf8');
  assert.match(envExample, /VITE_API_URL=/);
  assert.match(envExample, /VITE_MEDIA_BASE_URL=/);

  const envProd = fs.readFileSync(path.join(MOBILE_ROOT, '.env.production'), 'utf8');
  assert.match(envProd, /VITE_API_URL=https:\/\//);

  const wranglerToml = fs.readFileSync(path.join(MOBILE_ROOT, 'wrangler.toml'), 'utf8');
  assert.match(wranglerToml, /name = "qa-gym-mobile"/);
  assert.match(wranglerToml, /pages_build_output_dir = "dist"/);

  const redirects = fs.readFileSync(path.join(MOBILE_ROOT, 'public/_redirects'), 'utf8');
  assert.match(redirects, /\/\* \/index\.html 200/);

  const headers = fs.readFileSync(path.join(MOBILE_ROOT, 'public/_headers'), 'utf8');
  assert.match(headers, /\/sw\.js/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);

  const pkg = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.build);
  assert.ok(pkg.scripts.typecheck);
  assert.ok(pkg.scripts.lint);
  assert.ok(pkg.scripts.check);
  assert.ok(pkg.scripts['pages:deploy']);
  assert.match(pkg.scripts['pages:deploy'], /--project-name=qa-gym-mobile/);
  assert.match(pkg.scripts['pages:deploy'], /--branch=main/);

  const envSrc = fs.readFileSync(path.join(MOBILE_ROOT, 'src/lib/env.ts'), 'utf8');
  assert.match(envSrc, /import\.meta\.env\.VITE_API_URL/);
  assert.match(envSrc, /import\.meta\.env\.VITE_MEDIA_BASE_URL/);
});

test('Mobile resolveBaseUrl and resolveMediaUrl resolve Cloudflare Worker and CDN URLs accurately', () => {
  const accountMod = loadMobileTs('src/lib/account-api.ts', {
    apiUrl: 'https://qa-gym-api.quocanhs-gym.workers.dev/',
    mediaBaseUrl: 'https://media.qagym.vn/',
  });
  assert.equal(accountMod.baseUrl, 'https://qa-gym-api.quocanhs-gym.workers.dev');
  assert.equal(
    accountMod.resolveBaseUrl({ envUrl: 'https://qa-gym-api.workers.dev/', isDev: false }),
    'https://qa-gym-api.workers.dev'
  );

  const mediaWithCdn = loadMobileTs('src/lib/media-url.ts', {
    apiUrl: 'https://api.qagym.vn',
    mediaBaseUrl: 'https://media.qagym.vn/',
  });
  assert.equal(
    mediaWithCdn.resolveMediaUrl('/uploads/products/whey.png'),
    'https://media.qagym.vn/products/whey.png'
  );
  assert.equal(
    mediaWithCdn.resolveMediaUrl('https://cdn.example.com/pt/a.jpg'),
    'https://cdn.example.com/pt/a.jpg'
  );

  const mediaWorkerFallback = loadMobileTs('src/lib/media-url.ts', {
    apiUrl: 'https://api.qagym.vn',
    mediaBaseUrl: '',
  });
  assert.equal(
    mediaWorkerFallback.resolveMediaUrl('/uploads/pt/coach.png'),
    'https://api.qagym.vn/uploads/pt/coach.png'
  );
});
