const { createHash, randomUUID } = require("node:crypto");
const db = require("../common/db");
const { getEnvVar } = require("../common/runtime-env");
const { transferInfo } = require("../common/shop-payment-qr");

const error = (status, message) => Object.assign(new Error(message), { status });
const id = (value) => /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const demoEnabled = () => false;
const money = (value) => {
  const cents = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw error(409, "Giá sản phẩm không hợp lệ.");
  return cents;
};
const decimal = (cents) => (cents / 100).toFixed(2);

async function stockWarehouse(connection, items, preferredId, excludeOrderId = 0) {
  const [warehouses] = await connection.query(
    `SELECT "KhoID", "TenKho" FROM kho WHERE "TrangThai" = 'ACTIVE' ORDER BY "KhoID" FOR UPDATE`,
  );
  if (!warehouses.length) {
    throw error(409, "Không có kho hàng đang hoạt động.");
  }
  const activeIds = warehouses.map((w) => Number(w.KhoID));
  const productIds = items.map((i) => Number(i.SanPhamID));
  const [stock] = await connection.query(
    `SELECT "KhoID", "SanPhamID", "SoLuongTon"
     FROM tonkho
     WHERE "KhoID" = ANY($1::int[]) AND "SanPhamID" = ANY($2::int[])
     ORDER BY "KhoID", "SanPhamID"
     FOR UPDATE`,
    [activeIds, productIds],
  );
  // Pending orders reserve stock per line-item warehouse (or summary shopcheckout.KhoID
  // for legacy orders without chitietdonhang.KhoID).
  const [reserved] = await connection.query(
    `SELECT COALESCE(c."KhoID", x."KhoID") AS "KhoID", c."SanPhamID", COALESCE(SUM(c."SoLuong"), 0)::int AS quantity
     FROM shopcheckout x
     JOIN donhang o ON o."DonHangID" = x."DonHangID"
     JOIN thanhtoan p ON p."ThanhToanID" = x."ThanhToanID"
     JOIN chitietdonhang c ON c."DonHangID" = o."DonHangID"
     WHERE o."TrangThai" = 'PENDING' AND p."TrangThai" = 'PENDING' AND o."DonHangID" <> $1
     GROUP BY COALESCE(c."KhoID", x."KhoID"), c."SanPhamID"`,
    [excludeOrderId],
  );

  const available = (khoId, item) => {
    if (item.ExpectedKhoID != null && Number(item.ExpectedKhoID) !== Number(khoId)) {
      return -1;
    }
    const row = stock.find((s) => Number(s.KhoID) === Number(khoId) && Number(s.SanPhamID) === Number(item.SanPhamID));
    if (!row) return 0;
    const held = reserved
      .filter((r) => Number(r.SanPhamID) === Number(item.SanPhamID) && (r.KhoID == null || Number(r.KhoID) === Number(khoId)))
      .reduce((sum, r) => sum + Number(r.quantity || 0), 0);
    return Number(row.SoLuongTon) - held;
  };

  const candidates = [
    ...warehouses.filter((k) => Number(k.KhoID) === Number(preferredId)),
    ...warehouses.filter((k) => Number(k.KhoID) !== Number(preferredId)),
  ];

  // Prefer a single warehouse that can satisfy every item in the order.
  for (const warehouse of candidates) {
    if (items.every((item) => available(warehouse.KhoID, item) >= item.SoLuong)) {
      for (const item of items) item.KhoID = warehouse.KhoID;
      return warehouse.KhoID;
    }
  }

  // Otherwise allocate each item across active warehouses (e.g. gear + nutrition mixed orders).
  for (const item of items) {
    const chosen = candidates.find((warehouse) => available(warehouse.KhoID, item) >= item.SoLuong);
    if (!chosen) {
      throw error(409, "Sản phẩm chưa đủ tồn trong kho tương ứng. Vui lòng kiểm tra tồn kho trước khi thanh toán.");
    }
    item.KhoID = chosen.KhoID;
  }

  if (items.every((i) => Number(i.KhoID) === Number(items[0].KhoID))) {
    return items[0].KhoID;
  }
  return candidates[0].KhoID;
}

