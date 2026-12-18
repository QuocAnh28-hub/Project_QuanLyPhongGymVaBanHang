const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadMediaUrl({ apiBase = 'http://192.168.1.10:3000', mediaBaseUrl = '' } = {}) {
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/lib/media-url.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }
  ).outputText;
  const context = {
    exports: {},
    require: (id) => {
      if (id === './account-api') return { baseUrl: apiBase };
      if (id === './env') return { readRuntimeEnv: () => ({ apiUrl: apiBase, mediaBaseUrl, isDev: false }) };
      throw new Error(`Unexpected module: ${id}`);
    },
  };
  vm.runInNewContext(compiled, context);
  return context.exports.resolveMediaUrl;
}

test('media URL preserves external images and resolves backend uploads cleanly for PWA', () => {
  const resolveMediaUrl = loadMediaUrl();
  for (const value of [
    null,
    undefined,
    '',
    ' ',
    'file:///a.jpg',
    'content://a.jpg',
    'C:\\fakepath\\a.jpg',
    '/other/a.jpg',
    '/uploads/../a.jpg',
  ]) {
    assert.equal(resolveMediaUrl(value), null);
  }
  for (const value of ['http://example.com/a.jpg', 'https://example.com/a.png']) {
    assert.equal(resolveMediaUrl(value), value);
  }
  for (const folder of ['members', 'pt', 'products']) {
    assert.equal(
      resolveMediaUrl(`/uploads/${folder}/a.webp`),
      `http://192.168.1.10:3000/uploads/${folder}/a.webp`
    );
  }
  assert.equal(
    resolveMediaUrl('/uploads/products/whey.webp', 'https://media.qagym.vn/'),
    'https://media.qagym.vn/products/whey.webp'
  );

  // Relative /api dev proxy keeps same-origin /uploads path directly
  const resolveDevProxy = loadMediaUrl({ apiBase: '/api', mediaBaseUrl: '' });
  assert.equal(resolveDevProxy('/uploads/pt/coach.png'), '/uploads/pt/coach.png');
});

test('BackendImage falls back cleanly on load error and resets when value changes', () => {
  let failedUri = null;
  const resolveMediaUrl = loadMediaUrl();
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/components/BackendImage.tsx'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
  ).outputText;

  const component = {
    exports: {},
    require(name) {
      if (name === 'react') {
        return {
          useState: () => [failedUri, (value) => { failedUri = value; }],
        };
      }
      if (name === 'react/jsx-runtime') {
        return { jsx: (_type, props) => props, jsxs: (_type, props) => props };
      }
      if (name === '@/lib/media-url') return { resolveMediaUrl };
      throw new Error(name);
    },
  };
  vm.runInNewContext(code, component);

  const BackendImage = component.exports.default;
  const props = { value: '/uploads/members/old.png', fallback: '/icons/fallback.png' };
  const img = BackendImage(props);
  assert.equal(img.src, 'http://192.168.1.10:3000/uploads/members/old.png');
  img.onError();
  assert.equal(BackendImage(props).src, '/icons/fallback.png');
  assert.equal(BackendImage({ ...props, value: null }).src, '/icons/fallback.png');
  assert.equal(
    BackendImage({ ...props, value: '/uploads/members/new.png' }).src,
    'http://192.168.1.10:3000/uploads/members/new.png'
  );
});
