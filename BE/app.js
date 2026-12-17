const path = require('path');
const dotenv = require('dotenv');

if (typeof __dirname === 'string') {
  dotenv.config({ path: path.join(__dirname, '.env') });
}

const express = require('express');
const cors = require('cors');
const db = require('./common/db');
const { getEnvVar } = require('./common/runtime-env');
const { requireAuth } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');

const resolveCorsOrigins = () =>
  String(getEnvVar('CORS_ORIGINS', '*') || '*')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const corsMiddleware = cors((req, callback) => {
  const corsOrigins = resolveCorsOrigins();
  const origin = req.get('Origin');
  if (!origin || corsOrigins.includes('*') || corsOrigins.includes(origin)) {
    return callback(null, {
      origin: true,
      credentials: !corsOrigins.includes('*'),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    });
  }
  const error = new Error(`Origin không được CORS cho phép: ${origin}`);
  error.status = 403;
  return callback(error);
});

app.use(corsMiddleware);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
if (typeof __dirname === 'string') {
  app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
    setHeaders(res) { res.setHeader('X-Content-Type-Options', 'nosniff'); }
  }));
}

app.get('/', (req, res) => {
  res.json({
    message: 'QA-Gym Backend API đang chạy',
    health: '/health'
  });
});

app.get('/health', (req, res) => {
  db.query('SELECT 1 AS ok', (err) => {
    if (err) {
      return res.status(503).json({
        status: 'degraded',
        api: 'ok',
        database: 'error',
        message: getEnvVar('NODE_ENV') !== 'production' ? err.message : 'Database connection error'
      });
    }

    return res.json({
      status: 'ok',
      api: 'ok',
      database: 'ok'
    });
  });
});

const routes = [
  ['/ai-agent', require('./routes/ai-agent.route')],
  ['/auth/admin', require('./routes/admin-auth.route')],
  ['/auth', require('./routes/auth.route').router],
  ['/auth', require('./routes/recovery.route')],
  ['/apdungkhuyenmaidonhang', require('./routes/apdungkhuyenmaidonhang.route')],
  ['/apdungkhuyenmaigoitap', require('./routes/apdungkhuyenmaigoitap.route')],
  ['/apdungkhuyenmaipt', require('./routes/apdungkhuyenmaipt.route')],
  ['/checkin', require('./routes/checkin.route')],
  ['/chitietdonhang', require('./routes/chitietdonhang.route')],
  ['/chitietgiohang', require('./routes/chitietgiohang.route')],
  ['/chitietphieunhap', require('./routes/chitietphieunhap.route')],
  ['/dangkygoitap', require('./routes/dangkygoitap.route')],
  ['/danhmuc', require('./routes/danhmuc.route')],
  ['/donhang', require('./routes/donhang.route')],
  ['/giohang', require('./routes/giohang.route')],
  ['/goitap', require('./routes/goitap.route')],
  ['/hoadon', require('./routes/hoadon.route')],
  ['/hoivien', require('./routes/hoivien.route')],
  ['/kho', require('./routes/kho.route')],
  ['/khuyenmai', require('./routes/khuyenmai.route')],
  ['/lichpt', require('./routes/lichpt.route')],
  ['/maqr', require('./routes/maqr.route')],
  ['/maytap', require('./routes/maytap.route')],
  ['/nhanvien', require('./routes/nhanvien.route')],
  ['/phieunhap', require('./routes/phieunhap.route')],
  ['/pt', require('./routes/pt.route')],
  ['/reports', require('./routes/report.route')],
  ['/sanpham', require('./routes/sanpham.route')],
  ['/taikhoan', require('./routes/taikhoan.route')],
  ['/thanhtoan', require('./routes/thanhtoan.route')],
  ['/thongbao', require('./routes/thongbao.route')],
  ['/thuept', require('./routes/thuept.route')],
];

