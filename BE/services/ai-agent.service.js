const { GoogleGenAI, Type, createPartFromFunctionResponse } = require("@google/genai");
const db = require("../common/db");
const { getEnvVar } = require("../common/runtime-env");
const conversationMemory = require("./conversation-memory.service");
const aiFallbackEngine = require("./ai-fallback-engine.service");

const INVALID_MODELS = new Set(["gemini-3.8-flash", "undefined", "null"]);
const DEFAULT_MODEL = "gemini-2.5-flash";
const FALLBACK_MODEL = "gemini-2.5-flash-lite";
const GEMINI_TIMEOUT_MS = 20000;
const MAX_TOOL_ROUNDS = 5;

function resolvePrimaryModel() {
  const configured = String(getEnvVar("GEMINI_MODEL", "")).trim();
  if (!configured || INVALID_MODELS.has(configured)) {
    return DEFAULT_MODEL;
  }
  return configured;
}

let defaultAiClient = null;
let cachedAiKey = "";
function getAiClient() {
  const apiKey = String(getEnvVar("GEMINI_API_KEY", "")).trim();
  if (!apiKey) return null;
  const useVertex = getEnvVar("GEMINI_USE_VERTEXAI", "") === "true" || apiKey.startsWith("AQ.");
  const cacheToken = `${useVertex ? "v" : "g"}:${apiKey}`;
  if (!defaultAiClient || cachedAiKey !== cacheToken) {
    cachedAiKey = cacheToken;
    defaultAiClient = useVertex
      ? new GoogleGenAI({ vertexai: true, apiKey })
      : new GoogleGenAI({ apiKey });
  }
  return defaultAiClient;
}

