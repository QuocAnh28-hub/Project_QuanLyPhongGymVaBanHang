const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function loadAuthWithFetch({ local = {}, session = {}, fetchFn }) {
  const source = fs
    .readFileSync(path.join(__dirname, '../src/services/auth.ts'), 'utf8')
    .replace(/import\.meta\.env\.VITE_API_BASE_URL/g, '""');
  const code = ts.transpileModule(source, {
    fileName: 'auth.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const localStorage = makeStorage(local);
  const sessionStorage = makeStorage(session);
  const context = {
    exports: {},
    module: { exports: {} },
    localStorage,
    sessionStorage,
    fetch: fetchFn,
    AbortSignal,
    Event: class { constructor(t) { this.type = t; } },
    window: { dispatchEvent() {} },
  };
  vm.runInNewContext(code, context);
  return { ...context.exports, localStorage, sessionStorage };
}

test('auth.ts preserves valid stored session across transient 502 errors and clears on 401/corrupt JSON', async () => {
  const saved = JSON.stringify({
    token: 'tok-123',
    expiresAt: Date.now() + 60_000,
    account: { TaiKhoanID: 1, Email: 'admin@test.local', VaiTro: 'ADMIN' },
  });

  const transientAuth = loadAuthWithFetch({
    local: { 'qa-admin-session': saved },
    fetchFn: async () => ({
      status: 502,
      ok: false,
      async json() { return { message: 'Bad Gateway' }; },
    }),
  });
  const restored = await transientAuth.restoreSession();
  assert.equal(restored?.token, 'tok-123');
  assert.ok(transientAuth.localStorage.getItem('qa-admin-session'));

  const rejectedAuth = loadAuthWithFetch({
    local: { 'qa-admin-session': saved },
    fetchFn: async () => ({
      status: 401,
      ok: false,
      async json() { return { message: 'Expired' }; },
    }),
  });
  assert.equal(await rejectedAuth.restoreSession(), null);
  assert.equal(rejectedAuth.localStorage.getItem('qa-admin-session'), null);

  const corruptAuth = loadAuthWithFetch({
    local: { 'qa-admin-session': '{bad json' },
    fetchFn: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(corruptAuth.readStoredSession(), null);
  assert.equal(corruptAuth.localStorage.getItem('qa-admin-session'), null);
});

test('searchText normalizes Vietnamese uppercase Đ and diacritics cleanly', () => {
  const source = fs
    .readFileSync(path.join(__dirname, '../src/services/catalog.ts'), 'utf8')
    .replace(/import\.meta\.env\.VITE_API_BASE_URL/g, '""');
  const code = ts.transpileModule(source, {
    fileName: 'catalog.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const context = {
    exports: {},
    module: { exports: {} },
    require: (id) => {
      if (id === './api') return { apiRequest: async () => null };
      if (id === './images') return { isImagePath: () => true };
      throw new Error(`Unexpected import ${id}`);
    },
  };
  vm.runInNewContext(code, context);
  const { searchText } = context.exports;
  assert.equal(searchText('Đỗ Minh Huy'), 'do minh huy');
  assert.ok(searchText('Đặng Quốc Anh').includes(searchText('ĐẶNG')));
  assert.ok(searchText('Đặng Quốc Anh').includes(searchText('dang')));
});

test('orders.deliveryPayload distinguishes PICKUP vs DELIVERY address requirements', () => {
  const source = fs
    .readFileSync(path.join(__dirname, '../src/services/orders.ts'), 'utf8')
    .replace(/import\.meta\.env\.VITE_API_BASE_URL/g, '""');
  const code = ts.transpileModule(source, {
    fileName: 'orders.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const context = {
    exports: {},
    module: { exports: {} },
    require: () => ({}),
  };
  vm.runInNewContext(code, context);
  const { deliveryPayload } = context.exports;

  const emptyAddr = new FormData();
  emptyAddr.set('address', '');
  emptyAddr.set('note', 'Ghi chu pickup');

  assert.deepEqual(JSON.parse(JSON.stringify(deliveryPayload(emptyAddr, 'PICKUP'))), {
    DiaChiGiaoHang: null,
    GhiChu: 'Ghi chu pickup',
  });
  assert.throws(() => deliveryPayload(emptyAddr, 'DELIVERY'), /địa chỉ giao hàng/);
});

test('images.ts accepts Cloud CDN URLs on upload and maps legacy /uploads paths to VITE_MEDIA_BASE_URL', async () => {
  const source = fs
    .readFileSync(path.join(__dirname, '../src/services/images.ts'), 'utf8')
    .replace(/import\.meta\.env\.VITE_MEDIA_BASE_URL/g, '""');
  const code = ts.transpileModule(source, {
    fileName: 'images.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

  let uploadedUrl = 'https://media.qagym.vn/products/item-1.webp';
  const context = {
    exports: {},
    module: { exports: {} },
    URL,
    FormData,
    window: { location: { origin: 'https://qa-gym.pages.dev' } },
    require: (id) => {
      if (id === './api') return { API_BASE_URL: '/api' };
      if (id === './catalog') {
        return {
          catalogRequest: async () => ({ path: uploadedUrl, url: uploadedUrl }),
        };
      }
      throw new Error(`Unexpected import ${id}`);
    },
  };
  vm.runInNewContext(code, context);
  const { isImagePath, resolveBackendImageUrl, uploadImage } = context.exports;

  assert.equal(isImagePath('https://media.qagym.vn/products/item-1.webp'), true);
  assert.equal(isImagePath('/uploads/products/item-1.webp'), true);
  assert.equal(
    resolveBackendImageUrl('/uploads/pt/coach.jpg', 'https://media.qagym.vn'),
    'https://media.qagym.vn/pt/coach.jpg',
  );
  assert.equal(
    resolveBackendImageUrl('https://cdn.example.com/pt/coach.jpg', 'https://media.qagym.vn'),
    'https://cdn.example.com/pt/coach.jpg',
  );

  const file = { type: 'image/webp', size: 1024 };
  assert.equal(await uploadImage('sanpham/upload-image', file), 'https://media.qagym.vn/products/item-1.webp');

  uploadedUrl = '/uploads/products/local.webp';
  assert.equal(await uploadImage('sanpham/upload-image', file), '/uploads/products/local.webp');
});
