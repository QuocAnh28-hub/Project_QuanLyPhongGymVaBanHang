const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const tick = () => new Promise((resolve) => setImmediate(resolve));

function renderPackagePayment(detailResponse) {
  let stateIndex = 0;
  let tree;
  const states = [];
  const effects = [];

  const hooks = {
    useState(initial) {
      const i = stateIndex++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [
        states[i],
        (value) => {
          states[i] = typeof value === 'function' ? value(states[i]) : value;
        },
      ];
    },
    useEffect(fn) {
      effects.push(fn);
    },
  };

  const modules = {
    react: hooks,
    'react/jsx-runtime': {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    },
    'react-router-dom': {
      useNavigate: () => () => {},
      useSearchParams: () => [new URLSearchParams('paymentId=88')],
    },
    '@/components/AppIcon': { AppIcon: 'AppIcon' },
    '@/components/QrCodeView': { QrCodeView: 'QrCodeView' },
    '@/components/ShopCheckoutUi': { ShopRow: 'ShopRow' },
    '@/components/SubPageHeader': { SubPageHeader: 'SubPageHeader' },
    '@/components/UiFeedback': { useUiFeedback: () => ({ alert: async () => {} }) },
    '@/constants/theme': {
      AuthColors: {
        lime: '#c3f400',
        text: '#fff',
        muted: '#999',
        error: '#f88',
        surface: '#111',
        surfaceHigh: '#222',
        surfaceLowest: '#000',
      },
    },
    '@/hooks/use-page-title': { usePageTitle: () => {} },
    '@/lib/clipboard': { copyToClipboard: async () => true },
    '@/lib/package-logic': { formatVND: (n) => `${n}đ` },
    '@/lib/payment-api': {
      backendPaymentMethodNames: {
        CHUYEN_KHOAN: 'Chuyển khoản',
        TIEN_MAT: 'Tại quầy',
        THE: 'Thẻ',
      },
      getPackagePaymentDetail: async () => detailResponse,
    },
  };

  const context = {
    exports: {},
    require(id) {
      assert(modules[id], `Missing mock: ${id}`);
      return modules[id];
    },
  };

  const source = fs.readFileSync(
    path.join(__dirname, '../src/pages/PackagePaymentPage.tsx'),
    'utf8'
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;

  vm.runInNewContext(compiled, context);

  const render = () => {
    stateIndex = 0;
    effects.length = 0;
    tree = context.exports.default();
    return tree;
  };
  const all = (node) =>
    node && typeof node === 'object'
      ? [
          node,
          ...(Array.isArray(node.props?.children)
            ? node.props.children
            : [node.props?.children]
          ).flatMap(all),
        ]
      : [];

  return {
    render,
    runEffects: () => effects.forEach((fn) => fn()),
    nodes: () => all(tree),
  };
}

test('PackagePaymentPage renders QrCodeView when server provides transfer payload', async () => {
  const screen = renderPackagePayment({
    ThanhToanID: 88,
    DangKyID: 19,
    HoiVienID: 5,
    GoiTapID: 2,
    GoiTapThoiHanID: 4,
    TenGoi: 'Diamond Pass',
    SoThang: 3,
    ThangTang: 1,
    NgayBatDau: '2026-12-05',
    NgayKetThuc: '2027-04-05',
    GiaThanhToan: 950000,
    SoTien: 950000,
    PhuongThucThanhToan: 'CHUYEN_KHOAN',
    TrangThaiThanhToan: 'PENDING',
    TrangThaiDangKy: 'PENDING',
    ActivationMode: 'QUEUE_AFTER_CURRENT',
    transfer: {
      bankBin: '970407',
      accountNo: '19036000000001',
      accountName: 'QA GYM CENTER',
      amount: '950000',
      content: 'QAGYM TT88',
      qrPayload: '000201010212...6304ABCD',
    },
  });

  screen.render();
  screen.runEffects();
  await tick();
  screen.render();

  const qrNode = screen.nodes().find((n) => n.type === 'QrCodeView');
  assert.ok(qrNode, 'Expected QrCodeView component');
  assert.equal(qrNode.props.value, '000201010212...6304ABCD');
  assert.ok(screen.nodes().some((n) => n.props?.children === '19036000000001'));
});

test('PackagePaymentPage hides QrCodeView and warns if bank transfer config is missing', async () => {
  const screen = renderPackagePayment({
    ThanhToanID: 88,
    DangKyID: 19,
    HoiVienID: 5,
    GoiTapID: 2,
    GoiTapThoiHanID: 4,
    TenGoi: 'Diamond Pass',
    SoThang: 3,
    ThangTang: 0,
    NgayBatDau: '2026-12-05',
    NgayKetThuc: '2027-03-05',
    GiaThanhToan: 950000,
    SoTien: 950000,
    PhuongThucThanhToan: 'CHUYEN_KHOAN',
    TrangThaiThanhToan: 'PENDING',
    TrangThaiDangKy: 'PENDING',
    ActivationMode: 'QUEUE_AFTER_CURRENT',
    transfer: null,
  });

  screen.render();
  screen.runEffects();
  await tick();
  screen.render();

  assert.equal(
    screen.nodes().some((n) => n.type === 'QrCodeView'),
    false
  );
  assert.ok(
    screen.nodes().some(
      (n) =>
        typeof n.props?.children === 'string' &&
        n.props.children.includes('Chưa cấu hình tài khoản ngân hàng nhận tiền')
    )
  );
});
