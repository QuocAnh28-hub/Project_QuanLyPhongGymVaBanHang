# QA-Gym — Hướng dẫn Giai đoạn 1: Supabase PostgreSQL Schema & ETL

Thư mục `supabase/` và script `database/supabase/migrate-mysql-to-postgres.js` chứa toàn bộ hạ tầng chuyển đổi dữ liệu từ **MySQL (`CSDL.sql`)** sang **Supabase PostgreSQL**.

## 1. Cấu trúc tệp
- [supabase/config.toml](../../supabase/config.toml): Cấu hình Supabase CLI cục bộ & seed path.
- [supabase/migrations/202612170001_initial_schema.sql](../../supabase/migrations/202612170001_initial_schema.sql): Toàn bộ 36 bảng lõi + `revoked_tokens`, `taikhoan.TokenVersion`, CHECK constraints, foreign keys, indexes và triggers `UpdatedAt`/`NgayCapNhat`.
- [supabase/migrations/202612170002_maintenance_cron.sql](../../supabase/migrations/202612170002_maintenance_cron.sql): Các hàm `close_stale_previous_days`, `expire_elapsed_subscriptions`, `cleanup_expired_revoked_tokens`, `run_scheduled_maintenance` (múi giờ `Asia/Ho_Chi_Minh`) và đăng ký `pg_cron` mỗi phút.
- [supabase/seed.sql](../../supabase/seed.sql): Dữ liệu khởi tạo idempotent (`goitap`, `goitapthoihan`, `quyenloigoitap`, `khuyenmai` `NEONGYM2026`, `cauhinhcheckin`).
- [migrate-mysql-to-postgres.js](./migrate-mysql-to-postgres.js): Script ETL đổ dữ liệu 36 bảng từ MySQL sang Supabase PostgreSQL theo đúng thứ tự khóa ngoại và tự động `setval` sequence.

## 2. Quy ước tương thích Schema
- **Tên bảng:** chữ thường (`taikhoan`, `goitapthoihan`, `quyenloigoitap`...).
- **Tên cột:** giữ nguyên PascalCase/camelCase trong dấu ngoặc kép (`"TaiKhoanID"`, `"HoTen"`, `"TrangThai"`) để các API ở `BE`, `Website` và `Mobile` giữ nguyên contract JSON sau khi chuyển driver.

## 3. Các bước chạy trên Supabase thật

### Bước 1: Áp dụng schema lên Supabase
Dùng Supabase CLI:
```bash
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
```
Hoặc chạy lần lượt nội dung `202612170001_initial_schema.sql`, `202612170002_maintenance_cron.sql`, và `seed.sql` trong **Supabase Dashboard -> SQL Editor**.

### Bước 2: Chuẩn bị driver & chuỗi kết nối
Trong `BE/.env`, điền `SUPABASE_DB_URL` (lấy chuỗi **Session/Direct connection** hoặc Transaction Pooler từ Supabase Dashboard -> Project Settings -> Database).
Nếu chưa cài driver PostgreSQL trong `BE/`:
```bash
npm --prefix BE install postgres
```

### Bước 3: Kiểm thử & Đổ dữ liệu từ MySQL sang Supabase
1. Kiểm tra nguồn MySQL (không ghi vào Supabase):
   ```bash
   node database/supabase/migrate-mysql-to-postgres.js --dry-run
   ```
2. Chạy ETL chuyển dữ liệu & reset toàn bộ sequences:
   ```bash
   node database/supabase/migrate-mysql-to-postgres.js
   ```
3. Đối chiếu lại số dòng sau khi chuyển:
   ```bash
   node database/supabase/migrate-mysql-to-postgres.js --verify-only
   ```