async function transaction(res, operation) {
  let connection;
  try {
    connection = await db.promise().getConnection();
    await connection.beginTransaction();
    const result = await operation(connection);
    await connection.commit();
    return res.json(result);
  } catch (e) {
    if (!e.status) console.error("[shop-checkout]", e.code || e.name);
    if (connection) {
      try {
        await connection.rollback();
      } catch (_) {}
    }
    const migrationMissing = [
      "ER_NO_SUCH_TABLE",
      "ER_BAD_FIELD_ERROR",
      "ER_NO_DEFAULT_FOR_FIELD",
      "42P01",
      "42703",
      "23502",
    ].includes(e.code);
    return res.status(e.status || 500).json({
      message: e.status
        ? e.message
        : migrationMissing
          ? "Schema checkout chưa tương thích. Nhờ Admin kiểm tra migration schema; không gửi lại đơn bằng khóa mới."
          : "Không xử lý được đơn hàng. Vui lòng thử lại; yêu cầu trùng sẽ không tạo thêm đơn.",
    });
  } finally {
    connection?.release();
  }
}

async function member(connection, accountId) {
  if (!id(accountId)) throw error(400, "Tài khoản không hợp lệ.");
  // Same account contract as the existing Mobile/cart APIs. The member lock also
  // serializes checkout with cart edits and repeated checkout submissions.
  const [rows] = await connection.query(
    `SELECT h."HoiVienID", h."HoTen", h."SoDienThoai", h."DiaChi"
     FROM hoivien h
     JOIN taikhoan t ON t."TaiKhoanID" = h."TaiKhoanID"
     WHERE t."TaiKhoanID" = $1 AND t."TrangThai" = 'ACTIVE' AND t."VaiTro" = 'CUSTOMER' AND h."TrangThai" = 'ACTIVE'
     FOR UPDATE OF h`,
    [Number(accountId)],
  );
  if (!rows.length) throw error(403, "Không tìm thấy tài khoản hội viên đang hoạt động.");
  return rows[0];
}

async function cart(connection, memberId) {
  const [items] = await connection.query(
    `SELECT c."SanPhamID", c."SoLuong", s."TenSanPham", s."GiaBan", s."DonViTinh", s."HinhAnh",
            s."TrangThai", d."TrangThai" AS "DanhMucTrangThai", d."KhoID" AS "ExpectedKhoID", g."GioHangID"
     FROM giohang g
     JOIN chitietgiohang c ON c."GioHangID" = g."GioHangID"
     JOIN sanpham s ON s."SanPhamID" = c."SanPhamID"
     JOIN danhmuc d ON d."DanhMucID" = s."DanhMucID"
     WHERE g."HoiVienID" = $1 AND g."TrangThai" = 'ACTIVE'
     ORDER BY c."SanPhamID"
     FOR UPDATE OF c`,
    [memberId],
  );
  if (!items.length) throw error(409, "Giỏ hàng trống. Vui lòng chọn sản phẩm trước khi thanh toán.");
  let subtotal = 0;
  for (const item of items) {
    if (item.TrangThai !== "ACTIVE" || item.DanhMucTrangThai !== "ACTIVE") {
      throw error(409, `${item.TenSanPham} đã hết hàng hoặc ngừng bán.`);
    }
    if (!Number.isInteger(item.SoLuong) || item.SoLuong < 1 || item.SoLuong > 99) {
      throw error(409, "Số lượng sản phẩm trong giỏ không hợp lệ.");
    }
    subtotal += money(item.GiaBan) * item.SoLuong;
  }
  const shipping = money(getEnvVar("SHOP_SHIPPING_FEE_VND", "0") || 0);
  if (!Number.isSafeInteger(subtotal + shipping) || subtotal + shipping > 999999999999999) {
    throw error(409, "Tổng tiền vượt giới hạn cho phép.");
  }
  const version = hash({ items: items.map((p) => [p.SanPhamID, p.SoLuong, String(p.GiaBan)]), shipping });
  return { items, subtotal, shipping, version };
}