function normalizeVietnamese(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatMoney(value) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(value) || 0)} đ`;
}

const STATUS_LABELS = {
  ACTIVE: "Đang hoạt động",
  INACTIVE: "Ngừng hoạt động",
  PENDING: "Chờ xử lý / chờ thanh toán",
  CONFIRMED: "Đã xác nhận",
  PROCESSING: "Đang xử lý",
  COMPLETED: "Hoàn thành",
  SUCCESS: "Thành công",
  FAILED: "Thất bại",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn",
  CHECKED_IN: "Đang tập tại phòng",
  CHECKED_OUT: "Đã check-out",
  AVAILABLE: "Còn trống",
  BOOKED: "Đã đặt",
};

const PAYMENT_METHOD_LABELS = {
  TIEN_MAT: "Tiền mặt",
  CHUYEN_KHOAN: "Chuyển khoản",
  THE: "Thẻ",
};

function formatStatus(value) {
  return STATUS_LABELS[value] || value || "Chưa cập nhật";
}

function formatPaymentMethod(value) {
  return PAYMENT_METHOD_LABELS[value] || value || "Chưa cập nhật";
}

function formatPlainText(raw) {
  return String(raw || "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Khai báo các công cụ cho Gemini Function Calling.
const functionDeclarations = [
  {
    name: "getMyProfile",
    description:
      "Lấy hồ sơ hội viên đang đăng nhập (họ tên, chiều cao, cân nặng, mục tiêu thể hình, trạng thái) để cá nhân hóa tư vấn tập luyện, PT hoặc gói tập.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getActivePackages",
    description:
      "Lấy toàn bộ danh sách gói tập Gym đang mở bán kèm các mức thời hạn (số tháng, tháng tặng, giá gốc, giá bán) và danh sách quyền lợi chi tiết của từng gói. Dùng khi tư vấn chọn gói, so sánh giá/thời hạn hoặc hỏi quyền lợi gói tập.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getMyMembership",
    description:
      "Tra cứu lịch sử đăng ký gói tập cá nhân của chính tài khoản đang đăng nhập (tên gói, ngày bắt đầu, ngày kết thúc, số ngày còn lại, trạng thái đăng ký và thanh toán). BẮT BUỘC dùng khi khách hỏi gói tập của họ.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getMyCheckinHistory",
    description:
      "Lấy 10 lần check-in / ra vào phòng tập gần nhất của tài khoản đang đăng nhập.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getGymCrowding",
    description:
      "Xem số người đang có mặt tại phòng tập hôm nay và thống kê các khung giờ cao điểm / ít đông trong 28 ngày qua.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getActiveEquipment",
    description:
      "Tra cứu danh sách máy tập và thiết bị đang hoạt động tại QA-Gym (nhóm Cardio/Strength/Multi, nhóm cơ tác động, số lượng, vị trí).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        keyword: {
          type: Type.STRING,
          description: "Từ khóa tên máy, nhóm cơ hoặc vị trí cần tìm (để trống nếu xem tất cả).",
        },
        group: {
          type: Type.STRING,
          description: "Lọc theo nhóm máy: CARDIO, STRENGTH hoặc MULTI (bỏ trống nếu lấy tất cả).",
        },
      },
    },
  },
  {
    name: "getActiveTrainers",
    description:
      "Lấy danh sách Huấn luyện viên (PT) đang hoạt động kèm chuyên môn, kinh nghiệm, giá thuê/buổi và các ca trống sắp tới.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        keyword: {
          type: Type.STRING,
          description: "Tên PT hoặc chuyên môn cần tìm (vd: giảm mỡ, tăng cơ, boxing).",
        },
      },
    },
  },
  {
    name: "getMyPtBookings",
    description:
      "Tra cứu các buổi lịch thuê PT đã đặt của chính tài khoản đang đăng nhập.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getActiveProducts",
    description:
      "Tìm kiếm sản phẩm, thực phẩm bổ sung, đồ uống và phụ kiện tập luyện đang bán tại cửa hàng QA-Gym.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        keyword: {
          type: Type.STRING,
          description: "Tên sản phẩm, danh mục hoặc từ khóa cần tìm (bỏ trống nếu xem chung).",
        },
      },
    },
  },
  {
    name: "getMyOrders",
    description:
      "Tra cứu các đơn hàng cửa hàng đã đặt của chính tài khoản đang đăng nhập (mã đơn, ngày đặt, tổng tiền, trạng thái đơn & thanh toán, sản phẩm).",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "getActivePromotions",
    description:
      "Lấy danh sách mã khuyến mãi / voucher đang còn hiệu lực tại QA-Gym kèm mức giảm và điều kiện áp dụng.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

// ======================== TRUY VẤN DỮ LIỆU THỰC TỪ POSTGRESQL ========================

const VN_TODAY = `(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;

async function getMyProfile(accountId) {
  const [rows] = await db.promise().query(
    `SELECT
       hv."HoiVienID",
       hv."HoTen",
       hv."GioiTinh",
       hv."ChieuCao",
       hv."CanNang",
       hv."MucTieuTheHinh",
       hv."TrangThai",
       TO_CHAR(hv."NgayDangKy" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') AS "NgayDangKy"
     FROM hoivien hv
     WHERE hv."TaiKhoanID" = $1
     LIMIT 1`,
    [accountId],
  );
  return rows[0] || null;
}

async function getActivePackages() {
  const q = db.promise();
  const [[packages], [durations], [privileges]] = await Promise.all([
    q.query(
      `SELECT "GoiTapID", "TenGoi", "MoTa", "ThoiHan", "Gia"
       FROM goitap
       WHERE "TrangThai" = 'ACTIVE'
       ORDER BY "Gia" ASC, "GoiTapID" ASC`,
    ),
    q.query(
      `SELECT "GoiTapThoiHanID", "GoiTapID", "SoThang", "ThangTang", "GiaGoc", "GiaBan"
       FROM goitapthoihan
       WHERE "TrangThai" = 'ACTIVE'
       ORDER BY "SoThang" ASC, "GoiTapThoiHanID" ASC`,
    ),
    q.query(
      `SELECT "GoiTapID", "TenQuyenLoi", "MoTa"
       FROM quyenloigoitap
       WHERE "TrangThai" = 'ACTIVE'
       ORDER BY "ThuTu" ASC, "QuyenLoiID" ASC`,
    ),
  ]);

  return packages.map((pkg) => {
    const pkgDurations = durations
      .filter((d) => Number(d.GoiTapID) === Number(pkg.GoiTapID))
      .map((d) => ({
        SoThang: Number(d.SoThang || 0),
        ThangTang: Number(d.ThangTang || 0),
        TongThang: Number(d.SoThang || 0) + Number(d.ThangTang || 0),
        GiaGoc: Number(d.GiaGoc ?? d.GiaBan ?? 0),
        GiaBan: Number(d.GiaBan ?? pkg.Gia ?? 0),
      }));

    const pkgPrivRows = privileges.filter((p) => Number(p.GoiTapID) === Number(pkg.GoiTapID));
    const pkgPrivileges = pkgPrivRows.map((p) =>
      p.MoTa ? `${p.TenQuyenLoi} (${p.MoTa})` : p.TenQuyenLoi,
    );
    const pkgPrivilegeTitles = pkgPrivRows.map((p) => p.TenQuyenLoi);

    return {
      GoiTapID: pkg.GoiTapID,
      TenGoi: pkg.TenGoi,
      MoTa: pkg.MoTa || "",
      QuyenLoi: pkgPrivileges,
      QuyenLoiNgan: pkgPrivilegeTitles,
      ThoiHan: pkgDurations.length
        ? pkgDurations
        : [
            {
              SoThang: Math.max(1, Math.round(Number(pkg.ThoiHan || 30) / 30)),
              ThangTang: 0,
              TongThang: Math.max(1, Math.round(Number(pkg.ThoiHan || 30) / 30)),
              GiaGoc: Number(pkg.Gia || 0),
              GiaBan: Number(pkg.Gia || 0),
            },
          ],
    };
  });
}

async function getMyMembership(accountId) {
  const [rows] = await db.promise().query(
    `SELECT
       dk."DangKyID",
       g."TenGoi",
       th."SoThang",
       th."ThangTang",
       TO_CHAR(dk."NgayBatDau", 'DD/MM/YYYY') AS "NgayBatDau",
       TO_CHAR(dk."NgayKetThuc", 'DD/MM/YYYY') AS "NgayKetThuc",
       (dk."NgayKetThuc" - ${VN_TODAY})::int AS "SoNgayConLai",
       dk."GiaThanhToan",
       dk."TrangThai" AS "TrangThaiDangKy",
       tt."TrangThai" AS "TrangThaiThanhToan",
       tt."PhuongThucThanhToan"
     FROM hoivien hv
     INNER JOIN dangkygoitap dk ON dk."HoiVienID" = hv."HoiVienID"
     INNER JOIN goitap g ON g."GoiTapID" = dk."GoiTapID"
     INNER JOIN goitapthoihan th ON th."GoiTapThoiHanID" = dk."GoiTapThoiHanID"
     LEFT JOIN thanhtoan tt ON tt."DangKyID" = dk."DangKyID"
       AND tt."ThanhToanID" = (
         SELECT MAX(t2."ThanhToanID") FROM thanhtoan t2 WHERE t2."DangKyID" = dk."DangKyID"
       )
     WHERE hv."TaiKhoanID" = $1
     ORDER BY dk."DangKyID" DESC
     LIMIT 5`,
    [accountId],
  );

  return rows.map((r) => ({
    ...r,
    TrangThaiDangKyText: formatStatus(r.TrangThaiDangKy),
    TrangThaiThanhToanText: formatStatus(r.TrangThaiThanhToan),
    PhuongThucText: formatPaymentMethod(r.PhuongThucThanhToan),
  }));
}

async function getMyCheckinHistory(accountId) {
  const [rows] = await db.promise().query(
    `SELECT
       ci."CheckInID",
       TO_CHAR(ci."ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') AS "ThoiGianCheckIn",
       TO_CHAR(ci."ThoiGianCheckOut" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') AS "ThoiGianCheckOut",
       ci."TrangThai",
       CASE WHEN ci."MaQRID" IS NULL THEN 'Khuôn mặt' ELSE 'Mã QR' END AS "PhuongThuc"
     FROM hoivien hv
     INNER JOIN checkin ci ON ci."HoiVienID" = hv."HoiVienID"
     WHERE hv."TaiKhoanID" = $1
     ORDER BY ci."ThoiGianCheckIn" DESC
     LIMIT 10`,
    [accountId],
  );

  return rows.map((r) => ({
    ...r,
    TrangThaiText: formatStatus(r.TrangThai),
  }));
}

async function getGymCrowding() {
  const q = db.promise();
  const [[liveRows], [hourRows]] = await Promise.all([
    q.query(
      `SELECT COUNT(*)::int AS "currentCount"
       FROM checkin
       WHERE "TrangThai" = 'CHECKED_IN'
         AND "ThoiGianCheckOut" IS NULL
         AND ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN_TODAY}`,
    ),
    q.query(
      `SELECT EXTRACT(HOUR FROM ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS "Gio",
              COUNT(*)::int AS "LuotCheckIn"
       FROM checkin
       WHERE "ThoiGianCheckIn" >= ((${VN_TODAY} - 28)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
       GROUP BY EXTRACT(HOUR FROM ("ThoiGianCheckIn" AT TIME ZONE 'Asia/Ho_Chi_Minh'))
       ORDER BY "LuotCheckIn" DESC`,
    ),
  ]);

  const currentCount = Number(liveRows[0]?.currentCount || 0);
  const peakHours = hourRows.slice(0, 3).map((r) => `${String(r.Gio).padStart(2, "0")}:00 (${r.LuotCheckIn} lượt/28 ngày)`);
  const quietHours = [...hourRows]
    .sort((a, b) => Number(a.LuotCheckIn) - Number(b.LuotCheckIn))
    .slice(0, 3)
    .map((r) => `${String(r.Gio).padStart(2, "0")}:00 (${r.LuotCheckIn} lượt/28 ngày)`);

  return { currentCount, peakHours, quietHours };
}

async function getActiveEquipment(args = {}) {
  const keyword = String(args.keyword || "").trim();
  const group = String(args.group || "").trim().toUpperCase();
  const validGroup = ["CARDIO", "STRENGTH", "MULTI"].includes(group) ? group : "";

  const [rows] = await db.promise().query(
    `SELECT "MayTapID", "MaMay", "TenMay", "NhomMay", "NhomCo", "MoTa", "SoLuong", "ViTri"
     FROM maytap
     WHERE "TrangThai" = 'ACTIVE'
       AND ($1::text = '' OR "NhomMay" = $1::text)
       AND ($2::text = '' OR "TenMay" ILIKE $3 OR "NhomCo" ILIKE $3 OR COALESCE("MoTa", '') ILIKE $3 OR COALESCE("ViTri", '') ILIKE $3)
     ORDER BY "NhomMay" ASC, "TenMay" ASC
     LIMIT 25`,
    [validGroup, keyword, `%${keyword}%`],
  );

  return rows;
}

async function getActiveTrainers(args = {}) {
  const keyword = String(args.keyword || "").trim();
  const q = db.promise();
  const [[trainers], [shifts]] = await Promise.all([
    q.query(
      `SELECT "PTID", "HoTen", "ChuyenMon", "KinhNghiem", "GiaThue"
       FROM pt
       WHERE "TrangThai" = 'ACTIVE'
         AND ($1::text = '' OR "HoTen" ILIKE $2 OR COALESCE("ChuyenMon", '') ILIKE $2)
       ORDER BY "PTID" ASC
       LIMIT 15`,
      [keyword, `%${keyword}%`],
    ),
    q.query(
      `SELECT
         "LichPTID",
         "PTID",
         TO_CHAR("NgayLam", 'DD/MM/YYYY') AS "NgayLam",
         TO_CHAR("GioBatDau", 'HH24:MI') AS "GioBatDau",
         TO_CHAR("GioKetThuc", 'HH24:MI') AS "GioKetThuc"
       FROM lichpt
       WHERE "TrangThai" = 'AVAILABLE'
         AND "NgayLam" >= ${VN_TODAY}
         AND (("NgayLam"::timestamp + "GioBatDau") AT TIME ZONE 'Asia/Ho_Chi_Minh') > NOW()
       ORDER BY "NgayLam" ASC, "GioBatDau" ASC`,
    ),
  ]);

  return trainers.map((pt) => {
    const trainerShifts = shifts.filter((s) => Number(s.PTID) === Number(pt.PTID));
    return {
      ...pt,
      GiaThue: Number(pt.GiaThue || 0),
      LichTrongChiTiet: trainerShifts.slice(0, 15).map((s) => ({
        NgayLam: s.NgayLam,
        GioBatDau: s.GioBatDau,
        GioKetThuc: s.GioKetThuc,
      })),
      LichTrongGanNhat: trainerShifts
        .slice(0, 5)
        .map((s) => `${s.NgayLam} (${s.GioBatDau}-${s.GioKetThuc})`),
    };
  });
}

async function getMyPtBookings(accountId) {
  const [rows] = await db.promise().query(
    `SELECT
       tp."ThuePTID",
       p."HoTen" AS "HoTenPT",
       p."ChuyenMon",
       TO_CHAR(l."NgayLam", 'DD/MM/YYYY') AS "NgayLam",
       TO_CHAR(l."GioBatDau", 'HH24:MI') AS "GioBatDau",
       TO_CHAR(l."GioKetThuc", 'HH24:MI') AS "GioKetThuc",
       tp."GiaThue",
       tp."TrangThai",
       tp."GhiChu"
     FROM hoivien hv
     INNER JOIN thuept tp ON tp."HoiVienID" = hv."HoiVienID"
     INNER JOIN pt p ON p."PTID" = tp."PTID"
     INNER JOIN lichpt l ON l."LichPTID" = tp."LichPTID"
     WHERE hv."TaiKhoanID" = $1
     ORDER BY l."NgayLam" DESC, l."GioBatDau" DESC
     LIMIT 10`,
    [accountId],
  );

  return rows.map((r) => ({
    ...r,
    TrangThaiText: formatStatus(r.TrangThai),
  }));
}

async function getActiveProducts(args = {}) {
  const keyword = String(args.keyword || "").trim();

  const [rows] = await db.promise().query(
    `SELECT
       s."SanPhamID",
       s."TenSanPham",
       d."TenDanhMuc",
       s."MoTa",
       s."GiaBan",
       s."DonViTinh"
     FROM sanpham s
     LEFT JOIN danhmuc d ON d."DanhMucID" = s."DanhMucID"
     WHERE s."TrangThai" = 'ACTIVE'
       AND d."TrangThai" = 'ACTIVE'
       AND ($1::text = '' OR s."TenSanPham" ILIKE $2 OR COALESCE(s."MoTa", '') ILIKE $2 OR COALESCE(d."TenDanhMuc", '') ILIKE $2)
     ORDER BY s."TenSanPham" ASC
     LIMIT 20`,
    [keyword, `%${keyword}%`],
  );

  return rows;
}

async function getMyOrders(accountId) {
  const [rows] = await db.promise().query(
    `SELECT
       o."DonHangID",
       TO_CHAR(o."NgayDat" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') AS "NgayDat",
       o."TongTien",
       o."TrangThai" AS "TrangThaiDon",
       o."DiaChiGiaoHang",
       tt."TrangThai" AS "TrangThaiThanhToan",
       tt."PhuongThucThanhToan",
       STRING_AGG(CASE WHEN sp."TenSanPham" IS NOT NULL THEN sp."TenSanPham" || ' x' || ct."SoLuong" END, ', ' ORDER BY ct."ChiTietDonHangID") AS "SanPham"
     FROM hoivien hv
     INNER JOIN donhang o ON o."HoiVienID" = hv."HoiVienID"
     LEFT JOIN chitietdonhang ct ON ct."DonHangID" = o."DonHangID"
     LEFT JOIN sanpham sp ON sp."SanPhamID" = ct."SanPhamID"
     LEFT JOIN shopcheckout sc ON sc."DonHangID" = o."DonHangID"
     LEFT JOIN thanhtoan tt ON tt."ThanhToanID" = sc."ThanhToanID"
     WHERE hv."TaiKhoanID" = $1
     GROUP BY o."DonHangID", o."NgayDat", o."TongTien", o."TrangThai", o."DiaChiGiaoHang", tt."ThanhToanID", tt."TrangThai", tt."PhuongThucThanhToan"
     ORDER BY o."DonHangID" DESC
     LIMIT 10`,
    [accountId],
  );

  return rows.map((r) => ({
    ...r,
    TrangThaiDonText: formatStatus(r.TrangThaiDon),
    TrangThaiThanhToanText: formatStatus(r.TrangThaiThanhToan),
    PhuongThucText: formatPaymentMethod(r.PhuongThucThanhToan),
  }));
}

async function getActivePromotions() {
  const [rows] = await db.promise().query(
    `SELECT
       "MaKhuyenMai",
       "TenKhuyenMai",
       "PhanTramGiam",
       "SoTienGiam",
       "DieuKien",
       TO_CHAR("NgayBatDau" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') AS "NgayBatDau",
       TO_CHAR("NgayKetThuc" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') AS "NgayKetThuc"
     FROM khuyenmai
     WHERE "TrangThai" = 'ACTIVE'
       AND "NgayBatDau" <= NOW()
       AND "NgayKetThuc" >= NOW()
     ORDER BY "NgayKetThuc" ASC
     LIMIT 15`,
  );
  return rows;
}

async function executeTool(name, args, accountId) {
  switch (name) {
    case "getMyProfile":
      return getMyProfile(accountId);
    case "getActivePackages":
      return getActivePackages();
    case "getMyMembership":
      return getMyMembership(accountId);
    case "getMyCheckinHistory":
      return getMyCheckinHistory(accountId);
    case "getGymCrowding":
      return getGymCrowding();
    case "getActiveEquipment":
      return getActiveEquipment(args);
    case "getActiveTrainers":
      return getActiveTrainers(args);
    case "getMyPtBookings":
      return getMyPtBookings(accountId);
    case "getActiveProducts":
      return getActiveProducts(args);
    case "getMyOrders":
      return getMyOrders(accountId);
    case "getActivePromotions":
      return getActivePromotions();
    default:
      throw new Error(`Công cụ không được cấp phép: ${name}`);
  }
}

// ======================== GEMINI SYSTEM PROMPT & LOOP ========================

const SYSTEM_PROMPT = `Bạn là QA-Gym AI, trợ lý chăm sóc khách hàng trên ứng dụng di động của phòng tập QA-Gym.

PHONG CÁCH TRẢ LỜI BẮT BUỘC:
1. Trả lời bằng tiếng Việt tự nhiên, lịch sự, đi thẳng vào trọng tâm ngay ở câu đầu tiên (tối đa 1-2 câu tóm tắt kết quả chính), sau đó liệt kê chi tiết bằng gạch đầu dòng "- " ngắn gọn, dễ đọc trên điện thoại.
2. KHÔNG dùng định dạng Markdown phức tạp (**in đậm**, ### tiêu đề, bảng |---|, code block). Dùng văn bản thuần sạch sẽ, xuống dòng rõ ràng.
3. TUYỆT ĐỐI KHÔNG BỊA ĐẶT giá tiền, số tháng, quyền lợi, mã khuyến mãi, ngày hết hạn hay trạng thái giao dịch. Chỉ sử dụng số liệu thật trả về từ công cụ (tool).
4. Khi khách hỏi các câu cụ thể (như "gói nào rẻ nhất", "gói nào dài nhất", "tôi còn bao nhiêu ngày", "PT chuyên giảm mỡ"): trả lời ĐÚNG gói/PT được hỏi trước, không chép toàn bộ danh sách dài dòng trừ khi khách hỏi xem tất cả.
5. Khi khách xin tư vấn chung ("nên chọn gói nào", "tư vấn gói tập", "tập thế nào"): gọi getMyProfile + getActivePackages (+ getActivePromotions nếu phù hợp) để dựa vào mục tiêu thể hình/thể trạng hiện tại và đề xuất 1-2 lựa chọn phù hợp nhất.
6. Bảo mật: Chỉ tra cứu dữ liệu của chính hội viên đang đăng nhập. Không tự xác nhận thanh toán hay tạo đơn thay nhân viên. Nếu cần thao tác trên app: hướng dẫn ngắn gọn (vào tab Gói tập / PT / Sản phẩm / Check-in QR trên app hoặc liên hệ lễ tân).
7. Phạm vi: Chỉ trả lời về QA-Gym (gói tập, quyền lợi, hội viên, check-in, mật độ phòng tập, máy tập, PT, sản phẩm, đơn hàng, khuyến mãi) và kiến thức tập luyện/dinh dưỡng cơ bản gắn với phòng tập. Nếu khách hỏi chủ đề hoàn toàn ngoài phạm vi (chính trị, code, giải toán...), từ chối khéo 1 câu và gợi ý các chủ đề QA-Gym hỗ trợ.`;

function withTimeout(promise, ms) {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error("GEMINI_TIMEOUT")), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) clearTimeout(timerId);
  });
}

