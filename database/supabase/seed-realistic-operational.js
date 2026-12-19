/**
 * Seed realistic missing operational data into Supabase PostgreSQL without duplicating
 * existing members, packages, equipment, trainers, promotions, or staff.
 * Consolidates `kho` to 1 single active warehouse (`KhoID = 1`).
 *
 * Usage:
 *   node database/supabase/seed-realistic-operational.js          (dry-run: validates & rolls back)
 *   node database/supabase/seed-realistic-operational.js --apply  (commits to Supabase)
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const db = require(path.resolve(__dirname, '../../BE/common/db'));

const MEDIA_BASE =
  'https://mxqkefsywiepavfrvlif.supabase.co/storage/v1/object/public/qa-gym-media';
const APPLY = process.argv.includes('--apply');

function sha256Hex(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function vnTimestamp(ymd, hms) {
  return `${ymd} ${hms}+07`;
}

async function main() {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();

    // Refuse duplicate execution if any operational table already holds data.
    const guardTables = [
      'danhmuc',
      'sanpham',
      'tonkho',
      'phieunhap',
      'dangkygoitap',
      'donhang',
      'lichpt',
      'thuept',
      'checkin',
      'thanhtoan',
      'hoadon',
    ];
    for (const table of guardTables) {
      const [[row]] = await conn.query(
        `SELECT COUNT(*)::int AS n FROM public."${table}"`
      );
      if (row.n > 0) {
        throw new Error(
          `Bảng "${table}" đã có ${row.n} bản ghi. Dừng seed để tránh trùng lặp.`
        );
      }
    }

    // 1. Keep exactly 1 warehouse (`KhoID = 1`) matching SHOP_WAREHOUSE_ID=1.
    const [existingKho] = await conn.query(
      'SELECT "KhoID" FROM kho ORDER BY "KhoID"'
    );
    assert.ok(existingKho.some((k) => Number(k.KhoID) === 1), 'KhoID = 1 phải tồn tại');
    await conn.query(
      `UPDATE kho
       SET "TenKho" = $1, "DiaChi" = $2, "MoTa" = $3, "TrangThai" = 'ACTIVE'
       WHERE "KhoID" = 1`,
      [
        'Kho trung tâm QA-Gym',
        'Khoái Châu, Hưng Yên',
        'Kho duy nhất quản lý thực phẩm bổ sung, đồ uống và phụ kiện tập luyện của QA-Gym.',
      ]
    );
    await conn.query('DELETE FROM kho WHERE "KhoID" <> 1');
    const warehouseId = 1;

    // Fetch existing reference IDs & member snapshots safely.
    const targetMemberIds = [21, 22, 25, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const [memberRows] = await conn.query(
      'SELECT "HoiVienID", "TaiKhoanID", "HoTen", "SoDienThoai", "DiaChi" FROM hoivien WHERE "HoiVienID" = ANY($1::int[])',
      [targetMemberIds]
    );
    const memberMap = new Map(memberRows.map((m) => [Number(m.HoiVienID), m]));
    for (const id of targetMemberIds) {
      assert.ok(memberMap.has(id), `Thiếu HoiVienID = ${id}`);
    }

    const memberContact = (id) => {
      const m = memberMap.get(id);
      return {
        ...m,
        phone: (m.SoDienThoai || '').trim() || `0901000${String(id).padStart(3, '0')}`,
        address: (m.DiaChi || '').trim() || 'Khoái Châu, Hưng Yên',
      };
    };

    const insertRow = async (table, idCol, obj) => {
      const keys = Object.keys(obj);
      const cols = keys.map((k) => `"${k}"`).join(', ');
      const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
      const returning = idCol ? ` RETURNING "${idCol}"` : '';
      const [rows] = await conn.query(
        `INSERT INTO public."${table}" (${cols}) VALUES (${placeholders})${returning}`,
        keys.map((k) => obj[k])
      );
      return idCol ? Number(rows[0][idCol]) : null;
    };

    const createdCounts = {};
    const track = (table, count = 1) => {
      createdCounts[table] = (createdCounts[table] || 0) + count;
    };

    // 2. Categories (3 realistic categories tied to KhoID = 1)
    const categoryIds = {};
    const categories = [
      [
        'supp',
        'Thực phẩm bổ sung',
        'Whey protein, thực phẩm hỗ trợ tăng cơ và phục hồi thể lực.',
      ],
      [
        'drink',
        'Đồ uống thể thao',
        'Nước điện giải, nước tinh khiết phục vụ trực tiếp tại quầy và phòng tập.',
      ],
      [
        'gear',
        'Phụ kiện tập luyện',
        'Bình lắc, găng tay, đai lưng hỗ trợ tập luyện an toàn và hiệu quả.',
      ],
    ];
    for (const [key, TenDanhMuc, MoTa] of categories) {
      categoryIds[key] = await insertRow('danhmuc', 'DanhMucID', {
        TenDanhMuc,
        MoTa,
        KhoID: warehouseId,
        TrangThai: 'ACTIVE',
      });
      track('danhmuc');
    }

    // 3. Products (6 real gym products with verified Supabase Storage photos)
    const productsSpec = [
      {
        key: 'whey',
        cat: 'supp',
        TenSanPham: 'Whey Gold Standard 100% (5LB)',
        MoTa: 'Đạm Whey Isolate hấp thu nhanh hỗ trợ phát triển và phục hồi cơ bắp sau tập.',
        GiaBan: 1650000,
        GiaNhap: 1250000,
        DonViTinh: 'Hộp',
        HinhAnh: `${MEDIA_BASE}/products/bf371d30-d6e1-4e48-8116-e608aefd1565.jpg`,
      },
      {
        key: 'pocari',
        cat: 'drink',
        TenSanPham: 'Nước điện giải Pocari Sweat 500ml',
        MoTa: 'Bổ sung nước và ion thiết yếu nhanh chóng trong và sau buổi tập cường độ cao.',
        GiaBan: 18000,
        GiaNhap: 12000,
        DonViTinh: 'Chai',
        HinhAnh: `${MEDIA_BASE}/products/0ae8c5cc-ec3b-4829-b80c-f1fb689ca4fe.png`,
      },
      {
        key: 'aquafina',
        cat: 'drink',
        TenSanPham: 'Nước tinh khiết Aquafina 1.5L',
        MoTa: 'Nước uống tinh khiết đóng chai lớn tiện lợi cho buổi tập tại phòng gym.',
        GiaBan: 15000,
        GiaNhap: 8000,
        DonViTinh: 'Chai',
        HinhAnh: `${MEDIA_BASE}/products/6516f76a-204c-46f8-aee9-d4566f885341.jpg`,
      },
      {
        key: 'shaker',
        cat: 'gear',
        TenSanPham: 'Bình lắc Shaker BioX 700ml',
        MoTa: 'Bình pha whey chịu lực, nắp chống rò rỉ kèm bi lắc inox tiện dụng.',
        GiaBan: 140000,
        GiaNhap: 85000,
        DonViTinh: 'Cái',
        HinhAnh: `${MEDIA_BASE}/products/fa55fc14-b308-4d8a-9469-b917fbc57973.jpg`,
      },
      {
        key: 'gloves',
        cat: 'gear',
        TenSanPham: 'Găng tay tập gym Pseudois',
        MoTa: 'Găng tay hở ngón đệm lòng bàn tay chống trượt và quấn bảo vệ cổ tay.',
        GiaBan: 220000,
        GiaNhap: 140000,
        DonViTinh: 'Đôi',
        HinhAnh: `${MEDIA_BASE}/products/32ceaa96-febf-4c78-ae34-0861df56607d.jpg`,
      },
      {
        key: 'belt',
        cat: 'gear',
        TenSanPham: 'Đai lưng da tập tạ',
        MoTa: 'Đai da 2 lớp bản rộng hỗ trợ cố định cột sống khi tập squat và deadlift.',
        GiaBan: 450000,
        GiaNhap: 290000,
        DonViTinh: 'Cái',
        HinhAnh: `${MEDIA_BASE}/products/71edebef-5c5c-48d8-b042-056f370522fd.jpg`,
      },
    ];

    const productByKey = {};
    const stockMap = new Map();
    for (const item of productsSpec) {
      const SanPhamID = await insertRow('sanpham', 'SanPhamID', {
        DanhMucID: categoryIds[item.cat],
        TenSanPham: item.TenSanPham,
        MoTa: item.MoTa,
        GiaBan: item.GiaBan,
        DonViTinh: item.DonViTinh,
        HinhAnh: item.HinhAnh,
        TrangThai: 'ACTIVE',
      });
      track('sanpham');
      productByKey[item.key] = { ...item, SanPhamID };
      stockMap.set(SanPhamID, 0);
    }

    // 4. Purchase receipts (2 COMPLETED + 1 PENDING, all in KhoID = 1, NhanVienID = 4)
    const receiptsSpec = [
      {
        NgayNhap: vnTimestamp('2026-11-25', '09:00:00'),
        TrangThai: 'COMPLETED',
        GhiChu: 'Nhập lô thực phẩm bổ sung và nước uống khai trương tháng 11',
        lines: [
          ['whey', 15],
          ['pocari', 60],
          ['aquafina', 80],
        ],
      },
      {
        NgayNhap: vnTimestamp('2026-12-05', '10:00:00'),
        TrangThai: 'COMPLETED',
        GhiChu: 'Nhập phụ kiện tập luyện và bổ sung nước điện giải tháng 12',
        lines: [
          ['shaker', 25],
          ['gloves', 20],
          ['belt', 12],
          ['pocari', 40],
        ],
      },
      {
        NgayNhap: vnTimestamp('2026-12-18', '14:30:00'),
        TrangThai: 'PENDING',
        GhiChu: 'Đơn nhập bổ sung cuối năm chờ kiểm kho',
        lines: [
          ['whey', 8],
          ['shaker', 15],
        ],
      },
    ];

    for (const rec of receiptsSpec) {
      const lineItems = rec.lines.map(([k, qty]) => {
        const p = productByKey[k];
        return {
          SanPhamID: p.SanPhamID,
          SoLuong: qty,
          DonGia: p.GiaNhap,
          ThanhTien: qty * p.GiaNhap,
        };
      });
      const TongTien = lineItems.reduce((sum, l) => sum + l.ThanhTien, 0);
      const PhieuNhapID = await insertRow('phieunhap', 'PhieuNhapID', {
        KhoID: warehouseId,
        NhanVienID: 4,
        NgayNhap: rec.NgayNhap,
        TongTien,
        GhiChu: rec.GhiChu,
        TrangThai: rec.TrangThai,
      });
      track('phieunhap');
      for (const l of lineItems) {
        await insertRow('chitietphieunhap', 'ChiTietPhieuNhapID', {
          PhieuNhapID,
          ...l,
        });
        track('chitietphieunhap');
        if (rec.TrangThai === 'COMPLETED') {
          stockMap.set(l.SanPhamID, stockMap.get(l.SanPhamID) + l.SoLuong);
        }
      }
    }

    const recordPaymentAndInvoice = async ({
      HoiVienID,
      DangKyID = null,
      NhanVienID,
      SoTien,
      PhuongThucThanhToan,
      NgayThanhToan,
      NoiDung,
      TrangThai,
    }) => {
      const ThanhToanID = await insertRow('thanhtoan', 'ThanhToanID', {
        DangKyID,
        HoiVienID,
        NhanVienID,
        SoTien,
        PhuongThucThanhToan,
        NgayThanhToan,
        NoiDung,
        TrangThai,
      });
      track('thanhtoan');
      if (TrangThai === 'SUCCESS') {
        await insertRow('hoadon', 'HoaDonID', {
          ThanhToanID,
          NhanVienID,
          NgayLap: NgayThanhToan,
          TongTien: SoTien,
          TrangThai: 'ACTIVE',
        });
        track('hoadon');
      }
      return ThanhToanID;
    };

    // 5. Membership Registrations (12 realistic members across ACTIVE / expiring / EXPIRED / PENDING / CANCELLED)
    const membershipsSpec = [
      {
        HoiVienID: 21,
        GoiTapID: 3,
        GoiTapThoiHanID: 10,
        NgayDangKy: vnTimestamp('2026-12-01', '08:30:00'),
        NgayBatDau: '2026-12-01',
        NgayKetThuc: '2027-02-28',
        GiaGoc: 4770000,
        KhuyenMaiID: 1,
        SoTienGiam: 500000,
        TrangThai: 'ACTIVE',
        NhanVienID: 2,
        PhuongThuc: 'CHUYEN_KHOAN',
        Label: 'Gói Sức Mạnh (3 tháng)',
      },
      {
        HoiVienID: 1,
        GoiTapID: 13,
        GoiTapThoiHanID: 62,
        NgayDangKy: vnTimestamp('2026-11-26', '09:15:00'),
        NgayBatDau: '2026-11-26',
        NgayKetThuc: '2027-05-25',
        GiaGoc: 1500000,
        TrangThai: 'ACTIVE',
        NhanVienID: 2,
        PhuongThuc: 'CHUYEN_KHOAN',
        Label: 'Gói VIP Gold (6 tháng)',
      },
      {
        HoiVienID: 2,
        GoiTapID: 7,
        GoiTapThoiHanID: 67,
        NgayDangKy: vnTimestamp('2026-12-10', '14:20:00'),
        NgayBatDau: '2026-12-10',
        NgayKetThuc: '2027-08-09',
        GiaGoc: 1880000,
        KhuyenMaiID: 26,
        SoTienGiam: 282000,
        TrangThai: 'ACTIVE',
        NhanVienID: 3,
        PhuongThuc: 'THE',
        Label: 'Gói Sinh Viên Plus (6+2 tháng)',
      },
      {
        HoiVienID: 3,
        GoiTapID: 1,
        GoiTapThoiHanID: 2,
        NgayDangKy: vnTimestamp('2026-12-14', '10:05:00'),
        NgayBatDau: '2026-12-14',
        NgayKetThuc: '2027-03-13',
        GiaGoc: 1440000,
        TrangThai: 'ACTIVE',
        NhanVienID: 2,
        PhuongThuc: 'TIEN_MAT',
        Label: 'Gói Khởi Động (3 tháng)',
      },
      {
        HoiVienID: 4,
        GoiTapID: 14,
        GoiTapThoiHanID: 61,
        NgayDangKy: vnTimestamp('2026-12-16', '16:40:00'),
        NgayBatDau: '2026-12-16',
        NgayKetThuc: '2027-04-15',
        GiaGoc: 790000,
        TrangThai: 'ACTIVE',
        NhanVienID: 5,
        PhuongThuc: 'CHUYEN_KHOAN',
        Label: 'Gói VIP Platinum (3+1 tháng)',
      },
      {
        HoiVienID: 22,
        GoiTapID: 10,
        GoiTapThoiHanID: 65,
        NgayDangKy: vnTimestamp('2026-12-13', '11:10:00'),
        NgayBatDau: '2026-12-13',
        NgayKetThuc: '2027-03-12',
        GiaGoc: 1000000,
        TrangThai: 'ACTIVE',
        NhanVienID: 3,
        PhuongThuc: 'THE',
        Label: 'Gói Premium Plus (3 tháng)',
      },
      {
        HoiVienID: 25,
        GoiTapID: 1,
        GoiTapThoiHanID: 1,
        NgayDangKy: vnTimestamp('2026-11-24', '18:00:00'),
        NgayBatDau: '2026-11-24',
        NgayKetThuc: '2026-12-23',
        GiaGoc: 490000,
        TrangThai: 'ACTIVE',
        NhanVienID: 2,
        PhuongThuc: 'TIEN_MAT',
        Label: 'Gói Khởi Động (1 tháng)',
      },
      {
        HoiVienID: 5,
        GoiTapID: 19,
        GoiTapThoiHanID: 56,
        NgayDangKy: vnTimestamp('2026-11-23', '17:15:00'),
        NgayBatDau: '2026-11-23',
        NgayKetThuc: '2026-12-22',
        GiaGoc: 250000,
        TrangThai: 'ACTIVE',
        NhanVienID: 3,
        PhuongThuc: 'CHUYEN_KHOAN',
        Label: 'Gói Năng Động (1 tháng)',
      },
      {
        HoiVienID: 6,
        GoiTapID: 1,
        GoiTapThoiHanID: 1,
        NgayDangKy: vnTimestamp('2026-11-10', '09:00:00'),
        NgayBatDau: '2026-11-10',
        NgayKetThuc: '2026-12-09',
        GiaGoc: 490000,
        TrangThai: 'EXPIRED',
        NhanVienID: 2,
        PhuongThuc: 'TIEN_MAT',
        Label: 'Gói Khởi Động (1 tháng)',
      },
      {
        HoiVienID: 7,
        GoiTapID: 19,
        GoiTapThoiHanID: 56,
        NgayDangKy: vnTimestamp('2026-11-15', '15:30:00'),
        NgayBatDau: '2026-11-15',
        NgayKetThuc: '2026-12-14',
        GiaGoc: 250000,
        TrangThai: 'EXPIRED',
        NhanVienID: 5,
        PhuongThuc: 'THE',
        Label: 'Gói Năng Động (1 tháng)',
      },
      {
        HoiVienID: 8,
        GoiTapID: 13,
        GoiTapThoiHanID: 62,
        NgayDangKy: vnTimestamp('2026-12-19', '07:50:00'),
        NgayBatDau: '2026-12-19',
        NgayKetThuc: '2027-06-18',
        GiaGoc: 1500000,
        TrangThai: 'PENDING',
        NhanVienID: 3,
        PhuongThuc: 'CHUYEN_KHOAN',
        Label: 'Gói VIP Gold (6 tháng)',
      },
      {
        HoiVienID: 9,
        GoiTapID: 1,
        GoiTapThoiHanID: 2,
        NgayDangKy: vnTimestamp('2026-12-11', '13:00:00'),
        NgayBatDau: '2026-12-11',
        NgayKetThuc: '2027-03-10',
        GiaGoc: 1440000,
        TrangThai: 'CANCELLED',
        NhanVienID: 2,
        PhuongThuc: 'CHUYEN_KHOAN',
        Label: 'Gói Khởi Động (3 tháng)',
      },
    ];

    const notifications = [];
    for (const reg of membershipsSpec) {
      const discount = reg.SoTienGiam || 0;
      const GiaThanhToan = reg.GiaGoc - discount;
      const DangKyID = await insertRow('dangkygoitap', 'DangKyID', {
        HoiVienID: reg.HoiVienID,
        GoiTapID: reg.GoiTapID,
        GoiTapThoiHanID: reg.GoiTapThoiHanID,
        NgayDangKy: reg.NgayDangKy,
        NgayBatDau: reg.NgayBatDau,
        NgayKetThuc: reg.NgayKetThuc,
        GiaThanhToan,
        TrangThai: reg.TrangThai,
      });
      track('dangkygoitap');

      if (discount && reg.KhuyenMaiID) {
        await insertRow('apdungkhuyenmaigoitap', 'ApDungKhuyenMaiID', {
          KhuyenMaiID: reg.KhuyenMaiID,
          DangKyID,
          SoTienGiam: discount,
          NgayApDung: reg.NgayDangKy,
        });
        track('apdungkhuyenmaigoitap');
      }

      const payStatus =
        reg.TrangThai === 'CANCELLED'
          ? 'CANCELLED'
          : reg.TrangThai === 'PENDING'
            ? 'PENDING'
            : 'SUCCESS';

      const ThanhToanID = await recordPaymentAndInvoice({
        HoiVienID: reg.HoiVienID,
        DangKyID,
        NhanVienID: reg.NhanVienID,
        SoTien: GiaThanhToan,
        PhuongThucThanhToan: reg.PhuongThuc,
        NgayThanhToan: reg.NgayDangKy,
        NoiDung: `Thanh toán gói tập #${DangKyID}: ${reg.Label}`,
        TrangThai: payStatus,
      });

      if ([21, 1, 2, 8].includes(reg.HoiVienID)) {
        notifications.push({
          TaiKhoanID: memberMap.get(reg.HoiVienID).TaiKhoanID,
          Loai: 'PACKAGE_PAYMENT',
          DanhMuc: 'TRANSACTION',
          TieuDe:
            payStatus === 'PENDING'
              ? 'Gói tập đang chờ thanh toán'
              : 'Thanh toán gói tập thành công',
          NoiDung:
            payStatus === 'PENDING'
              ? `Vui lòng hoàn tất thanh toán để kích hoạt ${reg.Label}.`
              : `${reg.Label} đã kích hoạt, hiệu lực đến ${reg.NgayKetThuc}.`,
          DoUuTien: payStatus === 'PENDING' ? 'HIGH' : 'NORMAL',
          ActionType: 'MEMBERSHIP',
          ActionPayload: JSON.stringify({ ThanhToanID }),
          NgayTao: reg.NgayDangKy,
          NgayDoc: payStatus === 'PENDING' ? null : reg.NgayDangKy,
        });
      }
    }

    // 6. Orders, Order Items, ShopCheckout, Order Discounts & Stock deduction
    const ordersSpec = [
      {
        HoiVienID: 21,
        NgayDat: vnTimestamp('2026-12-12', '10:15:00'),
        TrangThai: 'COMPLETED',
        CachNhan: 'PICKUP',
        PhiVanChuyen: 0,
        PhuongThuc: 'CHUYEN_KHOAN',
        NhanVienID: 2,
        GhiChu: 'Nhận trực tiếp tại quầy lễ tân QA-Gym.',
        items: [
          ['whey', 1],
          ['shaker', 1],
        ],
      },
      {
        HoiVienID: 1,
        NgayDat: vnTimestamp('2026-12-14', '17:40:00'),
        TrangThai: 'COMPLETED',
        CachNhan: 'DELIVERY',
        PhiVanChuyen: 30000,
        PhuongThuc: 'THE',
        NhanVienID: 3,
        KhuyenMaiID: 26,
        SoTienGiam: 280500,
        GhiChu: 'Giao hàng giờ hành chính tại Hà Nội.',
        items: [
          ['whey', 1],
          ['gloves', 1],
        ],
      },
      {
        HoiVienID: 2,
        NgayDat: vnTimestamp('2026-12-16', '18:20:00'),
        TrangThai: 'COMPLETED',
        CachNhan: 'PICKUP',
        PhiVanChuyen: 0,
        PhuongThuc: 'TIEN_MAT',
        NhanVienID: 2,
        GhiChu: 'Nhận sau buổi tập tối.',
        items: [
          ['pocari', 2],
          ['belt', 1],
        ],
      },
      {
        HoiVienID: 3,
        NgayDat: vnTimestamp('2026-12-17', '09:30:00'),
        TrangThai: 'COMPLETED',
        CachNhan: 'PICKUP',
        PhiVanChuyen: 0,
        PhuongThuc: 'TIEN_MAT',
        NhanVienID: 5,
        GhiChu: 'Mua nước uống tại quầy.',
        items: [
          ['pocari', 3],
          ['aquafina', 2],
        ],
      },
      {
        HoiVienID: 22,
        NgayDat: vnTimestamp('2026-12-18', '15:10:00'),
        TrangThai: 'CONFIRMED',
        CachNhan: 'DELIVERY',
        PhiVanChuyen: 30000,
        PhuongThuc: 'CHUYEN_KHOAN',
        NhanVienID: 3,
        GhiChu: 'Đang đóng gói giao cho hội viên.',
        items: [
          ['belt', 1],
          ['gloves', 1],
        ],
      },
      {
        HoiVienID: 4,
        NgayDat: vnTimestamp('2026-12-19', '07:45:00'),
        TrangThai: 'PENDING',
        CachNhan: 'PICKUP',
        PhiVanChuyen: 0,
        PhuongThuc: 'CHUYEN_KHOAN',
        NhanVienID: 2,
        GhiChu: 'Chờ xác nhận thanh toán chuyển khoản.',
        items: [
          ['shaker', 1],
          ['aquafina', 2],
        ],
      },
    ];

    const pendingHeld = new Map();
    for (let idx = 0; idx < ordersSpec.length; idx += 1) {
      const ord = ordersSpec[idx];
      const m = memberContact(ord.HoiVienID);
      const lineItems = ord.items.map(([key, qty]) => {
        const p = productByKey[key];
        return {
          SanPhamID: p.SanPhamID,
          KhoID: warehouseId,
          SoLuong: qty,
          DonGia: p.GiaBan,
          ThanhTien: qty * p.GiaBan,
        };
      });
      const subtotal = lineItems.reduce((s, l) => s + l.ThanhTien, 0);
      const discount = ord.SoTienGiam || 0;
      const TongTien = subtotal - discount + ord.PhiVanChuyen;

      const DonHangID = await insertRow('donhang', 'DonHangID', {
        HoiVienID: ord.HoiVienID,
        NgayDat: ord.NgayDat,
        TongTien,
        TrangThai: ord.TrangThai,
        DiaChiGiaoHang: ord.CachNhan === 'DELIVERY' ? m.address : null,
        GhiChu: ord.GhiChu,
      });
      track('donhang');

      for (const l of lineItems) {
        await insertRow('chitietdonhang', 'ChiTietDonHangID', {
          DonHangID,
          ...l,
        });
        track('chitietdonhang');
        if (['COMPLETED', 'CONFIRMED', 'PROCESSING'].includes(ord.TrangThai)) {
          stockMap.set(l.SanPhamID, stockMap.get(l.SanPhamID) - l.SoLuong);
        } else if (ord.TrangThai === 'PENDING') {
          pendingHeld.set(
            l.SanPhamID,
            (pendingHeld.get(l.SanPhamID) || 0) + l.SoLuong
          );
        }
      }

      if (discount && ord.KhuyenMaiID) {
        await insertRow('apdungkhuyenmaidonhang', 'ApDungKhuyenMaiID', {
          KhuyenMaiID: ord.KhuyenMaiID,
          DonHangID,
          SoTienGiam: discount,
          NgayApDung: ord.NgayDat,
        });
        track('apdungkhuyenmaidonhang');
      }

      const payStatus = ord.TrangThai === 'PENDING' ? 'PENDING' : 'SUCCESS';
      const ThanhToanID = await recordPaymentAndInvoice({
        HoiVienID: ord.HoiVienID,
        NhanVienID: ord.NhanVienID,
        SoTien: TongTien,
        PhuongThucThanhToan: ord.PhuongThuc,
        NgayThanhToan: ord.NgayDat,
        NoiDung: `Thanh toán đơn hàng #${DonHangID}`,
        TrangThai: payStatus,
      });

      await insertRow('shopcheckout', null, {
        DonHangID,
        ThanhToanID,
        HoiVienID: ord.HoiVienID,
        KhoID: warehouseId,
        RequestKey: `seed-20261219-order-${idx + 1}`,
        RequestHash: sha256Hex({
          HoiVienID: ord.HoiVienID,
          items: lineItems,
          CachNhan: ord.CachNhan,
          PhiVanChuyen: ord.PhiVanChuyen,
        }),
        TenNguoiNhan: m.HoTen,
        SoDienThoai: m.phone,
        CachNhan: ord.CachNhan,
        PhiVanChuyen: ord.PhiVanChuyen,
      });
      track('shopcheckout');

      if ([21, 1, 22, 4].includes(ord.HoiVienID)) {
        notifications.push({
          TaiKhoanID: m.TaiKhoanID,
          Loai: 'ORDER_STATUS',
          DanhMuc: 'TRANSACTION',
          TieuDe:
            ord.TrangThai === 'COMPLETED'
              ? `Đơn hàng #${DonHangID} đã hoàn tất`
              : `Cập nhật đơn hàng #${DonHangID}`,
          NoiDung:
            ord.TrangThai === 'COMPLETED'
              ? 'Đơn hàng QA Pro Shop của bạn đã hoàn tất.'
              : ord.TrangThai === 'CONFIRMED'
                ? 'Đơn hàng đã được xác nhận và đang chuẩn bị giao.'
                : 'Đơn hàng đang chờ thanh toán.',
          DoUuTien: ord.TrangThai === 'PENDING' ? 'HIGH' : 'NORMAL',
          ActionType: 'ORDER',
          ActionPayload: JSON.stringify({ DonHangID }),
          NgayTao: ord.NgayDat,
          NgayDoc: ord.TrangThai === 'COMPLETED' ? ord.NgayDat : null,
        });
      }
    }

    // 7. Write tonkho for KhoID = 1 and assert non-negative & covers PENDING reserves
    for (const [SanPhamID, qty] of stockMap.entries()) {
      const held = pendingHeld.get(SanPhamID) || 0;
      assert.ok(qty >= held && qty >= 0, `Tồn kho sản phẩm ${SanPhamID} không hợp lệ: ${qty} < ${held}`);
      await insertRow('tonkho', null, {
        KhoID: warehouseId,
        SanPhamID,
        SoLuongTon: qty,
        NgayCapNhat: vnTimestamp('2026-12-19', '08:00:00'),
      });
      track('tonkho');
    }

    // 8. Active shopping carts (2 active carts for HoiVienID 21 & 1)
    const cartSpecs = [
      {
        HoiVienID: 21,
        items: [
          ['gloves', 1],
          ['pocari', 2],
        ],
      },
      {
        HoiVienID: 1,
        items: [['belt', 1]],
      },
    ];
    for (const cart of cartSpecs) {
      const GioHangID = await insertRow('giohang', 'GioHangID', {
        HoiVienID: cart.HoiVienID,
        NgayTao: vnTimestamp('2026-12-18', '20:00:00'),
        TrangThai: 'ACTIVE',
      });
      track('giohang');
      for (const [key, SoLuong] of cart.items) {
        await insertRow('chitietgiohang', 'ChiTietGioHangID', {
          GioHangID,
          SanPhamID: productByKey[key].SanPhamID,
          SoLuong,
        });
        track('chitietgiohang');
      }
    }

    // 9. PT schedules (lichpt), bookings (thuept), and PT discount (apdungkhuyenmaipt)
    const ptPrices = new Map();
    const [ptRows] = await conn.query(
      'SELECT "PTID", "HoTen", "GiaThue" FROM pt WHERE "PTID" = ANY($1::int[])',
      [[1, 2, 5, 6, 22]]
    );
    for (const row of ptRows) ptPrices.set(Number(row.PTID), Number(row.GiaThue));
    assert.equal(ptPrices.size, 5, 'Cần đủ 5 HLV (PTID 1, 2, 5, 6, 22)');

    const bookedPtSpec = [
      {
        PTID: 1,
        NgayLam: '2026-12-12',
        GioBatDau: '08:00:00',
        GioKetThuc: '09:00:00',
        HoiVienID: 21,
        NgayDat: vnTimestamp('2026-12-10', '09:00:00'),
        TrangThai: 'COMPLETED',
        GhiChu: 'Tập kỹ thuật compound và chỉnh form squat.',
      },
      {
        PTID: 2,
        NgayLam: '2026-12-14',
        GioBatDau: '18:00:00',
        GioKetThuc: '19:00:00',
        HoiVienID: 1,
        NgayDat: vnTimestamp('2026-12-12', '11:00:00'),
        TrangThai: 'COMPLETED',
        GhiChu: 'Giáo án tăng cơ thân trên 60 phút.',
      },
      {
        PTID: 6,
        NgayLam: '2026-12-16',
        GioBatDau: '17:00:00',
        GioKetThuc: '18:00:00',
        HoiVienID: 2,
        NgayDat: vnTimestamp('2026-12-14', '14:00:00'),
        TrangThai: 'COMPLETED',
        KhuyenMaiID: 26,
        DiscountPercent: 15,
        GhiChu: 'Yoga phục hồi và giãn cơ cột sống.',
      },
      {
        PTID: 5,
        NgayLam: '2026-12-17',
        GioBatDau: '19:00:00',
        GioKetThuc: '20:00:00',
        HoiVienID: 3,
        NgayDat: vnTimestamp('2026-12-15', '16:30:00'),
        TrangThai: 'COMPLETED',
        GhiChu: 'Cải thiện sức mạnh deadlift và core.',
      },
      {
        PTID: 22,
        NgayLam: '2026-12-20',
        GioBatDau: '09:00:00',
        GioKetThuc: '10:00:00',
        HoiVienID: 21,
        NgayDat: vnTimestamp('2026-12-18', '10:00:00'),
        TrangThai: 'CONFIRMED',
        GhiChu: 'Kiểm tra chỉ số sức mạnh Powerlifting.',
      },
      {
        PTID: 1,
        NgayLam: '2026-12-21',
        GioBatDau: '18:00:00',
        GioKetThuc: '19:00:00',
        HoiVienID: 1,
        NgayDat: vnTimestamp('2026-12-18', '15:45:00'),
        TrangThai: 'CONFIRMED',
        GhiChu: 'Tập lưng xô và tay trước.',
      },
      {
        PTID: 6,
        NgayLam: '2026-12-22',
        GioBatDau: '08:00:00',
        GioKetThuc: '09:00:00',
        HoiVienID: 4,
        NgayDat: vnTimestamp('2026-12-19', '08:00:00'),
        TrangThai: 'PENDING',
        GhiChu: 'Đặt lịch Yoga buổi sáng chờ xác nhận.',
      },
    ];

    for (const item of bookedPtSpec) {
      const LichPTID = await insertRow('lichpt', 'LichPTID', {
        PTID: item.PTID,
        NgayLam: item.NgayLam,
        GioBatDau: item.GioBatDau,
        GioKetThuc: item.GioKetThuc,
        TrangThai: 'BOOKED',
      });
      track('lichpt');

      const basePrice = ptPrices.get(item.PTID);
      const discount = item.DiscountPercent
        ? Math.round((basePrice * item.DiscountPercent) / 100)
        : 0;
      const ThuePTID = await insertRow('thuept', 'ThuePTID', {
        HoiVienID: item.HoiVienID,
        PTID: item.PTID,
        LichPTID,
        NgayDat: item.NgayDat,
        GiaThue: basePrice - discount,
        TrangThai: item.TrangThai,
        GhiChu: item.GhiChu,
      });
      track('thuept');

      if (discount && item.KhuyenMaiID) {
        await insertRow('apdungkhuyenmaipt', 'ApDungKhuyenMaiID', {
          KhuyenMaiID: item.KhuyenMaiID,
          ThuePTID,
          SoTienGiam: discount,
          NgayApDung: item.NgayDat,
        });
        track('apdungkhuyenmaipt');
      }

      if (item.TrangThai !== 'COMPLETED' && [21, 1, 4].includes(item.HoiVienID)) {
        const ptName = ptRows.find((p) => Number(p.PTID) === item.PTID).HoTen;
        notifications.push({
          TaiKhoanID: memberMap.get(item.HoiVienID).TaiKhoanID,
          Loai: 'PT_BOOKING',
          DanhMuc: 'SCHEDULE',
          TieuDe:
            item.TrangThai === 'CONFIRMED'
              ? 'Lịch tập PT đã được xác nhận'
              : 'Đã gửi yêu cầu đặt lịch PT',
          NoiDung: `Lịch PT #${ThuePTID} với ${ptName} ngày ${item.NgayLam} (${item.GioBatDau.slice(0, 5)}).`,
          DoUuTien: 'NORMAL',
          ActionType: 'PT',
          ActionPayload: JSON.stringify({ ThuePTID }),
          NgayTao: item.NgayDat,
          NgayDoc: null,
        });
      }
    }

    const availableSlotsSpec = [
      [1, '2026-12-19', '15:00:00', '16:00:00'],
      [2, '2026-12-19', '18:00:00', '19:00:00'],
      [5, '2026-12-20', '08:00:00', '09:00:00'],
      [6, '2026-12-20', '16:00:00', '17:00:00'],
      [22, '2026-12-20', '18:00:00', '19:00:00'],
      [1, '2026-12-21', '08:00:00', '09:00:00'],
      [2, '2026-12-21', '15:00:00', '16:00:00'],
      [5, '2026-12-22', '17:00:00', '18:00:00'],
      [22, '2026-12-22', '19:00:00', '20:00:00'],
      [1, '2026-12-23', '08:00:00', '09:00:00'],
      [6, '2026-12-23', '16:00:00', '17:00:00'],
      [2, '2026-12-24', '18:00:00', '19:00:00'],
    ];
    for (const [PTID, NgayLam, GioBatDau, GioKetThuc] of availableSlotsSpec) {
      await insertRow('lichpt', 'LichPTID', {
        PTID,
        NgayLam,
        GioBatDau,
        GioKetThuc,
        TrangThai: 'AVAILABLE',
      });
      track('lichpt');
    }

    // 10. QR codes & Check-ins (historical CHECKED_OUT + today 2026-12-19 CHECKED_OUT & CHECKED_IN)
    const checkinsSpec = [
      { HoiVienID: 21, d: '2026-12-11', inT: '18:05:00', outT: '19:20:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 1, d: '2026-12-11', inT: '18:30:00', outT: '19:45:00', status: 'CHECKED_OUT', method: 'FACE' },
      { HoiVienID: 2, d: '2026-12-12', inT: '07:00:00', outT: '08:10:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 21, d: '2026-12-13', inT: '17:45:00', outT: '19:00:00', status: 'CHECKED_OUT', method: 'FACE' },
      { HoiVienID: 22, d: '2026-12-14', inT: '19:00:00', outT: '20:15:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 3, d: '2026-12-15', inT: '06:30:00', outT: '07:45:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 21, d: '2026-12-15', inT: '18:15:00', outT: '19:35:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 4, d: '2026-12-16', inT: '17:30:00', outT: '18:45:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 1, d: '2026-12-17', inT: '18:00:00', outT: '19:10:00', status: 'CHECKED_OUT', method: 'FACE' },
      { HoiVienID: 25, d: '2026-12-17', inT: '07:15:00', outT: '08:20:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 5, d: '2026-12-18', inT: '18:20:00', outT: '19:30:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 21, d: '2026-12-18', inT: '19:10:00', outT: '20:25:00', status: 'CHECKED_OUT', method: 'FACE' },
      // Today 2026-12-19
      { HoiVienID: 3, d: '2026-12-19', inT: '06:20:00', outT: '07:35:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 4, d: '2026-12-19', inT: '06:45:00', outT: '07:55:00', status: 'CHECKED_OUT', method: 'QR' },
      { HoiVienID: 1, d: '2026-12-19', inT: '08:05:00', outT: null, status: 'CHECKED_IN', method: 'QR' },
      { HoiVienID: 21, d: '2026-12-19', inT: '08:20:00', outT: null, status: 'CHECKED_IN', method: 'FACE' },
    ];

    for (let i = 0; i < checkinsSpec.length; i += 1) {
      const c = checkinsSpec[i];
      let MaQRID = null;
      if (c.method === 'QR') {
        const expTime = `${c.inT.slice(0, 2)}:${String(
          Math.min(59, Number(c.inT.slice(3, 5)) + 5)
        ).padStart(2, '0')}:00`;
        MaQRID = await insertRow('maqr', 'MaQRID', {
          MaCode: `QR-SEED-20261219-${String(i + 1).padStart(2, '0')}-${crypto.randomBytes(4).toString('hex')}`,
          NgayTao: vnTimestamp(c.d, c.inT),
          NgayHetHan: vnTimestamp(c.d, expTime),
          TrangThai: 'EXPIRED',
        });
        track('maqr');
      }
      await insertRow('checkin', 'CheckInID', {
        HoiVienID: c.HoiVienID,
        MaQRID,
        ThoiGianCheckIn: vnTimestamp(c.d, c.inT),
        ThoiGianCheckOut: c.outT ? vnTimestamp(c.d, c.outT) : null,
        TrangThai: c.status,
        PhuongThuc: c.method,
      });
      track('checkin');
    }

    // 11. Notification preferences & notifications
    const notifAccountIds = [...new Set([
      ...targetMemberIds.map((id) => Number(memberMap.get(id).TaiKhoanID)),
      11,
      12,
    ])];
    for (const TaiKhoanID of notifAccountIds) {
      await insertRow('caidatthongbao', null, {
        TaiKhoanID,
        PushEnabled: true,
        EmailEnabled: true,
        SmsEnabled: false,
        PtReminderEnabled: true,
        PromotionEnabled: true,
        TransactionEnabled: true,
        SystemEnabled: true,
      });
      track('caidatthongbao');
    }

    for (const n of notifications) {
      await insertRow('thongbao', 'ThongBaoID', n);
      track('thongbao');
    }

    // 12. Reset identity sequences & run strict in-transaction audit checks
    const sequenceTables = [
      ['kho', 'KhoID'],
      ['danhmuc', 'DanhMucID'],
      ['sanpham', 'SanPhamID'],
      ['phieunhap', 'PhieuNhapID'],
      ['chitietphieunhap', 'ChiTietPhieuNhapID'],
      ['dangkygoitap', 'DangKyID'],
      ['apdungkhuyenmaigoitap', 'ApDungKhuyenMaiID'],
      ['donhang', 'DonHangID'],
      ['chitietdonhang', 'ChiTietDonHangID'],
      ['apdungkhuyenmaidonhang', 'ApDungKhuyenMaiID'],
      ['thanhtoan', 'ThanhToanID'],
      ['hoadon', 'HoaDonID'],
      ['giohang', 'GioHangID'],
      ['chitietgiohang', 'ChiTietGioHangID'],
      ['lichpt', 'LichPTID'],
      ['thuept', 'ThuePTID'],
      ['apdungkhuyenmaipt', 'ApDungKhuyenMaiID'],
      ['maqr', 'MaQRID'],
      ['checkin', 'CheckInID'],
      ['thongbao', 'ThongBaoID'],
    ];
    for (const [table, col] of sequenceTables) {
      await conn.query(
        `SELECT setval(
          pg_get_serial_sequence('public."${table}"', '${col}'),
          COALESCE((SELECT MAX("${col}") FROM public."${table}"), 1),
          EXISTS (SELECT 1 FROM public."${table}")
        )`
      );
    }

    const [[khoCheck]] = await conn.query('SELECT COUNT(*)::int AS n FROM kho');
    assert.equal(khoCheck.n, 1, 'Phải có đúng 1 kho');

    const [[negStock]] = await conn.query(
      'SELECT COUNT(*)::int AS n FROM tonkho WHERE "SoLuongTon" < 0'
    );
    assert.equal(negStock.n, 0, 'Tồn kho không được âm');

    const [[badOrders]] = await conn.query(`
      SELECT COUNT(*)::int AS n
      FROM donhang d
      JOIN shopcheckout sc ON sc."DonHangID" = d."DonHangID"
      JOIN thanhtoan tt ON tt."ThanhToanID" = sc."ThanhToanID"
      WHERE d."TongTien" <> tt."SoTien"
         OR d."TongTien" <> (
           SELECT COALESCE(SUM(cd."ThanhTien"), 0) FROM chitietdonhang cd WHERE cd."DonHangID" = d."DonHangID"
         ) - COALESCE((
           SELECT SUM(km."SoTienGiam") FROM apdungkhuyenmaidonhang km WHERE km."DonHangID" = d."DonHangID"
         ), 0) + sc."PhiVanChuyen"
    `);
    assert.equal(badOrders.n, 0, 'Tổng tiền đơn hàng phải khớp chi tiết, giảm giá và ship');

    const [[badReceipts]] = await conn.query(`
      SELECT COUNT(*)::int AS n
      FROM phieunhap p
      WHERE p."TongTien" <> (
        SELECT COALESCE(SUM(cp."ThanhTien"), 0) FROM chitietphieunhap cp WHERE cp."PhieuNhapID" = p."PhieuNhapID"
      )
    `);
    assert.equal(badReceipts.n, 0, 'Tổng tiền phiếu nhập phải khớp chi tiết');

    if (APPLY) {
      await conn.commit();
      console.log(JSON.stringify({ committed: true, createdCounts }, null, 2));
    } else {
      await conn.rollback();
      console.log(JSON.stringify({ dryRun: true, rolledBack: true, wouldCreate: createdCounts }, null, 2));
    }
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
    await db.end();
  }
}

main().catch((err) => {
  console.error('SEED_ERROR:', err.message);
  process.exitCode = 1;
});