const adminOnly = new Set([
  '/apdungkhuyenmaidonhang',
  '/apdungkhuyenmaigoitap',
  '/apdungkhuyenmaipt',
  '/chitietgiohang',
  '/danhmuc',
  '/giohang',
  '/khuyenmai',
  '/reports',
  '/taikhoan',
]);
const adminWriteOnly = new Set([
  '/chitietdonhang',
  '/chitietphieunhap',
  '/goitap',
  '/hoadon',
  '/kho',
  '/lichpt',
  '/nhanvien',
  '/pt',
  '/sanpham',
]);
const customerPaths = [
  /^POST \/ai-agent\/chat$/,
  /^GET \/checkin\/crowding$/,
  /^GET \/(?:goitap\/active|pt\/active|lichpt\/available|sanpham|danhmuc)(?:\/|$)/,
  /^(?:GET|PUT) \/hoivien\/account\/\d+$/, /^POST \/taikhoan\/\d+\/change-password$/,
  /^GET \/dangkygoitap\/(?:(?:current|owned|pending)\/account\/\d+|detail\/\d+)$/, /^POST \/dangkygoitap\/(?:register|\d+\/renew)$/,
  /^(?:GET|POST) \/checkin\/(?:token|history\/account\/\d+)$/, /^(?:GET|POST) \/thanhtoan\/(?:history\/account\/\d+|package(?:\/\d+)?|registration\/\d+)$/,
  /^(?:GET|POST) \/thuept\/(?:book|account\/\d+|detail\/\d+|\d+\/cancel)$/, /^(?:GET|POST|PUT) \/thongbao\/(?:account\/\d+(?:\/read-all)?|preferences\/account\/\d+|\d+\/read)$/,
  /^(?:GET|POST|PUT) \/giohang\/account\/\d+\/items$/, /^(?:GET|POST) \/donhang\/(?:checkout\/\d+|account\/\d+\/)/
];
async function authorizeApi(req, res, next) {
  if (req.auth.VaiTro === 'ADMIN') return next();
  if (req.auth.VaiTro === 'STAFF') {
    if (adminOnly.has(req.baseUrl) || (adminWriteOnly.has(req.baseUrl) && req.method !== 'GET')) {
      return res.status(403).json({ message: 'Chỉ Admin được thực hiện thao tác này.' });
    }
    return next();
  }
  const fullPath = req.baseUrl + req.path;
  if (!customerPaths.some(pattern => pattern.test(`${req.method} ${fullPath}`))) return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này.' });
  const pathId = fullPath.match(/(?:account|taikhoan)\/(\d+)/i)?.[1]
    || fullPath.match(/^\/donhang\/checkout\/(\d+)$/)?.[1]
    || (req.baseUrl === '/taikhoan' ? req.path.match(/^\/(\d+)/)?.[1] : null);
  const rawBodyId = req.body?.TaiKhoanID ?? req.body?.accountId;
  const hasBodyId = rawBodyId !== undefined && rawBodyId !== null && String(rawBodyId) !== '';
  if ((pathId && Number(pathId) !== Number(req.auth.TaiKhoanID)) || (hasBodyId && Number(rawBodyId) !== Number(req.auth.TaiKhoanID)))
    return res.status(403).json({ message: 'Không được truy cập dữ liệu của tài khoản khác.' });
  let ownershipSql;
  let resourceId;
  const registration = fullPath.match(/^\/(?:dangkygoitap\/detail|thanhtoan\/registration)\/(\d+)$/)?.[1]
    || fullPath.match(/^\/dangkygoitap\/(\d+)\/renew$/)?.[1]
    || req.body?.DangKyID;
  if (registration) {
    resourceId = Number(registration);
    ownershipSql = 'SELECT 1 FROM dangkygoitap d JOIN hoivien h ON h."HoiVienID" = d."HoiVienID" WHERE d."DangKyID" = $1 AND h."TaiKhoanID" = $2';
  } else if ((resourceId = Number(fullPath.match(/^\/thanhtoan\/package\/(\d+)$/)?.[1]))) {
    ownershipSql = 'SELECT 1 FROM thanhtoan t JOIN hoivien h ON h."HoiVienID" = t."HoiVienID" WHERE t."ThanhToanID" = $1 AND h."TaiKhoanID" = $2';
  } else if ((resourceId = Number(fullPath.match(/^\/thuept\/(?:detail\/)?(\d+)(?:\/cancel)?$/)?.[1]))) {
    ownershipSql = 'SELECT 1 FROM thuept t JOIN hoivien h ON h."HoiVienID" = t."HoiVienID" WHERE t."ThuePTID" = $1 AND h."TaiKhoanID" = $2';
  } else if ((resourceId = Number(fullPath.match(/^\/thongbao\/(\d+)\/read$/)?.[1]))) {
    ownershipSql = 'SELECT 1 FROM thongbao WHERE "ThongBaoID" = $1 AND "TaiKhoanID" = $2';
  }
  if (ownershipSql) {
    const [rows] = await db.promise().query(ownershipSql, [resourceId, req.auth.TaiKhoanID]);
    if (!rows.length) return res.status(403).json({ message: 'Không được truy cập dữ liệu của tài khoản khác.' });
  }
  next();
}
function protectApi(req, res, next) {
  if (req.baseUrl === '/maytap' && req.method === 'GET' && req.path === '/active') return next();
  if (req.baseUrl === '/taikhoan' && req.method === 'POST' && req.path === '/register') return next();
  requireAuth(req, res, error => error ? next(error) : Promise.resolve(authorizeApi(req, res, next)).catch(next));
}
routes.forEach(([basePath, route]) => {
  app.use(basePath, basePath.startsWith('/auth') ? route : [protectApi, route]);
});

app.use((req, res) => {
  res.status(404).json({
    message: 'Không tìm thấy API',
    method: req.method,
    path: req.originalUrl
  });
});

// Error handler cuối cùng: bắt lỗi JSON, CORS và lỗi middleware/route chưa xử lý.
app.use((err, req, res, next) => {
  console.error('❌ Backend error:', err);

  if (res.headersSent) {
    return next(err);
  }

  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  const isProd = getEnvVar('NODE_ENV') === 'production';
  const safeMessage = status === 400
    ? 'Dữ liệu JSON không hợp lệ'
    : (status >= 500 && isProd
      ? 'Lỗi máy chủ'
      : (err.message || 'Lỗi máy chủ'));

  return res.status(status).json({
    message: safeMessage,
    ...(!isProd && { error: err.message })
  });
});

let server;

if (require.main === module) {
  const CheckinModel = require('./models/checkin.model');
  const DangkygoitapModel = require('./models/dangkygoitap.model');
  const runScheduledMaintenance = () => {
    CheckinModel.closeStalePreviousDays(() => {});
    DangkygoitapModel.expireElapsedSubscriptions(() => {});
  };
  runScheduledMaintenance();
  const staleCheckInTimer = setInterval(runScheduledMaintenance, 60 * 1000);
  staleCheckInTimer.unref();

  server = app.listen(PORT, HOST, () => {
    console.log(`🚀 QA-Gym API: http://${HOST}:${PORT}`);
    console.log(`🩺 Health check: http://localhost:${PORT}/health`);
  });

  const shutdown = (signal) => {
    clearInterval(staleCheckInTimer);
    console.log(`\n${signal} - đang đóng backend...`);
    server.close(() => {
      db.end(() => {
        console.log('✅ Đã đóng HTTP server và PostgreSQL pool.');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = app;
