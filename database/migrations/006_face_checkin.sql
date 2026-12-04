-- Migration: Face Recognition Check-In support for QA-Gym
-- Adds face embedding storage, check-in face settings, recognition logs,
-- daily exit tracking, and idempotent checkin column updates.

CREATE TABLE IF NOT EXISTS cauhinhcheckin (
  ConfigID TINYINT PRIMARY KEY,
  FaceMode ENUM('OFF', 'FACE_VERIFY', 'FACE_AUTO') NOT NULL DEFAULT 'OFF',
  QrEnabled TINYINT(1) NOT NULL DEFAULT 1,
  SimilarityThreshold DECIMAL(5,2) NOT NULL DEFAULT 70.00,
  DistanceThreshold DECIMAL(6,4) NOT NULL DEFAULT 0.5500,
  AutoCapture TINYINT(1) NOT NULL DEFAULT 1,
  RequiredStableHits INT NOT NULL DEFAULT 2,
  CooldownSeconds INT NOT NULL DEFAULT 5,
  UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

SET @cauhinh_qr_col_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cauhinhcheckin' AND COLUMN_NAME = 'QrEnabled'
  ),
  'SELECT 1',
  'ALTER TABLE cauhinhcheckin ADD COLUMN QrEnabled TINYINT(1) NOT NULL DEFAULT 1 AFTER FaceMode'
);
PREPARE cauhinh_qr_col_stmt FROM @cauhinh_qr_col_sql;
EXECUTE cauhinh_qr_col_stmt;
DEALLOCATE PREPARE cauhinh_qr_col_stmt;

INSERT IGNORE INTO cauhinhcheckin
  (ConfigID, FaceMode, QrEnabled, SimilarityThreshold, DistanceThreshold, AutoCapture, RequiredStableHits, CooldownSeconds)
VALUES
  (1, 'OFF', 1, 70.00, 0.5500, 1, 2, 5);

CREATE TABLE IF NOT EXISTS hoivienkhuonmat (
  HoiVienID INT PRIMARY KEY,
  EmbeddingJson LONGTEXT NOT NULL,
  AnhNguon VARCHAR(255) NULL,
  UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT FK_HoiVienKhuonMat_HoiVien
    FOREIGN KEY (HoiVienID)
    REFERENCES hoivien(HoiVienID)
    ON DELETE CASCADE
    ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS nhatkynhandien (
  LogID INT AUTO_INCREMENT PRIMARY KEY,
  HoiVienID INT NULL,
  KetQua ENUM('SUCCESS', 'REJECTED') NOT NULL,
  DoTuongDong DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  KhoangCach DECIMAL(6,4) NOT NULL DEFAULT 1.0000,
  LyDo VARCHAR(255) NOT NULL,
  CheDo VARCHAR(30) NOT NULL DEFAULT 'FACE_VERIFY',
  ThoiGian DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX IX_NhatKyNhanDien_ThoiGian (ThoiGian),
  CONSTRAINT FK_NhatKyNhanDien_HoiVien
    FOREIGN KEY (HoiVienID)
    REFERENCES hoivien(HoiVienID)
    ON DELETE SET NULL
    ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS demkhachngay (
  Ngay DATE PRIMARY KEY,
  SoKhachRa INT NOT NULL DEFAULT 0,
  UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

SET @checkin_qr_nullable_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkin' AND COLUMN_NAME = 'MaQRID' AND IS_NULLABLE = 'NO'
  ),
  'ALTER TABLE checkin MODIFY COLUMN MaQRID INT NULL',
  'SELECT 1'
);
PREPARE checkin_qr_nullable_stmt FROM @checkin_qr_nullable_sql;
EXECUTE checkin_qr_nullable_stmt;
DEALLOCATE PREPARE checkin_qr_nullable_stmt;

SET @checkin_method_col_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'checkin' AND COLUMN_NAME = 'PhuongThuc'
  ),
  'SELECT 1',
  'ALTER TABLE checkin ADD COLUMN PhuongThuc VARCHAR(20) NOT NULL DEFAULT ''QR'' AFTER TrangThai'
);
PREPARE checkin_method_col_stmt FROM @checkin_method_col_sql;
EXECUTE checkin_method_col_stmt;
DEALLOCATE PREPARE checkin_method_col_stmt;
