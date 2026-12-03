const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const dbPath = path.resolve(__dirname, "../common/db.js");
const memoryPath = path.resolve(__dirname, "../services/conversation-memory.service.js");

function createMockDb() {
  return {
    promise() {
      return {
        async query(sql, params = []) {
          if (sql.includes("FROM hoivien hv") && sql.includes("hv.MucTieuTheHinh")) {
            return [[{
              HoiVienID: 21,
              HoTen: "Đỗ Hữu Quốc Ánh",
              GioiTinh: "NAM",
              ChieuCao: 173,
              CanNang: 68,
              MucTieuTheHinh: "Tăng cơ giảm mỡ",
              TrangThai: "ACTIVE",
              NgayDangKy: "01/10/2026",
            }]];
          }
          if (sql.includes("FROM goitap") && sql.includes("WHERE TrangThai = 'ACTIVE'")) {
            return [[
              { GoiTapID: 1, TenGoi: "Gói Khởi Động", MoTa: "Cơ bản", ThoiHan: 30, Gia: 390000 },
              { GoiTapID: 2, TenGoi: "Gói VIP Platinum", MoTa: "Full dịch vụ + PT", ThoiHan: 360, Gia: 4900000 },
            ]];
          }
          if (sql.includes("FROM GoiTapThoiHan")) {
            return [[
              { GoiTapThoiHanID: 1, GoiTapID: 1, SoThang: 1, ThangTang: 0, GiaGoc: 450000, GiaBan: 390000 },
              { GoiTapThoiHanID: 2, GoiTapID: 2, SoThang: 12, ThangTang: 2, GiaGoc: 6000000, GiaBan: 4900000 },
            ]];
          }
          if (sql.includes("FROM QuyenLoiGoiTap")) {
            return [[
              { GoiTapID: 1, TenQuyenLoi: "Tập mọi khu máy", MoTa: "" },
              { GoiTapID: 2, TenQuyenLoi: "Xông hơi & PT", MoTa: "2 buổi miễn phí" },
            ]];
          }
          if (sql.includes("FROM hoivien hv") && sql.includes("INNER JOIN dangkygoitap dk")) {
            return [[{
              DangKyID: 88,
              TenGoi: "Gói VIP Platinum",
              SoThang: 12,
              ThangTang: 2,
              NgayBatDau: "01/11/2026",
              NgayKetThuc: "01/01/2028",
              SoNgayConLai: 400,
              GiaThanhToan: 4900000,
              TrangThaiDangKy: "ACTIVE",
              TrangThaiThanhToan: "SUCCESS",
              PhuongThucThanhToan: "CHUYEN_KHOAN",
            }]];
          }
          if (sql.includes("FROM hoivien hv") && sql.includes("INNER JOIN checkin ci")) {
            return [[{
              CheckInID: 501,
              ThoiGianCheckIn: "08:30 30/11/2026",
              ThoiGianCheckOut: null,
              TrangThai: "CHECKED_IN",
              MaQRID: null,
              PhuongThuc: "Khuôn mặt",
            }]];
          }
          if (sql.includes("AS currentCount")) {
            return [[{ currentCount: 12 }]];
          }
          if (sql.includes("AS LuotCheckIn")) {
            return [[
              { Gio: 18, LuotCheckIn: 45 },
              { Gio: 10, LuotCheckIn: 5 },
            ]];
          }
          if (sql.includes("FROM maytap")) {
            return [[{
              MayTapID: 1,
              MaMay: "TREAD-01",
              TenMay: "Máy chạy bộ Technogym",
              NhomMay: "CARDIO",
              NhomCo: "Chân · Tim mạch",
              MoTa: "Cardio đốt mỡ",
              SoLuong: 5,
              ViTri: "Tầng 1",
            }]];
          }
          if (sql.includes("FROM pt")) {
            return [[{
              PTID: 3,
              HoTen: "Nguyễn Hoàng Nam",
              ChuyenMon: "Tăng cơ giảm mỡ",
              KinhNghiem: 5,
              GiaThue: 350000,
            }]];
          }
          if (sql.includes("FROM lichpt")) {
            return [[{
              LichPTID: 9,
              PTID: 3,
              NgayLam: "01/12/2026",
              GioBatDau: "17:00",
              GioKetThuc: "18:00",
            }]];
          }
          if (sql.includes("FROM hoivien hv") && sql.includes("INNER JOIN thuept tp")) {
            return [[{
              ThuePTID: 15,
              HoTenPT: "Nguyễn Hoàng Nam",
              ChuyenMon: "Tăng cơ giảm mỡ",
              NgayLam: "01/12/2026",
              GioBatDau: "17:00",
              GioKetThuc: "18:00",
              GiaThue: 350000,
              TrangThai: "CONFIRMED",
              GhiChu: "",
            }]];
          }
          if (sql.includes("FROM sanpham s")) {
            const kw = String(params[0] || "").toLowerCase();
            const all = [
              { SanPhamID: 1, TenSanPham: "Whey Isolate 2kg", TenDanhMuc: "Dinh dưỡng", MoTa: "Tăng cơ", GiaBan: 1650000, DonViTinh: "Hộp" },
              { SanPhamID: 2, TenSanPham: "Nước điện giải Revive", TenDanhMuc: "Đồ uống", MoTa: "Bù khoáng", GiaBan: 15000, DonViTinh: "Chai" },
            ];
            return [kw ? all.filter((x) => `${x.TenSanPham} ${x.MoTa} ${x.TenDanhMuc}`.toLowerCase().includes(kw)) : all];
          }
          if (sql.includes("FROM hoivien hv") && sql.includes("INNER JOIN donhang o")) {
            return [[{
              DonHangID: 751,
              NgayDat: "07:56 14/10/2026",
              TongTien: 39000,
              TrangThaiDon: "CONFIRMED",
              DiaChiGiaoHang: "Hà Nội",
              TrangThaiThanhToan: "SUCCESS",
              PhuongThucThanhToan: "TIEN_MAT",
              SanPham: "Nước điện giải Revive x2",
            }]];
          }
          if (sql.includes("FROM khuyenmai")) {
            return [[{
              MaKhuyenMai: "QA10",
              TenKhuyenMai: "Giảm 10% hội viên mới",
              PhanTramGiam: 10,
              SoTienGiam: 0,
              DieuKien: "Áp dụng gói từ 3 tháng",
              NgayBatDau: "01/11/2026",
              NgayKetThuc: "31/12/2026",
            }]];
          }
          throw new Error(`Unexpected SQL: ${sql}`);
        },
      };
    },
  };
}