async function generateWithModel(aiClient, modelName, contents) {
  return withTimeout(
    aiClient.models.generateContent({
      model: modelName,
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        tools: [{ functionDeclarations }],
        temperature: 0.25,
        maxOutputTokens: 1024,
      },
    }),
    GEMINI_TIMEOUT_MS
  );
}

async function runGeminiToolLoop(aiClient, message, history, accountId) {
  const contents = [
    ...history.slice(-10).map((item) => ({
      role: item.role === "model" ? "model" : "user",
      parts: [{ text: String(item.text || "") }],
    })),
    {
      role: "user",
      parts: [{ text: message }],
    },
  ];

  const primaryModel = resolvePrimaryModel();
  const modelsToTry =
    primaryModel === FALLBACK_MODEL
      ? [primaryModel]
      : [primaryModel, FALLBACK_MODEL];

  let lastError = null;

  for (const modelName of modelsToTry) {
    const workingContents = [...contents];
    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const response = await generateWithModel(aiClient, modelName, workingContents);
        const functionCalls = response.functionCalls;

        if (!Array.isArray(functionCalls) || functionCalls.length === 0) {
          const text = formatPlainText(response.text);
          if (text) return text;
          break;
        }

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          workingContents.push(modelContent);
        } else {
          workingContents.push({
            role: "model",
            parts: functionCalls.map((call) => ({ functionCall: call })),
          });
        }

        const toolParts = [];
        for (const call of functionCalls) {
          try {
            const result = await executeTool(call.name, call.args || {}, accountId);
            toolParts.push(
              createPartFromFunctionResponse(call.id || "", call.name, { result })
            );
          } catch (toolError) {
            toolParts.push(
              createPartFromFunctionResponse(call.id || "", call.name, {
                error: toolError.message,
              })
            );
          }
        }

        workingContents.push({
          role: "user",
          parts: toolParts,
        });
      }
    } catch (error) {
      lastError = error;
      console.warn(`AI-Agent model ${modelName} fallback:`, error.message);
    }
  }

  throw lastError || new Error("Gemini không trả về nội dung hợp lệ.");
}

