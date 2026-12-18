const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const MOBILE_ROOT = path.resolve(__dirname, '..');

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full));
    else results.push(full);
  }
  return results;
}

test('Mobile PWA contains zero Expo or React Native dependencies or imports', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'package.json'), 'utf8'));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const dep of Object.keys(allDeps)) {
    assert.ok(
      !dep.startsWith('expo') && !dep.startsWith('@expo/') && !dep.startsWith('react-native'),
      `Unexpected legacy dependency: ${dep}`
    );
  }

  for (const legacyFile of ['app.json', 'eas.json', 'expo-env.d.ts', 'src/app']) {
    assert.equal(
      fs.existsSync(path.join(MOBILE_ROOT, legacyFile)),
      false,
      `Legacy Expo artifact still exists: ${legacyFile}`
    );
  }

  const srcFiles = walkFiles(path.join(MOBILE_ROOT, 'src')).filter((f) => /\.(ts|tsx)$/.test(f));
  assert.ok(srcFiles.length >= 40, 'Expected full set of PWA modules and pages');
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      content,
      /from ['"](expo|expo-|react-native)/,
      `Expo/RN import found in ${path.relative(MOBILE_ROOT, file)}`
    );
    assert.doesNotMatch(
      content,
      /\bwindow\.(alert|confirm|prompt)\b/,
      `Blocking browser dialog found in ${path.relative(MOBILE_ROOT, file)}`
    );
  }
});

test('PWA manifest, HTML head metadata, icons, offline page, and service worker are valid', () => {
  const indexHtml = fs.readFileSync(path.join(MOBILE_ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /<html lang="vi">/);
  assert.match(indexHtml, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(indexHtml, /rel="apple-touch-icon"/);
  assert.match(indexHtml, /sizes="192x192"/);
  assert.match(indexHtml, /name="theme-color" content="#111316"/);

  for (const match of indexHtml.matchAll(/href="(\/[^"]+\.png)"/g)) {
    const rel = match[1].replace(/^\//, '');
    assert.ok(fs.existsSync(path.join(MOBILE_ROOT, 'public', rel)), `Missing head icon: ${rel}`);
  }

  const headersSrc = fs.readFileSync(path.join(MOBILE_ROOT, 'public/_headers'), 'utf8');
  assert.doesNotMatch(headersSrc, /max-age=2592000/);

  const manifest = JSON.parse(
    fs.readFileSync(path.join(MOBILE_ROOT, 'public/manifest.webmanifest'), 'utf8')
  );
  assert.equal(manifest.lang, 'vi');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.icons.length >= 3);

  for (const icon of manifest.icons) {
    const rel = icon.src.replace(/^\//, '');
    const iconPath = path.join(MOBILE_ROOT, 'public', rel);
    assert.ok(fs.existsSync(iconPath), `Missing icon file: ${rel}`);
    const bytes = fs.readFileSync(iconPath);
    assert.equal(bytes[0], 0x89);
    assert.equal(bytes[1], 0x50);
    assert.equal(bytes[2], 0x4e);
    assert.equal(bytes[3], 0x47);
  }

  assert.ok(fs.existsSync(path.join(MOBILE_ROOT, 'public/offline.html')));
  const swSrc = fs.readFileSync(path.join(MOBILE_ROOT, 'public/sw.js'), 'utf8');
  assert.match(swSrc, /\/offline\.html/);
  assert.match(swSrc, /request\.method !== 'GET'/);
  assert.match(swSrc, /pathname\.startsWith\('\/api'\)/);
  assert.match(swSrc, /SKIP_WAITING/);
});

test('ModalDialog uses native top-layer <dialog> and all 29 routes are wired in App.tsx', () => {
  const modalSrc = fs.readFileSync(
    path.join(MOBILE_ROOT, 'src/components/ModalDialog.tsx'),
    'utf8'
  );
  assert.match(modalSrc, /<dialog\b/);
  assert.match(modalSrc, /\.showModal\(\)/);
  assert.match(modalSrc, /returnValue = ''/);
  assert.doesNotMatch(modalSrc, /role="dialog"|aria-modal="true"/);

  const appSrc = fs.readFileSync(path.join(MOBILE_ROOT, 'src/App.tsx'), 'utf8');
  const expectedRoutes = [
    '/login',
    '/register',
    '/forgot-password',
    '/verify-otp',
    '/reset-password',
    '/',
    '/packages',
    '/product',
    '/pt',
    '/profile',
    '/ai-chat',
    '/package-detail',
    '/package-enrollment',
    '/package-resume',
    '/package-payment',
    '/check-in-pass',
    '/check-in-history',
    '/membership-detail',
    '/product-detail',
    '/cart',
    '/checkout',
    '/order-payment',
    '/orders',
    '/pt-detail',
    '/pt-booking',
    '/pt-schedule',
    '/notifications',
    '/transaction-history',
    '/password-change',
  ];
  for (const route of expectedRoutes) {
    assert.ok(appSrc.includes(`path="${route}"`), `Missing route ${route} in App.tsx`);
  }
});

test('getPwaSnapshot returns referentially stable object for React useSyncExternalStore', async () => {
  const listeners = new Map();
  const navigatorObj = {
    userAgent: 'Mozilla/5.0 Chrome/130.0.0.0',
    onLine: true,
  };
  const windowObj = {
    navigator: navigatorObj,
    location: { reload() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
  };
  const src = fs.readFileSync(path.join(MOBILE_ROOT, 'src/lib/pwa.ts'), 'utf8');
  const compiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

  const ctx = {
    exports: {},
    window: windowObj,
    navigator: navigatorObj,
  };
  vm.runInNewContext(compiled, ctx);

  const s1 = ctx.exports.getPwaSnapshot();
  const s2 = ctx.exports.getPwaSnapshot();
  assert.strictEqual(s1, s2);
  assert.equal(s1.canPromptInstall, false);
  assert.equal(s1.online, true);

  let changeCount = 0;
  const unsub = ctx.exports.subscribePwaState(() => {
    changeCount += 1;
  });
  const cleanup = ctx.exports.initPwa();
  assert.strictEqual(ctx.exports.getPwaSnapshot(), s1);

  let prevented = false;
  listeners.get('beforeinstallprompt')({
    preventDefault() {
      prevented = true;
    },
    prompt: async () => {},
    userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
  });
  assert.equal(prevented, true);
  assert.equal(changeCount, 1);

  const s3 = ctx.exports.getPwaSnapshot();
  assert.notStrictEqual(s3, s1);
  assert.strictEqual(ctx.exports.getPwaSnapshot(), s3);
  assert.equal(s3.canPromptInstall, true);

  cleanup();
  unsub();
});