const fallbackEnginePath = path.resolve(__dirname, "../services/ai-fallback-engine.service.js");

function loadServiceWithMockDb() {
  delete require.cache[dbPath];
  delete require.cache[memoryPath];
  delete require.cache[fallbackEnginePath];
  delete require.cache[path.resolve(__dirname, "../services/ai-agent.service.js")];
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: createMockDb() };
  return require("../services/ai-agent.service");
}

test("resolvePrimaryModel replaces invalid gemini-3.8-flash with gemini-2.5-flash", () => {
  const prev = process.env.GEMINI_MODEL;
  process.env.GEMINI_MODEL = "gemini-3.8-flash";
  const svc = loadServiceWithMockDb();
  assert.equal(svc.resolvePrimaryModel(), "gemini-2.5-flash");
  if (prev === undefined) {
    delete process.env.GEMINI_MODEL;
  } else {
    process.env.GEMINI_MODEL = prev;
  }
});

test("Gemini tool-calling loop executes DB tool, preserves context, and strips markdown", async () => {
  const svc = loadServiceWithMockDb();
  let calls = 0;
  const mockAi = {
    models: {
      async generateContent({ model, contents, config }) {
        assert.equal(model, "gemini-2.5-flash");
        assert.ok(config.tools[0].functionDeclarations.length >= 10);
        calls += 1;
        if (calls === 1) {
          return {
            functionCalls: [{ id: "fc-1", name: "getMyMembership", args: {} }],
            candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "getMyMembership", args: {} } }] } }],
          };
        }
        const toolPayload = JSON.stringify(contents[contents.length - 1]);
        assert.match(toolPayload, /Gói VIP Platinum/);
        return {
          text: "**Gói hiện tại của bạn** là `Gói VIP Platinum`, còn 400 ngày (hết hạn 01/01/2028).",
        };
      },
    },
  };

  const res = await svc.chat({
    message: "Gói tập của tôi còn hạn không?",
    accountId: 21,
    aiClient: mockAi,
  });

  assert.ok(res.conversationId);
  assert.equal(res.answer, "Gói hiện tại của bạn là Gói VIP Platinum, còn 400 ngày (hết hạn 01/01/2028).");
  assert.equal(calls, 2);
});