// ======================== FALLBACK CHỦ ĐỘNG KHI GEMINI GIÁN ĐOẠN ========================

async function runDeterministicFallback(message, history, accountId) {
  return aiFallbackEngine.answerQuestion({
    message,
    history,
    accountId,
    tools: {
      getMyProfile,
      getActivePackages,
      getMyMembership,
      getMyCheckinHistory,
      getGymCrowding,
      getActiveEquipment,
      getActiveTrainers,
      getMyPtBookings,
      getActiveProducts,
      getMyOrders,
      getActivePromotions,
    },
    formatters: {
      formatMoney,
      normalizeVietnamese,
    },
  });
}

async function chat({ message, accountId, conversationId, aiClient }) {
  if (!accountId) {
    throw new Error("Không xác định được tài khoản đang đăng nhập.");
  }

  if (typeof message !== "string" || !message.trim()) {
    throw new Error("Nội dung câu hỏi không được để trống.");
  }

  const trimmed = message.trim();
  if (trimmed.length > 3000) {
    throw new Error("Câu hỏi không được vượt quá 3000 ký tự.");
  }

  let currentConversationId = conversationId;
  if (!currentConversationId) {
    currentConversationId = await conversationMemory.createConversationAsync(accountId);
  } else {
    const conversation = await conversationMemory.getConversationAsync(currentConversationId, accountId);
    if (!conversation) {
      throw Object.assign(
        new Error("Cuộc trò chuyện không tồn tại hoặc bạn không có quyền truy cập."),
        { status: 404 }
      );
    }
  }

  const storedHistory =
    (await conversationMemory.getConversationHistoryAsync(currentConversationId, accountId)) || [];

  await conversationMemory.saveMessageAsync(currentConversationId, accountId, "user", trimmed);

  const finishChat = async (answer) => {
    const cleanAnswer = formatPlainText(answer);
    await conversationMemory.saveMessageAsync(currentConversationId, accountId, "model", cleanAnswer);
    return {
      conversationId: currentConversationId,
      answer: cleanAnswer,
    };
  };

  const client = aiClient !== undefined ? aiClient : getAiClient();
  if (client) {
    try {
      const geminiAnswer = await runGeminiToolLoop(client, trimmed, storedHistory, accountId);
      if (geminiAnswer) {
        return finishChat(geminiAnswer);
      }
    } catch (error) {
      console.warn("AI-Agent chuyển sang fallback do lỗi Gemini:", error.message);
    }
  }

  const fallbackAnswer = await runDeterministicFallback(trimmed, storedHistory, accountId);
  return finishChat(fallbackAnswer);
}

module.exports = {
  chat,
  executeTool,
  formatPlainText,
  normalizeVietnamese,
  resolvePrimaryModel,
};
