const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function screen() {
  const cells = [];
  let cursor = 0, refreshes = 0, failRefresh = false;
  let decrementCalls = 0;
  let exitsToday = 0;
  const rows = [7, 9].map((CheckInID) => ({
    CheckInID,
    HoiVienID: 8,
    HoTen: 'Test Member',
    SoDienThoai: '0912345678',
    AnhDaiDien: '/uploads/members/avatar.png',
    ThoiGianDaTap: 3600,
    ThoiGianCheckIn: '2026-10-07 10:00:00',
    ThoiGianCheckOut: null,
    TrangThai: 'CHECKED_IN',
  }));
  const jsx = (_type, props) => ({ type: _type, props });
  const context = {
    exports: {},
    Date,
    Blob,
    URL,
    window: { setInterval() {}, clearInterval() {} },
    require(name) {
      if (name === 'react') {
        return {
          useState(initial) {
            const index = cursor++;
            if (!(index in cells)) cells[index] = initial;
            return [
              cells[index],
              (value) => {
                cells[index] = typeof value === 'function' ? value(cells[index]) : value;
              },
            ];
          },
          useRef(initial) {
            const index = cursor++;
            if (!(index in cells)) cells[index] = { current: initial };
            return cells[index];
          },
          useEffect() {},
          useMemo: (fn) => fn(),
          createElement: jsx,
        };
      }
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name.endsWith('/AdminLayout')) return { MetricCard: 'MetricCard' };
      if (name.endsWith('/PersonAvatar')) return { default: 'PersonAvatar' };
      if (name.endsWith('/FaceCheckInPanel')) return { default: 'FaceCheckInPanel' };
      if (name.endsWith('/checkin-search')) {
        return { matchesCheckIn: () => true };
      }
      if (name.endsWith('/checkins')) {
        return {
          async getTodayCheckIns() {
            refreshes++;
            if (failRefresh) throw new Error('Refresh unavailable');
            return {
              rows: structuredClone(rows),
              metrics: {
                total: rows.length,
                present: rows.length,
                checkedOut: 0,
              },
            };
          },
          async getTodayOccupancy() {
            return {
              total: rows.length,
              present: Math.max(0, rows.length - exitsToday),
              checkedOut: exitsToday,
              exitsToday,
            };
          },
          async checkoutOneGuest() {
            decrementCalls++;
            exitsToday += 1;
            return {
              message: 'Đã giảm 1 khách đang trong phòng.',
              data: {
                metrics: {
                  total: rows.length,
                  present: Math.max(0, rows.length - exitsToday),
                  checkedOut: exitsToday,
                  exitsToday,
                },
              },
            };
          },
        };
      }
      if (name === '../services/members') {
        return {
          exportCsv() {},
          formatDate: (v) => String(v || '—'),
          memberCode: (id) => `HV${String(id).padStart(5, '0')}`,
          statusLabel: (v) => (v === 'CHECKED_IN' ? 'Đang tập' : String(v || '')),
        };
      }
      throw new Error(name);
    },
  };
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/pages/CheckInLivePage.tsx'), 'utf8'),
    {
      fileName: 'CheckInLivePage.tsx',
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }
  ).outputText;
  vm.runInNewContext(code, context);
  return {
    render() {
      cursor = 0;
      return context.exports.default();
    },
    rows,
    get decrementCalls() {
      return decrementCalls;
    },
    get refreshes() {
      return refreshes;
    },
    failRefresh() {
      failRefresh = true;
    },
  };
}

function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}

const button = (tree, text) =>
  nodes(tree).find((node) => node.type === 'button' && node.props.children === text);
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('decrement adjusts present count only and leaves every member row CHECKED_IN', async () => {
  const page = screen();
  button(page.render(), '↻ LÀM MỚI').props.onClick();
  await flush();
  let tree = page.render();

  assert.equal(
    nodes(tree).filter((node) => node.type === 'button' && node.props.children === 'CHECK-OUT').length,
    0
  );

  const minusBtn = button(tree, '− 1 Khách ra');
  assert.ok(minusBtn);
  assert.equal(nodes(tree).find((node) => node.props?.label === 'ĐANG TRONG PHÒNG').props.value, '2');

  minusBtn.props.onClick();
  await flush();
  assert.equal(page.decrementCalls, 1);
  assert.equal(page.refreshes, 2);

  tree = page.render();
  assert.equal(nodes(tree).find((node) => node.props?.label === 'ĐANG TRONG PHÒNG').props.value, '1');
  assert.equal(nodes(tree).find((node) => node.props?.label === 'ĐÃ RỜI PHÒNG').props.value, '1');
  assert.equal(page.rows.every((row) => row.TrangThai === 'CHECKED_IN'), true);
  assert.equal(nodes(tree).filter((node) => node.type === 'article').length, 2);
});

test('decrement updates count immediately even if refresh fails', async () => {
  const page = screen();
  button(page.render(), '↻ LÀM MỚI').props.onClick();
  await flush();
  page.failRefresh();
  button(page.render(), '− 1 Khách ra').props.onClick();
  await flush();
  const tree = page.render();
  assert.equal(nodes(tree).find((node) => node.props?.label === 'ĐANG TRONG PHÒNG').props.value, '1');
  assert.equal(nodes(tree).find((node) => node.props?.label === 'ĐÃ RỜI PHÒNG').props.value, '1');
});