test("Fallback handles Gemini failure across PT, equipment, promos, orders, products, crowding & ownership check", async () => {
  const svc = loadServiceWithMockDb();
  const failingAi = {
    models: {
      async generateContent() {
        throw new Error("Service Unavailable 503");
      },
    },
  };

  const first = await svc.chat({ message: "Phòng tập có PT nào và lịch trống?", accountId: 21, aiClient: failingAi });
  assert.match(first.answer, /Nguyễn Hoàng Nam/);
  assert.match(first.answer, /01\/12\/2026/);

  const eq = await svc.chat({ message: "Có máy tập cardio nào không?", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(eq.answer, /Technogym/);

  const promo = await svc.chat({ message: "Có mã khuyến mãi nào đang giảm giá không?", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(promo.answer, /QA10/);

  const prod = await svc.chat({ message: "Giá whey bao nhiêu?", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(prod.answer, /Whey Isolate 2kg/);
  assert.doesNotMatch(prod.answer, /Revive/);

  const order = await svc.chat({ message: "Đơn hàng của tôi thế nào rồi?", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(order.answer, /#751/);
  assert.match(order.answer, /Đã xác nhận/);

  const crowd = await svc.chat({ message: "Bây giờ phòng tập có đông không?", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(crowd.answer, /12 hội viên/);

  const cheapest = await svc.chat({ message: "Gói nào rẻ nhất?", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(cheapest.answer, /Gói Khởi Động/);

  const compound = await svc.chat({
    message: "Mình muốn tăng cơ giảm mỡ thì nên chọn gói tập và PT nào phù hợp? Có mã giảm giá không?",
    accountId: 21,
    conversationId: first.conversationId,
    aiClient: failingAi,
  });
  assert.match(compound.answer, /Gói VIP Platinum/);
  assert.match(compound.answer, /Nguyễn Hoàng Nam/);
  assert.match(compound.answer, /QA10/);

  const myExpiry = await svc.chat({
    message: "Còn gói hiện tại của tôi khi nào hết hạn?",
    accountId: 21,
    conversationId: first.conversationId,
    aiClient: failingAi,
  });
  assert.match(myExpiry.answer, /01\/01\/2028/);

  const offTopic = await svc.chat({ message: "Viết code Python giải phương trình bậc 2", accountId: 21, conversationId: first.conversationId, aiClient: failingAi });
  assert.match(offTopic.answer, /QA-Gym/);

  await assert.rejects(
    () => svc.chat({ message: "Xin chào", accountId: 999, conversationId: first.conversationId, aiClient: failingAi }),
    /Cuộc trò chuyện không tồn tại/
  );
});

test("Fallback handles complex constraints, comparisons, promo math, privileges, PT time windows & BMI", async () => {
  const svc = loadServiceWithMockDb();
  const failingAi = {
    models: {
      async generateContent() {
        throw new Error("403 PERMISSION_DENIED");
      },
    },
  };

  // 1. Ngân sách + thời hạn: không được gợi ý gói vượt ngân sách 500k
  const budgetRes = await svc.chat({
    message: "Ngân sách dưới 500k và chỉ muốn tập 1 tháng thì nên chọn gói nào?",
    accountId: 21,
    aiClient: failingAi,
  });
  assert.match(budgetRes.answer, /Gói Khởi Động/);
  assert.doesNotMatch(budgetRes.answer, /Gói VIP Platinum/);

  // 2. So sánh 2 gói + tính đơn giá/tháng + điểm khác biệt quyền lợi
  const compareRes = await svc.chat({
    message: "So sánh gói Khởi Động và gói VIP Platinum khác nhau điểm nào?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(compareRes.answer, /So sánh Gói Khởi Động và Gói VIP Platinum/);
  assert.match(compareRes.answer, /Xông hơi & PT/);
  assert.match(compareRes.answer, /350\.000 đ\/tháng/);

  // 3. Tính giá áp mã QA10 cho gói VIP Platinum (4.900.000 - 10% = 4.410.000 đ)
  const promoPkgRes = await svc.chat({
    message: "Nếu đăng ký gói VIP Platinum áp mã QA10 thì còn bao nhiêu tiền?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(promoPkgRes.answer, /4\.410\.000 đ/);
  assert.match(promoPkgRes.answer, /QA10/);

  // 4. Tính giá nhiều sản phẩm + áp mã
  const multiProductRes = await svc.chat({
    message: "Mua 2 hộp Whey Isolate áp mã QA10 thì hết bao nhiêu tiền?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(multiProductRes.answer, /3\.300\.000 đ/);
  assert.match(multiProductRes.answer, /2\.970\.000 đ/);

  // 5. Hỏi quyền lợi cụ thể trên gói hiện tại của tôi
  const privRes = await svc.chat({
    message: "Gói hiện tại của tôi có được xông hơi miễn phí không?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(privRes.answer, /^Có, Gói VIP Platinum/);
  assert.match(privRes.answer, /Xông hơi & PT/);

  // 6. Lọc PT theo ngân sách + khung giờ sau 17h (khớp) vs buổi sáng (không có ca khớp)
  const ptEveningRes = await svc.chat({
    message: "Sau 17h chiều có PT nào chuyên giảm mỡ dưới 400k rảnh không?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(ptEveningRes.answer, /Nguyễn Hoàng Nam/);
  assert.match(ptEveningRes.answer, /17:00-18:00/);

  const ptMorningRes = await svc.chat({
    message: "Buổi sáng có PT nào rảnh không?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(ptMorningRes.answer, /chưa có ca PT trống đúng khung/);

  // 7. Chỉ số BMI + máy tập + giờ ít đông + đơn hàng chi tiết
  const bmiEqRes = await svc.chat({
    message: "Tôi cao 1m73 nặng 68kg, nên tập máy cardio nào và khung giờ nào ít đông?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(bmiEqRes.answer, /22\.7/);
  assert.match(bmiEqRes.answer, /Technogym/);
  assert.match(bmiEqRes.answer, /10:00/);

  const orderDetailRes = await svc.chat({
    message: "Đơn hàng gần nhất của tôi gồm những món gì và giao tới đâu?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(orderDetailRes.answer, /Nước điện giải Revive x2/);
  assert.match(orderDetailRes.answer, /Hà Nội/);

  // 8. Hỏi cực trị đắt nhất / nhiều quyền lợi nhất -> chỉ trả đúng gói thắng, không xả danh sách
  const mostExpensiveRes = await svc.chat({
    message: "Gói tập nào đắt nhất",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(mostExpensiveRes.answer, /4\.900\.000 đ/);
  assert.match(mostExpensiveRes.answer, /Gói VIP Platinum/);
  assert.doesNotMatch(mostExpensiveRes.answer, /Gói Khởi Động/);

  // 9. Gói có kèm PT dưới 1 triệu -> phải tôn trọng ngân sách và KHÔNG xả danh sách PT rời
  const ptPkgBudgetRes = await svc.chat({
    message: "Có gói nào kèm PT mà dưới 1 triệu không?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(ptPkgBudgetRes.answer, /Không có gói tập nào có quyền lợi tập cùng PT/);
  assert.doesNotMatch(ptPkgBudgetRes.answer, /Huấn luyện viên phù hợp/);

  // 10. Dự toán ngân sách kết hợp gói tập + sản phẩm
  const comboBudgetRes = await svc.chat({
    message: "Tôi có 2 triệu, mua Gói Khởi Động 1 tháng và 1 hộp Whey Isolate thì có đủ không? Thiếu hay dư bao nhiêu?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(comboBudgetRes.answer, /2\.040\.000 đ/);
  assert.match(comboBudgetRes.answer, /CHƯA ĐỦ.*thiếu 40\.000 đ/);

  // 11. Cực trị sản phẩm & lọc máy theo tầng
  const maxProdRes = await svc.chat({
    message: "Sản phẩm nào đắt nhất?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(maxProdRes.answer, /Whey Isolate 2kg/);
  assert.doesNotMatch(maxProdRes.answer, /Revive/);

  const floorEqRes = await svc.chat({
    message: "Tầng 1 có những máy tập nào?",
    accountId: 21,
    conversationId: budgetRes.conversationId,
    aiClient: failingAi,
  });
  assert.match(floorEqRes.answer, /Technogym/);
});
