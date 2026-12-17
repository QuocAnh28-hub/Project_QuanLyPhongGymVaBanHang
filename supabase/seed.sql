-- =============================================================================
-- QA-Gym -> Supabase PostgreSQL Idempotent Seed Data
-- Aligned with database/seeds/package_details_seed.sql & package_registration_seed.sql
-- Safe to run multiple times on a clean or already-seeded Supabase database.
-- =============================================================================

-- 1) Base membership packages (ensures clean DB satisfies GoiTapThoiHan / QuyenLoiGoiTap FKs)
INSERT INTO public.goitap ("GoiTapID", "TenGoi", "MoTa", "ThoiHan", "Gia", "TrangThai")
VALUES
  (1, 'Silver Pass', 'Gói tập tiêu chuẩn khung giờ 08:00 - 16:00 hằng ngày.', 30, 490000.00, 'ACTIVE'),
  (2, 'Gold VIP', 'Gói tập mở rộng khung giờ 06:00 - 22:00 kèm Group-X, Yoga, Sauna & InBody.', 30, 815000.00, 'ACTIVE'),
  (3, 'Diamond All-Access Pass', 'Trải nghiệm huấn luyện đỉnh cao 24/7 với đầy đủ đặc quyền VIP.', 30, 1850000.00, 'ACTIVE'),
  (4, 'Student Pass', 'Gói ưu đãi học sinh - sinh viên khung giờ 08:00 - 17:00.', 30, 350000.00, 'ACTIVE')
ON CONFLICT ("GoiTapID") DO NOTHING;

SELECT setval(
  pg_get_serial_sequence('public.goitap', 'GoiTapID'),
  COALESCE((SELECT MAX("GoiTapID") FROM public.goitap), 1),
  EXISTS (SELECT 1 FROM public.goitap)
);

-- 2) Package durations (GoiTapThoiHan)
INSERT INTO public.goitapthoihan
  ("GoiTapID", "SoThang", "ThangTang", "GiaGoc", "GiaBan", "TrangThai")
VALUES
  -- Silver
  (1, 1,  0,   490000.00,   490000.00, 'ACTIVE'),
  (1, 3,  0,  1470000.00,  1440000.00, 'ACTIVE'),
  (1, 6,  0,  2940000.00,  2840000.00, 'ACTIVE'),
  (1, 12, 0,  5880000.00,  5580000.00, 'ACTIVE'),
  -- Gold
  (2, 1,  0,   815000.00,   815000.00, 'ACTIVE'),
  (2, 3,  0,  2445000.00,  2415000.00, 'ACTIVE'),
  (2, 6,  0,  4890000.00,  4790000.00, 'ACTIVE'),
  (2, 12, 0,  9780000.00,  9480000.00, 'ACTIVE'),
  -- Diamond
  (3, 1,  0,  1850000.00,  1850000.00, 'ACTIVE'),
  (3, 3,  0,  5550000.00,  4770000.00, 'ACTIVE'),
  (3, 6,  0, 11100000.00,  8520000.00, 'ACTIVE'),
  (3, 12, 2, 15480000.00, 10990000.00, 'ACTIVE'),
  -- Student
  (4, 1,  0,   350000.00,   350000.00, 'ACTIVE'),
  (4, 3,  0,  1050000.00,  1020000.00, 'ACTIVE'),
  (4, 6,  0,  2100000.00,  2000000.00, 'ACTIVE'),
  (4, 12, 0,  4200000.00,  3900000.00, 'ACTIVE')
ON CONFLICT ("GoiTapID", "SoThang") DO UPDATE SET
  "ThangTang" = EXCLUDED."ThangTang",
  "GiaGoc" = EXCLUDED."GiaGoc",
  "GiaBan" = EXCLUDED."GiaBan",
  "TrangThai" = EXCLUDED."TrangThai";

-- 3) Package privileges (QuyenLoiGoiTap)
INSERT INTO public.quyenloigoitap
  ("GoiTapID", "MaQuyenLoi", "TenQuyenLoi", "MoTa", "SoLuong", "ThuTu", "TrangThai")
