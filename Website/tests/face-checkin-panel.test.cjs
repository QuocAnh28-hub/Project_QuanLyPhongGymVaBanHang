const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function createPanelHarness({ failPut = false } = {}) {
  const states = [];
  const refs = [];
  const effectCallbacks = [];
  let stateCursor = 0;
  let refCursor = 0;
  let serverSettings = {
    ConfigID: 1,
    FaceMode: 'OFF',
    QrEnabled: true,
    SimilarityThreshold: 59,
    DistanceThreshold: 0.55,
    AutoCapture: true,
    RequiredStableHits: 2,
    CooldownSeconds: 5,
    UpdatedAt: '2026-12-19T01:10:00.000Z',
  };
  const putPayloads = [];

  const jsx = (type, props) => ({ type, props });
  const context = {
    exports: {},
    Date,
    Error,
    localStorage: {
      getItem: () => null,
      setItem: () => {},
    },
    window: { setTimeout() { return 1; }, clearTimeout() {} },
    require(name) {
      if (name === 'react') {
        return {
          useState(initial) {
            const idx = stateCursor++;
            if (!(idx in states)) {
              states[idx] = typeof initial === 'function' ? initial() : initial;
            }
            return [
              states[idx],
              (val) => {
                states[idx] = typeof val === 'function' ? val(states[idx]) : val;
              },
            ];
          },
          useRef(initial) {
            const idx = refCursor++;
            if (!(idx in refs)) refs[idx] = { current: initial };
            return refs[idx];
          },
          useCallback: (fn) => fn,
          useMemo: (fn) => fn(),
          useEffect(fn) {
            effectCallbacks.push(fn);
          },
          createElement: jsx,
        };
      }
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
      if (name === './FaceCheckInPanel.css') return {};
      if (name === '../services/images') return { resolveBackendImageUrl: () => '' };
      if (name === '../services/checkins') {
        return { confirmCheckIn: async () => ({}), previewCheckIn: async () => ({}) };
      }
      if (name === '../services/members') {
        return { formatDate: (v) => String(v || '—'), statusLabel: (v) => String(v || '') };
      }
      if (name === '../services/face-recognition') {
        return {
          detectLiveFaces: async () => [],
          extractFaceDescriptor: async () => null,
          extractFaceFromImageUrl: async () => null,
          loadFaceModels: async () => {},
        };
      }
      if (name === '../services/face-checkins') {
        return {
          async getFaceOverview() {
            return {
              settings: { ...serverSettings },
              stats: { totalActiveMembers: 223, membersWithAvatar: 100, enrolledCount: 77 },
              recentLogs: [],
            };
          },
          async getFaceMembers() {
            return [];
          },
          async updateFaceSettings(payload) {
            putPayloads.push(payload);
            if (failPut) throw new Error('Lỗi lưu cấu hình');
            serverSettings = { ...serverSettings, ...payload };
            return {
              message: 'Đã lưu cài đặt nhận diện khuôn mặt.',
              settings: { ...serverSettings },
            };
          },
          enrollMemberFace: async () => ({}),
          fetchMemberAvatarBlobUrl: async () => null,
          recognizeFace: async () => ({}),
          removeMemberFace: async () => ({}),
          confirmFaceCheckIn: async () => ({}),
        };
      }
      throw new Error(`Unexpected import: ${name}`);
    },
  };

  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/components/FaceCheckInPanel.tsx'), 'utf8'),
    {
      fileName: 'FaceCheckInPanel.tsx',
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }
  ).outputText;
  vm.runInNewContext(code, context);

  const render = () => {
    stateCursor = 0;
    refCursor = 0;
    effectCallbacks.length = 0;
    return context.exports.default({ onCheckInSuccess: () => {}, onSummaryChange: () => {} });
  };

  const mount = async () => {
    render();
    // Run only mount load effect (2nd effect: [0] updates refs, [1] loads overview)
    if (effectCallbacks[1]) effectCallbacks[1]();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    return render();
  };

  return { render, mount, putPayloads, getSettings: () => serverSettings };
}

function collectNodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(collectNodes);
  return [tree, ...collectNodes(tree.props?.children)];
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return textOf(node.props?.children);
}

const flush = () => new Promise((r) => setImmediate(r)).then(() => new Promise((r) => setImmediate(r)));

test('Bật Camera opens live camera without showing saved-settings notice', async () => {
  const harness = createPanelHarness();
  let tree = await harness.mount();
  let all = collectNodes(tree);

  const toggleBtn = all.find((n) => n.type === 'button' && textOf(n) === 'Bật Camera');
  assert.ok(toggleBtn);
  assert.ok(!all.some((n) => n.props?.className === 'face-notice'));

  await toggleBtn.props.onClick();
  await flush();
  tree = harness.render();
  all = collectNodes(tree);

  assert.equal(harness.putPayloads.length, 1);
  assert.equal(harness.putPayloads[0].FaceMode, 'FACE_AUTO');
  assert.equal(harness.getSettings().FaceMode, 'FACE_AUTO');
  assert.ok(all.some((n) => n.type === 'button' && textOf(n) === 'Tắt Camera'));
  assert.ok(all.some((n) => n.props?.className === 'face-monitor-grid'));
  assert.ok(!all.some((n) => n.props?.className === 'face-notice' && textOf(n).includes('Đã lưu')));

  // Explicit settings button still shows "Đã lưu cài đặt nhận diện khuôn mặt."
  const settingsBtn = all.find((n) => n.type === 'button' && textOf(n).includes('Cài đặt & Dữ liệu mặt'));
  assert.ok(settingsBtn);
  settingsBtn.props.onClick();
  tree = harness.render();
  all = collectNodes(tree);

  const saveBtn = all.find((n) => n.type === 'button' && textOf(n) === 'Lưu cài đặt');
  assert.ok(saveBtn);
  await saveBtn.props.onClick();
  await flush();
  tree = harness.render();
  all = collectNodes(tree);

  const noticeEl = all.find((n) => n.props?.className === 'face-notice');
  assert.ok(noticeEl);
  assert.match(textOf(noticeEl), /Đã lưu cài đặt nhận diện khuôn mặt/);
});

test('Bật Camera reverts cleanly and surfaces error if settings API fails', async () => {
  const harness = createPanelHarness({ failPut: true });
  let tree = await harness.mount();
  let all = collectNodes(tree);

  const toggleBtn = all.find((n) => n.type === 'button' && textOf(n) === 'Bật Camera');
  await toggleBtn.props.onClick();
  await flush();
  tree = harness.render();
  all = collectNodes(tree);

  assert.ok(all.some((n) => n.type === 'button' && textOf(n) === 'Bật Camera'));
  assert.ok(!all.some((n) => n.props?.className === 'face-monitor-grid'));
  const errEl = all.find((n) => n.props?.className === 'face-error');
  assert.ok(errEl);
  assert.match(textOf(errEl), /Lỗi lưu cấu hình/);
});