const orderSql = `SELECT o.*, x."TenNguoiNhan", x."SoDienThoai", x."CachNhan", x."PhiVanChuyen",
  t."ThanhToanID", t."PhuongThucThanhToan", t."TrangThai" AS "TrangThaiThanhToan", h."HoaDonID"
  FROM donhang o
  JOIN shopcheckout x ON x."DonHangID" = o."DonHangID"
  JOIN thanhtoan t ON t."ThanhToanID" = x."ThanhToanID"
  LEFT JOIN hoadon h ON h."ThanhToanID" = t."ThanhToanID"`;

async function detail(connection, memberId, orderId) {
  const [rows] = await connection.query(`${orderSql} WHERE o."DonHangID" = $1 AND o."HoiVienID" = $2`, [orderId, memberId]);
  if (!rows.length) throw error(404, "Không tìm thấy đơn hàng.");
  const [items] = await connection.query(
    `SELECT c."SanPhamID", c."KhoID", c."SoLuong", c."DonGia", c."ThanhTien", s."TenSanPham", s."DonViTinh", s."HinhAnh",
            d."KhoID" AS "ExpectedKhoID"
     FROM chitietdonhang c
     JOIN sanpham s ON s."SanPhamID" = c."SanPhamID"
     LEFT JOIN danhmuc d ON d."DanhMucID" = s."DanhMucID"
     WHERE c."DonHangID" = $1`,
    [orderId],
  );
  const order = rows[0];
  let paymentBlockReason = null;
  let transfer = null;
  if (order.TrangThai === "PENDING" && order.TrangThaiThanhToan === "PENDING") {
    if (order.PhuongThucThanhToan === "CHUYEN_KHOAN" && !transferInfo(order)) {
      paymentBlockReason = "Chưa cấu hình ngân hàng nhận tiền. Vui lòng liên hệ QA-Gym, không chuyển khoản cho đơn này.";
    } else {
      // Recheck assigned warehouses before offering payment; never mutate allocations on GET.
      const [[link]] = await connection.query('SELECT "KhoID" FROM shopcheckout WHERE "DonHangID" = $1', [orderId]);
      try {
        const allocated = items.map((item) => ({ ...item }));
        const preferred = link?.KhoID || Number(getEnvVar("SHOP_WAREHOUSE_ID", "1") || 1);
        const resolvedWarehouse = items.length ? await stockWarehouse(connection, allocated, preferred, orderId) : null;
        const mismatch =
          !items.length ||
          !link?.KhoID ||
          resolvedWarehouse !== link.KhoID ||
          items.some((item, idx) => item.KhoID != null && Number(item.KhoID) !== Number(allocated[idx].KhoID));
        if (mismatch) {
          paymentBlockReason = "Kho của đơn chưa giữ đủ hàng. Vui lòng liên hệ nhân viên trước khi thanh toán.";
        }
      } catch (e) {
        if (e.status === 409) paymentBlockReason = e.message;
        else throw e;
      }
      if (!paymentBlockReason && order.PhuongThucThanhToan === "CHUYEN_KHOAN") transfer = transferInfo(order);
    }
  }
  return { ...order, items, demoEnabled: false, transfer, paymentBlockReason };
}

function assertCustomerScope(req) {
  if (req.auth?.VaiTro === "CUSTOMER" && Number(req.params.accountId) !== Number(req.auth.TaiKhoanID)) {
    throw error(403, "Không được truy cập dữ liệu của tài khoản khác.");
  }
}

exports.preview = (req, res) =>
  transaction(res, async (connection) => {
    assertCustomerScope(req);
    const customer = await member(connection, req.params.accountId);
    const data = await cart(connection, customer.HoiVienID);
    return {
      customer,
      items: data.items,
      subtotal: decimal(data.subtotal),
      shipping: decimal(data.shipping),
      cartVersion: data.version,
      requestKey: randomUUID(),
      demoEnabled: demoEnabled(),
      bankTransferAvailable: !!transferInfo({ DonHangID: 1, ThanhToanID: 1, TongTien: decimal(data.subtotal + data.shipping) }),
    };
  });

