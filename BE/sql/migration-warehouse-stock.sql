-- Upgrade databases created before warehouse stock tracking.
-- Safe and idempotent on repeated execution.
CREATE TABLE IF NOT EXISTS tonkho (
  KhoID INT NOT NULL,
  SanPhamID INT NOT NULL,
  SoLuongTon INT NOT NULL DEFAULT 0,
  NgayCapNhat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (KhoID, SanPhamID),
  CONSTRAINT FK_TonKho_Kho FOREIGN KEY (KhoID) REFERENCES kho(KhoID)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT FK_TonKho_SanPham FOREIGN KEY (SanPhamID) REFERENCES sanpham(SanPhamID)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Nullable because historical orders do not record their fulfillment warehouse.
SET @shopcheckout_kho_col_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shopcheckout' AND COLUMN_NAME = 'KhoID'
  ),
  'SELECT 1',
  'ALTER TABLE shopcheckout ADD COLUMN KhoID INT NULL AFTER HoiVienID'
);
PREPARE shopcheckout_kho_col_stmt FROM @shopcheckout_kho_col_sql;
EXECUTE shopcheckout_kho_col_stmt;
DEALLOCATE PREPARE shopcheckout_kho_col_stmt;

SET @shopcheckout_kho_fk_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shopcheckout'
      AND COLUMN_NAME = 'KhoID' AND REFERENCED_TABLE_NAME = 'kho'
  ),
  'SELECT 1',
  'ALTER TABLE shopcheckout ADD CONSTRAINT FK_ShopCheckout_Kho FOREIGN KEY (KhoID) REFERENCES kho(KhoID) ON DELETE RESTRICT ON UPDATE CASCADE'
);
PREPARE shopcheckout_kho_fk_stmt FROM @shopcheckout_kho_fk_sql;
EXECUTE shopcheckout_kho_fk_stmt;
DEALLOCATE PREPARE shopcheckout_kho_fk_stmt;

-- Only initialize previously untracked rows; never overwrite current stock.
INSERT INTO tonkho (KhoID, SanPhamID, SoLuongTon)
SELECT p.KhoID, c.SanPhamID, SUM(c.SoLuong)
FROM phieunhap p
JOIN chitietphieunhap c ON c.PhieuNhapID = p.PhieuNhapID
LEFT JOIN tonkho t ON t.KhoID = p.KhoID AND t.SanPhamID = c.SanPhamID
WHERE p.TrangThai = 'COMPLETED' AND t.KhoID IS NULL
GROUP BY p.KhoID, c.SanPhamID;
