const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const tick = () => new Promise((resolve) => setImmediate(resolve));

function loadAccountApi({
  fetchImpl,
  initialStore = {},
  envUrl = '',
  isDev = true,
} = {}) {
  const store = { ...initialStore };
  const warnings = [];
  const source = fs.readFileSync(
    path.join(__dirname, '../src/lib/account-api.ts'),
    'utf8'
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

  const context = {
    exports: {},
    AbortController,
    setTimeout,
    clearTimeout,
    console: { ...console, warn: (msg) => warnings.push(msg) },
    fetch: fetchImpl,
    require(id) {
      if (id === './env') {
        return {
          readRuntimeEnv: () => ({ apiUrl: envUrl, mediaBaseUrl: '', isDev }),
        };
      }
      if (id === './local-store') {
        return {
          readLocal: async (key) => (key in store ? store[key] : null),
          writeLocal: async (key, value) => {
            if (value === null) delete store[key];
            else store[key] = value;
          },
        };
      }
      throw new Error(`Unexpected module: ${id}`);
    },
  };
  vm.runInNewContext(compiled, context);
  return { api: context.exports, store, warnings };
}

test('authenticatedFetch clears session tokens and notifies listeners on HTTP 401', async () => {
  let fetchCalls = 0;
  const { api, store } = loadAccountApi({
    initialStore: {
      'qa-gym-api-token-v1': 'secret-jwt',
      'qa-gym-api-token-exp-v1': String(Date.now() + 60000),
    },
    fetchImpl: async (_url, init) => {
      fetchCalls += 1;
      assert.equal(init.headers.Authorization, 'Bearer secret-jwt');
      return { status: fetchCalls === 1 ? 200 : 401, ok: fetchCalls === 1 };
    },
  });

  let unauthorizedCount = 0;
  const unsubscribe = api.subscribeUnauthorized(() => {
    unauthorizedCount += 1;
  });

  const okRes = await api.authenticatedFetch('http://api.local/orders');
  assert.equal(okRes.status, 200);
  assert.equal(unauthorizedCount, 0);
  assert.equal(store['qa-gym-api-token-v1'], 'secret-jwt');

  const expiredRes = await api.authenticatedFetch('http://api.local/orders');
  assert.equal(expiredRes.status, 401);
  assert.equal(unauthorizedCount, 1);
  assert.equal(store['qa-gym-api-token-v1'], undefined);
  assert.equal(store['qa-gym-api-token-exp-v1'], undefined);
  unsubscribe();
});

test('loginAccount preserves backend error messages and wraps network failures', async () => {
  const denied = loadAccountApi({
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      json: async () => ({ message: 'Tài khoản đã bị khóa.' }),
    }),
  });
  await assert.rejects(
    () => denied.api.loginAccount('member@example.com', 'wrong'),
    (err) => err.name === 'LoginApiError' && err.message === 'Tài khoản đã bị khóa.'
  );

  const offline = loadAccountApi({
    fetchImpl: async () => {
      throw new TypeError('Network request failed');
    },
  });
  await assert.rejects(
    () => offline.api.loginAccount('member@example.com', '123456'),
    (err) =>
      err.name === 'LoginApiError' &&
      err.message.includes('Không thể kết nối máy chủ')
  );
});

test('token expiration helpers and Vite PWA baseUrl resolver handle production/dev inputs', () => {
  const { api, warnings } = loadAccountApi({
    fetchImpl: async () => ({ ok: true }),
    envUrl: 'https://api.qagym.vn///',
    isDev: false,
  });
  assert.equal(api.baseUrl, 'https://api.qagym.vn');
  assert.equal(warnings.length, 0);

  const devDefault = loadAccountApi({
    fetchImpl: async () => ({ ok: true }),
    envUrl: '',
    isDev: true,
  });
  assert.equal(devDefault.api.baseUrl, '/api');

  const missingProd = loadAccountApi({
    fetchImpl: async () => ({ ok: true }),
    envUrl: '',
    isDev: false,
  });
  assert.equal(missingProd.warnings.length, 1);

  assert.equal(api.isTokenExpired(1_700_000_000, 1_700_000_001_000), true);
  assert.equal(api.isTokenExpired(Date.now() + 60_000, Date.now()), false);
});

test('resolveMediaUrl supports upload paths with spaces, dots, and gifs cleanly', () => {
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/lib/media-url.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }
  ).outputText;
  const context = {
    exports: {},
    require: (id) => {
      if (id === './account-api') return { baseUrl: 'http://api.test:3000' };
      if (id === './env') return { readRuntimeEnv: () => ({ apiUrl: '', mediaBaseUrl: '', isDev: false }) };
      throw new Error(id);
    },
  };
  vm.runInNewContext(compiled, context);
  const { resolveMediaUrl } = context.exports;

  assert.equal(
    resolveMediaUrl('/uploads/products/whey protein.v2.gif'),
    'http://api.test:3000/uploads/products/whey protein.v2.gif'
  );
  assert.equal(resolveMediaUrl('/uploads/../secret.png'), null);
  assert.equal(resolveMediaUrl('/public/hack.png'), null);
});

test('CheckoutPage clears corrupt JSON draft and still loads checkout preview cleanly', async () => {
  let saved = '{bad-json';
  const effects = [];
  let stateIndex = 0;
  let refIndex = 0;
  const states = [];
  const refs = [];
  const hooks = {
    useState(initial) {
      const i = stateIndex++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
    },
    useRef(initial) {
      const i = refIndex++;
      return (refs[i] ||= { current: initial });
    },
    useCallback: (fn) => fn,
    useEffect: (fn) => { effects.push(fn); },
  };
  const modules = {
    react: hooks,
    'react/jsx-runtime': {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    },
    'react-router-dom': { useNavigate: () => () => {} },
    '@/components/BackendImage': { __esModule: true, default: 'BackendImage' },
    '@/components/ShopCheckoutUi': {
      ShopButton: 'ShopButton',
      ShopField: 'ShopField',
      ShopPage: 'ShopPage',
      ShopRow: 'ShopRow',
    },
    '@/constants/shop-image': { DEFAULT_PRODUCT_IMAGE: 'shaker.jpg' },
    '@/context/AuthContext': { useAuth: () => ({ user: { accountId: 7 } }) },
    '@/hooks/use-page-title': { usePageTitle: () => {} },
    '@/lib/local-store': {
      readLocal: async () => saved,
      writeLocal: async (_k, v) => { saved = v; },
    },
    '@/lib/shop-api': { formatPrice: String, ShopApiError: class extends Error {} },
    '@/lib/checkout-api': {
      checkoutStorageKey: () => 'draft',
      findCheckoutOrder: async () => null,
      getCheckout: async () => ({
        requestKey: 'fresh-key',
        cartVersion: 'v1',
        customer: { HoTen: 'Member', SoDienThoai: '0912345678', DiaChi: 'Q1' },
        items: [],
        subtotal: '0',
        shipping: '0',
      }),
      createShopOrder: async () => ({ DonHangID: 99 }),
    },
  };
  const context = {
    exports: {},
    require: (id) => {
      assert(modules[id], `Missing mock: ${id}`);
      return modules[id];
    },
  };
  vm.runInNewContext(
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, '../src/pages/CheckoutPage.tsx'), 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
    ).outputText,
    context
  );

  const render = () => {
    stateIndex = 0;
    refIndex = 0;
    effects.length = 0;
    return context.exports.default();
  };
  render();
  effects.forEach((fn) => fn());
  await tick();
  render();
  assert.equal(saved, null);
});