function input(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw error(400, "Dữ liệu đặt hàng không hợp lệ.");
  const text = (key) => (typeof body[key] === "string" ? body[key].trim() : "");
  const data = {
    requestKey: text("requestKey"),
    cartVersion: text("cartVersion"),
    name: text("name"),
    phone: text("phone").replace(/\s/g, "").replace(/^\+84/, "0"),
    delivery: text("delivery"),
    address: text("address"),
    note: text("note"),
    paymentMethod: text("paymentMethod"),
  };
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(data.requestKey) || !/^[a-f0-9]{64}$/.test(data.cartVersion)) {
    throw error(400, "Yêu cầu thanh toán không hợp lệ. Vui lòng tải lại giỏ hàng.");
  }
  if (data.name.length < 2 || data.name.length > 100 || !/^0\d{9}$/.test(data.phone)) {
    throw error(400, "Nhập tên người nhận (2–100 ký tự) và số điện thoại 10 số.");
  }
  if (!["PICKUP", "DELIVERY"].includes(data.delivery)) throw error(400, "Cách nhận hàng không hợp lệ.");
  if (data.delivery === "DELIVERY" && (data.address.length < 10 || data.address.length > 255)) {
    throw error(400, "Địa chỉ giao hàng cần từ 10 đến 255 ký tự.");
  }
  if (data.delivery === "PICKUP") data.address = "";
  if (data.note.length > 500) throw error(400, "Ghi chú không được quá 500 ký tự.");
  if (!["TIEN_MAT", "CHUYEN_KHOAN"].includes(data.paymentMethod)) throw error(400, "Phương thức thanh toán chưa được hỗ trợ.");
  return data;
}

