const db = require("../common/db");

function appError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

const Donhang = (donhang) => {
  this.DonHangID = donhang.DonHangID;
  this.HoiVienID = donhang.HoiVienID;
  this.NgayDat = donhang.NgayDat;
  this.TongTien = donhang.TongTien;
  this.TrangThai = donhang.TrangThai;
  this.DiaChiGiaoHang = donhang.DiaChiGiaoHang;
  this.GhiChu = donhang.GhiChu;
};

Donhang.getById = (DonHangID, callback) => {
  const sqlString = 'SELECT * FROM donhang WHERE "DonHangID" = $1';
  db.query(sqlString, [DonHangID], (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Donhang.getAll = (callback) => {
  const sqlString = "SELECT * FROM donhang";
  db.query(sqlString, (err, result) => {
    if (err) {
      return callback(err);
    }
    callback(null, result);
  });
};

Donhang.getAdminOverview = async () => {
  const pool = db.promise();
  const [[orders], [members], [products]] = await Promise.all([
    pool.query('SELECT * FROM donhang ORDER BY "DonHangID" DESC'),
    pool.query('SELECT "HoiVienID", "TaiKhoanID", "HoTen", "SoDienThoai", "Email", "TrangThai" FROM hoivien'),
    pool.query('SELECT "SanPhamID", "TenSanPham", "DonViTinh", "GiaBan", "HinhAnh", "TrangThai" FROM sanpham'),
  ]);
  return { orders, members, products };
};

Donhang.getDetailById = async (DonHangID) => {
  const pool = db.promise();
  const [rows] = await pool.query(
    `SELECT o."DonHangID", o."HoiVienID", o."NgayDat", o."TongTien", o."TrangThai", o."DiaChiGiaoHang", o."GhiChu",
            x."TenNguoiNhan", x."SoDienThoai" AS "CheckoutPhone", x."CachNhan", x."PhiVanChuyen",
            t."PhuongThucThanhToan", t."TrangThai" AS "TrangThaiThanhToan", h."HoaDonID"
     FROM donhang o
     LEFT JOIN shopcheckout x ON x."DonHangID" = o."DonHangID"
     LEFT JOIN thanhtoan t ON t."ThanhToanID" = x."ThanhToanID"
     LEFT JOIN hoadon h ON h."ThanhToanID" = t."ThanhToanID"
     WHERE o."DonHangID" = $1 LIMIT 1`,
    [DonHangID],
  );
  if (!rows.length) return null;
  const row = rows[0];
  const order = {
    DonHangID: row.DonHangID,
    HoiVienID: row.HoiVienID,
    NgayDat: row.NgayDat,
    TongTien: row.TongTien,
    TrangThai: row.TrangThai,
    DiaChiGiaoHang: row.DiaChiGiaoHang,
    GhiChu: row.GhiChu,
  };
  const [items] = await pool.query(
    `SELECT c."ChiTietDonHangID", c."DonHangID", c."SanPhamID", c."KhoID", c."SoLuong", c."DonGia", c."ThanhTien",
            s."TenSanPham", s."DonViTinh", s."HinhAnh"
     FROM chitietdonhang c
     LEFT JOIN sanpham s ON s."SanPhamID" = c."SanPhamID"
     WHERE c."DonHangID" = $1
     ORDER BY c."ChiTietDonHangID"`,
    [DonHangID],
  );
  const checkout = row.CachNhan
    ? {
        TenNguoiNhan: row.TenNguoiNhan,
        SoDienThoai: row.CheckoutPhone,
        CachNhan: row.CachNhan,
        PhiVanChuyen: row.PhiVanChuyen,
        TrangThaiThanhToan: row.TrangThaiThanhToan,
        PhuongThucThanhToan: row.PhuongThucThanhToan,
        HoaDonID: row.HoaDonID ?? null,
      }
    : null;
  return {
    order,
    items,
    checkout,
    checkoutState: checkout ? "linked" : "unlinked",
  };
};

Donhang.updateDelivery = (DonHangID, delivery, callback) => {
  db.query(
    `SELECT o."DonHangID", o."TrangThai", x."CachNhan"
     FROM donhang o
     LEFT JOIN shopcheckout x ON x."DonHangID" = o."DonHangID"
     WHERE o."DonHangID" = $1 LIMIT 1`,
    [DonHangID],
    (lookupError, rows) => {
      if (lookupError) return callback(lookupError);
      if (!rows.length) return callback(appError(404, "ORDER_NOT_FOUND", "Khong tim thay don hang"));
      if (["COMPLETED", "CANCELLED"].includes(rows[0].TrangThai)) {
        return callback(appError(409, "ORDER_FINISHED", "Don hang da ket thuc"));
      }
      const isPickup = rows[0].CachNhan === "PICKUP";
      const address = delivery.DiaChiGiaoHang ? String(delivery.DiaChiGiaoHang).trim() : "";
      if (!isPickup && !address) {
        return callback(appError(400, "DELIVERY_ADDRESS_REQUIRED", "Don giao hang can co dia chi giao hang"));
      }
      db.query(
        `UPDATE donhang SET "DiaChiGiaoHang" = $1, "GhiChu" = $2
         WHERE "DonHangID" = $3 AND "TrangThai" NOT IN ('COMPLETED', 'CANCELLED')`,
        [isPickup ? (address || null) : address, delivery.GhiChu, DonHangID],
        (error, result) => {
          if (error) return callback(error);
          if (result.affectedRows !== 1) {
            return callback(appError(409, "ORDER_FINISHED", "Don hang da ket thuc"));
          }
          Donhang.getById(DonHangID, (findError, updated) => callback(findError, updated?.[0]));
        },
      );
    },
  );
};

Donhang.transitionStatus = (DonHangID, nextStatus, callback) => {
  const transitions = {
    PENDING: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["PROCESSING", "CANCELLED"],
    PROCESSING: ["COMPLETED"],
  };
  db.getConnection(async (connectionError, connection) => {
    if (connectionError) return callback(connectionError);
    const query = connection.promise();
    try {
      await query.beginTransaction();
      const [orders] = await query.query(
        `SELECT o.*, x."ThanhToanID", t."TrangThai" AS "TrangThaiThanhToan"
         FROM donhang o
         LEFT JOIN shopcheckout x ON x."DonHangID" = o."DonHangID"
         LEFT JOIN thanhtoan t ON t."ThanhToanID" = x."ThanhToanID"
         WHERE o."DonHangID" = $1 LIMIT 1 FOR UPDATE OF o`,
        [DonHangID],
      );
      if (!orders.length) throw appError(404, "ORDER_NOT_FOUND", "Khong tim thay don hang");
      const order = orders[0];
      if (!transitions[order.TrangThai]?.includes(nextStatus)) {
        throw appError(409, "INVALID_ORDER_TRANSITION", "Chuyen trang thai don hang khong hop le");
      }
      if (order.TrangThaiThanhToan === "SUCCESS" && nextStatus === "CANCELLED") {
        throw appError(409, "PAID_ORDER_NOT_CANCELLABLE", "Don da thanh toan khong the huy tu dong");
      }
      if (nextStatus !== "CANCELLED" && order.TrangThaiThanhToan && order.TrangThaiThanhToan !== "SUCCESS") {
        throw appError(409, "PAYMENT_NOT_SUCCESSFUL", "Thanh toan chua thanh cong");
      }
      await query.query('UPDATE donhang SET "TrangThai" = $1 WHERE "DonHangID" = $2', [nextStatus, DonHangID]);
      if (nextStatus === "CANCELLED") {
        await query.query(
          `UPDATE thanhtoan t
           SET "TrangThai" = 'CANCELLED'
           FROM shopcheckout x
           WHERE x."ThanhToanID" = t."ThanhToanID"
             AND x."DonHangID" = $1
             AND t."TrangThai" = 'PENDING'`,
          [DonHangID],
        );
      }
      await query.commit();
      callback(null, { ...order, TrangThai: nextStatus }, order.TrangThai);
    } catch (error) {
      try { await query.rollback(); } catch (_) {}
      callback(error);
    } finally {
      connection.release();
    }
  });
};

module.exports = Donhang;
