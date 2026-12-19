const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const WEBSITE_ROOT = path.resolve(__dirname, '..');

function loadTsModule(relPath, replacements = [], globals = {}) {
  let source = fs.readFileSync(path.join(WEBSITE_ROOT, relPath), 'utf8');
  for (const [pattern, replacement] of replacements) {
    source = source.replace(pattern, replacement);
  }
  const compiled = ts.transpileModule(source, {
    fileName: path.basename(relPath),
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

  const moduleObj = { exports: {} };
  const context = {
    module: moduleObj,
    exports: moduleObj.exports,
    URL,
    ...globals,
  };
  vm.runInNewContext(compiled, context);
  return moduleObj.exports;
}

test('Website Cloudflare Pages config (_redirects, _headers, wrangler.toml, env, scripts) is valid', () => {
  const redirects = fs.readFileSync(path.join(WEBSITE_ROOT, 'public/_redirects'), 'utf8');
  assert.match(redirects, /^\/\*\s+\/index\.html\s+200/m);

  const headers = fs.readFileSync(path.join(WEBSITE_ROOT, 'public/_headers'), 'utf8');
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
  assert.match(headers, /X-Frame-Options:\s*DENY/);
  assert.match(headers, /Permissions-Policy:\s*camera=\(self\),\s*microphone=\(\)/);
  assert.match(headers, /\/face-models\/\*/);
  assert.match(headers, /\/assets\/\*/);

  const wranglerToml = fs.readFileSync(path.join(WEBSITE_ROOT, 'wrangler.toml'), 'utf8');
  assert.match(wranglerToml, /pages_build_output_dir\s*=\s*"dist"/);

  const envExample = fs.readFileSync(path.join(WEBSITE_ROOT, '.env.example'), 'utf8');
  assert.match(envExample, /VITE_API_BASE_URL/);
  assert.match(envExample, /VITE_MEDIA_BASE_URL/);

  const envProd = fs.readFileSync(path.join(WEBSITE_ROOT, '.env.production'), 'utf8');
  assert.match(envProd, /VITE_API_BASE_URL=https:\/\//);

  const pkg = JSON.parse(fs.readFileSync(path.join(WEBSITE_ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts['pages:dev']);
  assert.ok(pkg.scripts['pages:deploy']);
  assert.match(pkg.scripts['pages:deploy'], /--branch=main/);
  assert.ok(pkg.scripts.check);

  const html = fs.readFileSync(path.join(WEBSITE_ROOT, 'index.html'), 'utf8');
  assert.match(html, /lang="vi"/);
  assert.match(html, /QA-Gym Admin Portal/);
});

test('Website production build assets preserve Cloudflare Pages files and resolve cloud API/media URLs', () => {
  const distDir = path.join(WEBSITE_ROOT, 'dist');
  assert.ok(fs.existsSync(path.join(distDir, 'index.html')));
  assert.ok(fs.existsSync(path.join(distDir, '_redirects')));
  assert.ok(fs.existsSync(path.join(distDir, '_headers')));
  assert.ok(fs.existsSync(path.join(distDir, 'face-models/tiny_face_detector_model-weights_manifest.json')));

  const distEntryJs = fs
    .readdirSync(path.join(distDir, 'assets'))
    .filter((name) => /^index-.*\.js$/.test(name))
    .map((name) => fs.readFileSync(path.join(distDir, 'assets', name), 'utf8'))
    .join('\n');
  assert.match(distEntryJs, /https:\/\/qa-gym-api\.quocanhs-gym\.workers\.dev/);

  const fakeWindow = { location: { origin: 'https://qa-gym.pages.dev' } };
  const apiMod = loadTsModule(
    'src/services/api.ts',
    [],
    {
      window: fakeWindow,
      require: (id) => {
        if (id === './auth') {
          return {
            apiBaseUrl: 'https://api.qagym.vn',
            adminFetch: async () => {
              throw new Error('not called');
            },
            HttpError: class extends Error {},
          };
        }
        throw new Error(`Unexpected import: ${id}`);
      },
    },
  );
  assert.equal(apiMod.buildApiUrl('/hoivien'), 'https://api.qagym.vn/hoivien');
  assert.equal(apiMod.buildApiUrl('/api/checkin/crowding'), 'https://api.qagym.vn/checkin/crowding');

  const imagesMod = loadTsModule(
    'src/services/images.ts',
    [[/import\.meta\.env\.VITE_MEDIA_BASE_URL/g, '"https://media.qagym.vn"']],
    {
      window: fakeWindow,
      require: (id) => {
        if (id === './api') return { API_BASE_URL: 'https://api.qagym.vn' };
        if (id === './catalog') return { catalogRequest: async () => ({}) };
        throw new Error(`Unexpected import: ${id}`);
      },
    },
  );

  assert.equal(
    imagesMod.resolveBackendImageUrl('/uploads/pt/coach.png'),
    'https://media.qagym.vn/pt/coach.png',
  );
  assert.equal(
    imagesMod.resolveBackendImageUrl('/uploads/pt/coach.png', ''),
    'https://api.qagym.vn/uploads/pt/coach.png',
  );
  assert.equal(
    imagesMod.resolveBackendImageUrl('https://cdn.example.com/pt/coach.webp'),
    'https://cdn.example.com/pt/coach.webp',
  );
});