exports.create = (req, res) =>
  transaction(res, async (connection) => {
    assertCustomerScope(req);
    const data = input(req.body);
    const customer = await member(connection, req.params.accountId);
    const requestHash = hash(data);
    const [previous] = await connection.query(
      'SELECT "DonHangID", "RequestHash" FROM shopcheckout WHERE "HoiVienID" = $1 AND "RequestKey" = $2 FOR UPDATE',
      [customer.HoiVienID, data.requestKey],
    );
    if (previous.length) {
      if (previous[0].RequestHash !== requestHash) throw error(409, "Yêu cầu này đã được dùng cho đơn hàng khác.");
      return detail(connection, customer.HoiVienID, previous[0].DonHangID);
    }
    const current = await cart(connection, customer.HoiVienID);
    if (current.version !== data.cartVersion) {
      throw error(409, "Giỏ hàng hoặc giá đã thay đổi. Vui lòng tải lại và kiểm tra trước khi đặt hàng.");
    }
    const shipping = data.delivery === "DELIVERY" ? current.shipping : 0;
    const total = decimal(current.subtotal + shipping);
    if (data.paymentMethod === "CHUYEN_KHOAN" && !transferInfo({ DonHangID: 1, ThanhToanID: 1, TongTien: total })) {
      throw error(409, "Chưa cấu hình ngân hàng nhận tiền. Vui lòng chọn tiền mặt hoặc liên hệ QA-Gym; giỏ hàng được giữ nguyên.");
    }
    const warehouseId = await stockWarehouse(connection, current.items, Number(getEnvVar("SHOP_WAREHOUSE_ID", "1") || 1));
    const [order] = await connection.query(
      `INSERT INTO donhang ("HoiVienID", "TongTien", "TrangThai", "DiaChiGiaoHang", "GhiChu")
       VALUES ($1, $2, 'PENDING', $3, $4)
       RETURNING "DonHangID"`,
      [customer.HoiVienID, total, data.address || null, data.note || null],
    );
    const orderId = order.insertId || order[0]?.DonHangID;
    for (const item of current.items) {
      await connection.query(
        `INSERT INTO chitietdonhang ("DonHangID", "SanPhamID", "KhoID", "SoLuong", "DonGia", "ThanhTien")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [orderId, item.SanPhamID, item.KhoID || warehouseId, item.SoLuong, decimal(money(item.GiaBan)), decimal(money(item.GiaBan) * item.SoLuong)],
      );
    }
    const [payment] = await connection.query(
      `INSERT INTO thanhtoan ("HoiVienID", "SoTien", "PhuongThucThanhToan", "NoiDung", "TrangThai")
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING "ThanhToanID"`,
      [customer.HoiVienID, total, data.paymentMethod, `Thanh toán đơn hàng #${orderId}`],
    );
    const paymentId = payment.insertId || payment[0]?.ThanhToanID;
    await connection.query(
      `INSERT INTO shopcheckout ("DonHangID", "ThanhToanID", "HoiVienID", "KhoID", "RequestKey", "RequestHash", "TenNguoiNhan", "SoDienThoai", "CachNhan", "PhiVanChuyen")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [orderId, paymentId, customer.HoiVienID, warehouseId, data.requestKey, requestHash, data.name, data.phone, data.delivery, decimal(shipping)],
    );
    // The cart becomes a pending order atomically. Later additions form a new cart
    // and are never deleted by a delayed payment confirmation.
    await connection.query('DELETE FROM chitietgiohang WHERE "GioHangID" = $1', [current.items[0].GioHangID]);
    await connection.query(`UPDATE giohang SET "TrangThai" = 'COMPLETED' WHERE "GioHangID" = $1`, [current.items[0].GioHangID]);
    return detail(connection, customer.HoiVienID, orderId);
  });

exports.get = (req, res) =>
  transaction(res, async (connection) => {
    assertCustomerScope(req);
    const customer = await member(connection, req.params.accountId);
    if (!id(req.params.orderId)) throw error(400, "Mã đơn hàng không hợp lệ.");
    return detail(connection, customer.HoiVienID, Number(req.params.orderId));
  });

exports.byRequest = (req, res) =>
  transaction(res, async (connection) => {
    assertCustomerScope(req);
    const customer = await member(connection, req.params.accountId);
    const [rows] = await connection.query(
      'SELECT "DonHangID" FROM shopcheckout WHERE "HoiVienID" = $1 AND "RequestKey" = $2',
      [customer.HoiVienID, req.params.requestKey],
    );
    return rows.length ? detail(connection, customer.HoiVienID, rows[0].DonHangID) : null;
  });

exports.list = (req, res) =>
  transaction(res, async (connection) => {
    assertCustomerScope(req);
    const customer = await member(connection, req.params.accountId);
    const [orders] = await connection.query(`${orderSql} WHERE o."HoiVienID" = $1 ORDER BY o."DonHangID" DESC`, [customer.HoiVienID]);
    const [items] = await connection.query(
      `SELECT c."DonHangID", c."SanPhamID", c."SoLuong", c."DonGia", c."ThanhTien", s."TenSanPham", s."DonViTinh", s."HinhAnh"
       FROM chitietdonhang c
       JOIN donhang o ON o."DonHangID" = c."DonHangID"
       JOIN shopcheckout x ON x."DonHangID" = o."DonHangID"
       JOIN sanpham s ON s."SanPhamID" = c."SanPhamID"
       WHERE o."HoiVienID" = $1
       ORDER BY c."ChiTietDonHangID"`,
      [customer.HoiVienID],
    );
    return orders.map((order) => ({ ...order, items: items.filter((item) => item.DonHangID === order.DonHangID) }));
  });

async function confirm(connection, orderId, accountId) {
  if (!id(orderId)) throw error(400, "Mã đơn hàng không hợp lệ.");
  const [rows] = await connection.query(
    `SELECT o."DonHangID", o."HoiVienID", o."TrangThai", o."TongTien", x."KhoID",
            t."ThanhToanID", t."TrangThai" AS "PaymentStatus", t."SoTien"
     FROM donhang o
     JOIN shopcheckout x ON x."DonHangID" = o."DonHangID"
     JOIN thanhtoan t ON t."ThanhToanID" = x."ThanhToanID"
     WHERE o."DonHangID" = $1
     FOR UPDATE OF o, t`,
    [Number(orderId)],
  );
  const order = rows[0];
  if (!order) throw error(404, "Không tìm thấy đơn hàng.");
  if (order.PaymentStatus !== "SUCCESS") {
    if (order.PaymentStatus !== "PENDING" || order.TrangThai !== "PENDING") {
      throw error(409, "Đơn hàng không còn chờ thanh toán.");
    }
    if (money(order.SoTien) !== money(order.TongTien)) throw error(409, "Số tiền thanh toán không khớp đơn hàng.");
    const [items] = await connection.query(
      `SELECT c."ChiTietDonHangID", c."SanPhamID", c."KhoID", c."SoLuong", d."KhoID" AS "ExpectedKhoID"
       FROM chitietdonhang c
       JOIN sanpham s ON s."SanPhamID" = c."SanPhamID"
       LEFT JOIN danhmuc d ON d."DanhMucID" = s."DanhMucID"
       WHERE c."DonHangID" = $1
       ORDER BY c."SanPhamID"
       FOR UPDATE OF c`,
      [order.DonHangID],
    );
    if (!items.length) throw error(409, "Đơn hàng không có sản phẩm.");
    const previousWarehouses = items.map((item) => item.KhoID);
    const warehouseId = await stockWarehouse(connection, items, order.KhoID, order.DonHangID);
    if (warehouseId !== order.KhoID) {
      await connection.query('UPDATE shopcheckout SET "KhoID" = $1 WHERE "DonHangID" = $2', [warehouseId, order.DonHangID]);
    }
    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      const itemWarehouse = item.KhoID || warehouseId;
      if (Number(previousWarehouses[idx] || 0) !== Number(itemWarehouse)) {
        await connection.query('UPDATE chitietdonhang SET "KhoID" = $1 WHERE "ChiTietDonHangID" = $2', [itemWarehouse, item.ChiTietDonHangID]);
      }
      const [stock] = await connection.query(
        'UPDATE tonkho SET "SoLuongTon" = "SoLuongTon" - $1 WHERE "KhoID" = $2 AND "SanPhamID" = $3 AND "SoLuongTon" >= $4',
        [item.SoLuong, itemWarehouse, item.SanPhamID, item.SoLuong],
      );
      if (stock.affectedRows !== 1) {
        throw error(409, "Không đủ tồn kho để xác nhận đơn hàng. Vui lòng kiểm tra kho trước khi thu tiền.");
      }
    }
    const [employees] = await connection.query(
      `SELECT "NhanVienID" FROM nhanvien WHERE "TaiKhoanID" = $1 AND "TrangThai" = 'ACTIVE'`,
      [accountId],
    );
    const employee = employees[0]?.NhanVienID || null;
    await connection.query(
      `UPDATE thanhtoan SET "TrangThai" = 'SUCCESS', "NhanVienID" = $1, "NgayThanhToan" = NOW() WHERE "ThanhToanID" = $2`,
      [employee, order.ThanhToanID],
    );
    await connection.query(`UPDATE donhang SET "TrangThai" = 'CONFIRMED' WHERE "DonHangID" = $1`, [order.DonHangID]);
    await connection.query(
      `INSERT INTO hoadon ("ThanhToanID", "NhanVienID", "TongTien", "TrangThai") VALUES ($1, $2, $3, 'ACTIVE')`,
      [order.ThanhToanID, employee, order.SoTien],
    );
  }
  return detail(connection, order.HoiVienID, order.DonHangID);
}

exports.confirmDemo = (_req, res) => {
  return res.status(403).json({ message: "Thanh toán sản phẩm chỉ được xác nhận bởi nhân viên/Admin sau khi nhận tiền." });
};

exports.confirmManual = (req, res) => {
  if (!["ADMIN", "STAFF"].includes(req.auth?.VaiTro)) {
    return res.status(403).json({ message: "Không có quyền xác nhận đã thu tiền." });
  }
  return transaction(res, (connection) => confirm(connection, req.params.orderId, req.auth.TaiKhoanID));
};