VALUES
  -- Silver
  (1, 'ACCESS_HOURS', 'Tập 08:00 - 16:00', 'Khung giờ truy cập tiêu chuẩn dành cho Silver Pass.', NULL, 1, 'ACTIVE'),
  (1, 'GYM_FLOOR', 'Phòng tập tạ máy & cardio', 'Sử dụng khu tạ máy và cardio.', NULL, 2, 'ACTIVE'),
  (1, 'SMART_LOCKER', 'Tủ đồ cá nhân', 'Sử dụng tủ đồ trong thời gian tập.', NULL, 3, 'ACTIVE'),
  (1, 'SHOWER', 'Phòng tắm', 'Sử dụng khu phòng tắm của câu lạc bộ.', NULL, 4, 'ACTIVE'),
  -- Gold
  (2, 'ACCESS_HOURS', 'Tập 06:00 - 22:00', 'Khung giờ truy cập mở rộng dành cho Gold VIP.', NULL, 1, 'ACTIVE'),
  (2, 'GROUP_X', 'Group-X', 'Tham gia các lớp Group-X theo lịch.', NULL, 2, 'ACTIVE'),
  (2, 'YOGA', 'Yoga', 'Tham gia các lớp Yoga theo lịch.', NULL, 3, 'ACTIVE'),
  (2, 'SAUNA', 'Sauna', 'Sử dụng khu Sauna.', NULL, 4, 'ACTIVE'),
  (2, 'INBODY', 'InBody', 'Theo dõi chỉ số cơ thể bằng InBody.', NULL, 5, 'ACTIVE'),
  -- Diamond
  (3, 'CHECKIN_24_7', 'Tập luyện không giới hạn 24/7', 'Tự do check-in bất kỳ lúc nào tại QA-Gym.', NULL, 1, 'ACTIVE'),
  (3, 'PT_SESSION', '03 Buổi tập chuyên sâu 1-1', 'Huấn luyện cá nhân hoá cùng HLV Pro Master.', 3, 2, 'ACTIVE'),
  (3, 'INBODY', 'Phân tích InBody 770 miễn phí', 'Theo dõi tỷ lệ mỡ, cơ nạc và các chỉ số cơ thể.', NULL, 3, 'ACTIVE'),
  (3, 'GUEST_PASS', 'Đi cùng 01 bạn đồng hành', 'Quyền lợi khách đi cùng theo chính sách Diamond.', 4, 4, 'ACTIVE'),
  (3, 'SAUNA', 'Tổ hợp Sauna Đá Muối Himalaya', 'Sử dụng khu Sauna và tiện ích phục hồi.', NULL, 5, 'ACTIVE'),
  (3, 'DETOX', 'Nước Detox, Khăn tập & tiện ích hằng ngày', 'Quyền lợi phục vụ hằng ngày cho hội viên Diamond.', NULL, 6, 'ACTIVE'),
  (3, 'PRO_SHOP_DISCOUNT', 'Giảm 15% tại QA Pro Shop', 'Ưu đãi dành cho sản phẩm tại QA Pro Shop.', NULL, 7, 'ACTIVE'),
  (3, 'GROUP_X', 'Group-X', 'Tham gia các lớp Group-X theo lịch.', NULL, 8, 'ACTIVE'),
  (3, 'YOGA', 'Yoga', 'Tham gia các lớp Yoga theo lịch.', NULL, 9, 'ACTIVE'),
  (3, 'SMART_LOCKER', 'Smart Locker', 'Sử dụng tủ locker thông minh.', NULL, 10, 'ACTIVE'),
  -- Student
  (4, 'ACCESS_HOURS', 'Tập 08:00 - 17:00', 'Khung giờ dành cho gói Student / HSSV.', NULL, 1, 'ACTIVE'),
  (4, 'GYM_FLOOR', 'Phòng tập tạ máy & cardio', 'Sử dụng khu tạ máy và cardio.', NULL, 2, 'ACTIVE'),
  (4, 'SMART_LOCKER', 'Tủ đồ cá nhân', 'Sử dụng tủ đồ trong thời gian tập.', NULL, 3, 'ACTIVE')
ON CONFLICT ("GoiTapID", "MaQuyenLoi") DO UPDATE SET
  "TenQuyenLoi" = EXCLUDED."TenQuyenLoi",
  "MoTa" = EXCLUDED."MoTa",
  "SoLuong" = EXCLUDED."SoLuong",
  "ThuTu" = EXCLUDED."ThuTu",
  "TrangThai" = EXCLUDED."TrangThai";

-- 4) Promotions aligned with Mobile voucher
INSERT INTO public.khuyenmai
  ("MaKhuyenMai", "TenKhuyenMai", "PhanTramGiam", "SoTienGiam", "NgayBatDau", "NgayKetThuc", "DieuKien", "TrangThai")
VALUES (
  'NEONGYM2026',
  'Ưu đãi QA-Gym 2026',
  0.00,
  500000.00,
  '2026-01-01 00:00:00+07'::timestamptz,
  '2026-12-31 23:59:59+07'::timestamptz,
  'Voucher cố định 500.000đ dùng để đồng bộ flow Mobile hiện tại.',
  'ACTIVE'
)
ON CONFLICT ("MaKhuyenMai") DO UPDATE SET
  "TenKhuyenMai" = EXCLUDED."TenKhuyenMai",
  "PhanTramGiam" = EXCLUDED."PhanTramGiam",
  "SoTienGiam" = EXCLUDED."SoTienGiam",
  "NgayBatDau" = EXCLUDED."NgayBatDau",
  "NgayKetThuc" = EXCLUDED."NgayKetThuc",
  "DieuKien" = EXCLUDED."DieuKien",
  "TrangThai" = EXCLUDED."TrangThai";

-- 5) Default check-in config
INSERT INTO public.cauhinhcheckin (
  "ConfigID", "FaceMode", "QrEnabled", "SimilarityThreshold",
  "DistanceThreshold", "AutoCapture", "RequiredStableHits", "CooldownSeconds"
)
VALUES (1, 'OFF', TRUE, 70.00, 0.5500, TRUE, 2, 5)
ON CONFLICT ("ConfigID") DO NOTHING;
