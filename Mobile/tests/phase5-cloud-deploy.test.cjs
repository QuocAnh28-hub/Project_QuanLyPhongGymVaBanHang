const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const MOBILE_ROOT = path.resolve(__dirname, '..');

function loadMobileTs(relPath, { processEnv = {}, platformOs = 'android' } = {}) {
  const source = fs.readFileSync(path.join(MOBILE_ROOT, relPath), 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: path.basename(relPath),
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

  const moduleObj = { exports: {} };
  const context = {
    module: moduleObj,
    exports: moduleObj.exports,
    __DEV__: false,
    console,
    process: { env: processEnv },
    require: (id) => {
      if (id === 'expo-constants') return { default: { expoConfig: {} } };
      if (id === 'react-native') return { Platform: { OS: platformOs } };
      if (id === './local-store') return { readLocal: async () => null, writeLocal: async () => {} };
      if (id === './account-api') {
        return loadMobileTs('src/lib/account-api.ts', { processEnv, platformOs });
      }
      throw new Error(`Unexpected module import in test: ${id}`);
    },
  };
  vm.runInNewContext(compiled, context);
  return moduleObj.exports;
}

test('Mobile .env.example, eas.json, and package scripts support Cloudflare Workers + R2 CDN', () => {
  const envExample = fs.readFileSync(path.join(MOBILE_ROOT, '.env.example'), 'utf8');
  assert.match(envExample, /EXPO_PUBLIC_API_URL=https:\/\/api\.qagym\.vn/);
  assert.match(envExample, /EXPO_PUBLIC_MEDIA_BASE_URL=/);

  const easJson = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'eas.json'), 'utf8'));
  assert.equal(easJson.build.development.android.buildType, 'apk');
  assert.equal(easJson.build.preview.android.buildType, 'apk');
  assert.equal(easJson.build.production.android.buildType, 'app-bundle');

  const pkg = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts['export:web']);
  assert.ok(pkg.scripts.check);

  // Verify Metro/Babel static EXPO_PUBLIC_ reference without optional chaining on process.env
  const mediaUrlSrc = fs.readFileSync(path.join(MOBILE_ROOT, 'src/lib/media-url.ts'), 'utf8');
  assert.match(mediaUrlSrc, /process\.env\.EXPO_PUBLIC_MEDIA_BASE_URL/);
  assert.doesNotMatch(mediaUrlSrc, /process\.env\?\./);
});

test('Mobile resolveBaseUrl and resolveMediaUrl resolve Cloudflare Worker and CDN URLs accurately', () => {
  const accountMod = loadMobileTs('src/lib/account-api.ts', {
    processEnv: {
      EXPO_PUBLIC_API_URL: 'https://api.qagym.vn/',
      EXPO_PUBLIC_MEDIA_BASE_URL: 'https://media.qagym.vn/',
    },
  });
  assert.equal(accountMod.baseUrl, 'https://api.qagym.vn');
  assert.equal(
    accountMod.resolveBaseUrl({ envUrl: 'https://qa-gym-api.workers.dev/', isDev: false, os: 'ios' }),
    'https://qa-gym-api.workers.dev',
  );

  const mediaWithCdn = loadMobileTs('src/lib/media-url.ts', {
    processEnv: {
      EXPO_PUBLIC_API_URL: 'https://api.qagym.vn',
      EXPO_PUBLIC_MEDIA_BASE_URL: 'https://media.qagym.vn/',
    },
  });
  assert.equal(
    mediaWithCdn.resolveMediaUrl('/uploads/products/whey.png'),
    'https://media.qagym.vn/products/whey.png',
  );
  assert.equal(
    mediaWithCdn.resolveMediaUrl('https://cdn.example.com/pt/a.jpg'),
    'https://cdn.example.com/pt/a.jpg',
  );

  const mediaWorkerFallback = loadMobileTs('src/lib/media-url.ts', {
    processEnv: {
      EXPO_PUBLIC_API_URL: 'https://api.qagym.vn',
      EXPO_PUBLIC_MEDIA_BASE_URL: '',
    },
  });
  assert.equal(
    mediaWorkerFallback.resolveMediaUrl('/uploads/pt/coach.png'),
    'https://api.qagym.vn/uploads/pt/coach.png',
  );
});
