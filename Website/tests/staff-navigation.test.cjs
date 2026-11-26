const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadAuthModule() {
  const source = fs
    .readFileSync(path.join(__dirname, '../src/services/auth.ts'), 'utf8')
    .replace(/import\.meta\.env\.VITE_API_BASE_URL/g, '""');
  const code = ts.transpileModule(source, {
    fileName: 'auth.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const context = { exports: {}, module: { exports: {} }, localStorage: { removeItem() {} }, sessionStorage: { removeItem() {} } };
  vm.runInNewContext(code, context);
  return context.exports;
}

function loadNavigation(authModule) {
  const jsx = (type, props) => ({ type, props });
  const source = fs.readFileSync(path.join(__dirname, '../src/components/Navigation.tsx'), 'utf8');
  const code = ts.transpileModule(source, {
    fileName: 'Navigation.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = {
    exports: {},
    require(name) {
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name === '../services/auth') return authModule;
      throw new Error(`Unexpected import: ${name}`);
    },
  };
  vm.runInNewContext(code, context);
  return context.exports.default;
}

function collectNodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(collectNodes);
  return [tree, ...collectNodes(tree.props?.children)];
}

test('STAFF sees only the five allowed navigation items and lands on Hội viên', () => {
  const auth = loadAuthModule();
  const Navigation = loadNavigation(auth);

  assert.equal(auth.defaultPageForRole('STAFF'), 'Hội viên');
  assert.equal(auth.defaultPageForRole('ADMIN'), 'Dashboard');
  assert.equal(auth.canAccessPage('STAFF', 'Dashboard'), false);
  assert.equal(auth.canAccessPage('STAFF', 'Nhân viên'), false);

  const staffTree = Navigation({
    role: 'STAFF',
    activeItem: 'Hội viên',
    onNavigate() {},
    onLogout() {},
  });
  const staffButtons = collectNodes(staffTree)
    .filter((node) => node.type === 'button' && node.props?.className?.includes('nav-item'))
    .map((node) => node.props.children[1]);

  assert.deepEqual(staffButtons, ['Hội viên', 'Check-In', 'Đơn hàng', 'Kho hàng', 'Hóa đơn']);

  const staffGroups = collectNodes(staffTree)
    .filter((node) => node.type === 'section' && node.props?.className === 'nav-group')
    .map((node) => node.props.children[0].props.children);
  assert.deepEqual(staffGroups, ['Vận hành chính', 'Kinh doanh & thương mại']);

  const adminTree = Navigation({
    role: 'ADMIN',
    activeItem: 'Dashboard',
    onNavigate() {},
    onLogout() {},
  });
  const adminButtons = collectNodes(adminTree)
    .filter((node) => node.type === 'button' && node.props?.className?.includes('nav-item'))
    .map((node) => node.props.children[1]);
  assert.ok(adminButtons.includes('Dashboard'));
  assert.ok(adminButtons.includes('Nhân viên'));
  assert.equal(adminButtons.length, 14);
});
