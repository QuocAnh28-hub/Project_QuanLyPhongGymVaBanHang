-- Schema consistency & Phase 2 business alignment migration.
-- Idempotent for MySQL 8.0+ on both Windows and Linux (lower_case_table_names=0).

-- 1) Category-to-warehouse mapping (replaces hardcoded product name regexes)
SET @danhmuc_kho_col_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'danhmuc' AND COLUMN_NAME = 'KhoID'
  ),
  'SELECT 1',
  'ALTER TABLE danhmuc ADD COLUMN KhoID INT NULL AFTER MoTa'
);
PREPARE danhmuc_kho_col_stmt FROM @danhmuc_kho_col_sql;
EXECUTE danhmuc_kho_col_stmt;
DEALLOCATE PREPARE danhmuc_kho_col_stmt;

SET @danhmuc_kho_fk_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'danhmuc'
      AND COLUMN_NAME = 'KhoID' AND REFERENCED_TABLE_NAME = 'kho'
  ),
  'SELECT 1',
  'ALTER TABLE danhmuc ADD CONSTRAINT FK_DanhMuc_Kho FOREIGN KEY (KhoID) REFERENCES kho(KhoID) ON DELETE SET NULL ON UPDATE CASCADE'
);
PREPARE danhmuc_kho_fk_stmt FROM @danhmuc_kho_fk_sql;
EXECUTE danhmuc_kho_fk_stmt;
DEALLOCATE PREPARE danhmuc_kho_fk_stmt;

-- Auto-bind unconfigured categories if standard warehouses exist.
UPDATE danhmuc d
JOIN kho k ON k.TenKho = 'Kho thực phẩm' AND k.TrangThai = 'ACTIVE'
SET d.KhoID = k.KhoID
WHERE d.KhoID IS NULL
  AND (LOWER(d.TenDanhMuc) LIKE '%thực phẩm%' OR LOWER(d.TenDanhMuc) LIKE '%thuc pham%' OR LOWER(d.TenDanhMuc) LIKE '%đồ uống%' OR LOWER(d.TenDanhMuc) LIKE '%nước%');

UPDATE danhmuc d
JOIN kho k ON k.TenKho = 'Kho đồ tập' AND k.TrangThai = 'ACTIVE'
SET d.KhoID = k.KhoID
WHERE d.KhoID IS NULL
  AND (LOWER(d.TenDanhMuc) LIKE '%phụ kiện%' OR LOWER(d.TenDanhMuc) LIKE '%đồ tập%' OR LOWER(d.TenDanhMuc) LIKE '%dụng cụ%' OR LOWER(d.TenDanhMuc) LIKE '%trang bị%');

-- 2) Per-item fulfillment warehouse on chitietdonhang (supports mixed orders cleanly)
SET @ctdh_kho_col_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chitietdonhang' AND COLUMN_NAME = 'KhoID'
  ),
  'SELECT 1',
  'ALTER TABLE chitietdonhang ADD COLUMN KhoID INT NULL AFTER SanPhamID'
);
PREPARE ctdh_kho_col_stmt FROM @ctdh_kho_col_sql;
EXECUTE ctdh_kho_col_stmt;
DEALLOCATE PREPARE ctdh_kho_col_stmt;

SET @ctdh_kho_fk_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chitietdonhang'
      AND COLUMN_NAME = 'KhoID' AND REFERENCED_TABLE_NAME = 'kho'
  ),
  'SELECT 1',
  'ALTER TABLE chitietdonhang ADD CONSTRAINT FK_ChiTietDonHang_Kho FOREIGN KEY (KhoID) REFERENCES kho(KhoID) ON DELETE SET NULL ON UPDATE CASCADE'
);
PREPARE ctdh_kho_fk_stmt FROM @ctdh_kho_fk_sql;
EXECUTE ctdh_kho_fk_stmt;
DEALLOCATE PREPARE ctdh_kho_fk_stmt;

-- Backfill historical order line warehouses only when unambiguous (category or single-order warehouse).
UPDATE chitietdonhang c
JOIN sanpham s ON s.SanPhamID = c.SanPhamID
JOIN danhmuc d ON d.DanhMucID = s.DanhMucID
SET c.KhoID = d.KhoID
WHERE c.KhoID IS NULL AND d.KhoID IS NOT NULL;

UPDATE chitietdonhang c
JOIN shopcheckout x ON x.DonHangID = c.DonHangID
SET c.KhoID = x.KhoID
WHERE c.KhoID IS NULL AND x.KhoID IS NOT NULL;

-- 3) Backfill missing invoices for previously confirmed package payments
-- (replaces hidden INSERT IGNORE previously inside GET /thanhtoan).
INSERT IGNORE INTO hoadon (ThanhToanID, NhanVienID, NgayLap, TongTien, TrangThai)
SELECT tt.ThanhToanID, tt.NhanVienID, tt.NgayThanhToan, tt.SoTien, 'ACTIVE'
FROM thanhtoan tt
LEFT JOIN hoadon hd ON hd.ThanhToanID = tt.ThanhToanID
WHERE tt.TrangThai = 'SUCCESS'
  AND tt.DangKyID IS NOT NULL
  AND hd.HoaDonID IS NULL;
