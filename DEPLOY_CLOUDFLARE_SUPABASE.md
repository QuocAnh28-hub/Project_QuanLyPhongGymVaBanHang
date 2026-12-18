# QA-Gym — Hướng dẫn Triển khai Supabase + Cloudflare (Giai đoạn 1–5)

Tài liệu tổng hợp quy trình đưa toàn bộ hệ thống **QA-Gym** (`BE`, `Website`, `Mobile`, `Database/Media`) lên **Supabase** và **Cloudflare**.

---

## 1. Kiến trúc đích

| Thành phần | Hạ tầng chạy | Tệp cấu hình chính |
|---|---|---|
| **Database & pg_cron** | Supabase PostgreSQL (Transaction Pooler `:6543`) | [supabase/migrations/202612170001_initial_schema.sql](./supabase/migrations/202612170001_initial_schema.sql), [202612170002_maintenance_cron.sql](./supabase/migrations/202612170002_maintenance_cron.sql), [supabase/seed.sql](./supabase/seed.sql) |
| **Media Storage / CDN** | Cloudflare R2 (`MEDIA_BUCKET`) hoặc Supabase Storage (`qa-gym-media`) | [supabase/migrations/202612170003_storage_bucket.sql](./supabase/migrations/202612170003_storage_bucket.sql), [BE/common/cloud-storage.js](./BE/common/cloud-storage.js) |
| **Backend API** | Cloudflare Workers (`qa-gym-api`, Hono + Hyperdrive + KV + R2 + Cron) | [BE/src/worker.mjs](./BE/src/worker.mjs), [BE/wrangler.toml](./BE/wrangler.toml), [BE/.dev.vars.example](./BE/.dev.vars.example) |
| **Admin Website** | Cloudflare Pages (`qa-gym-web`, Vite + React) | [Website/wrangler.toml](./Website/wrangler.toml), [Website/public/_redirects](./Website/public/_redirects), [Website/public/_headers](./Website/public/_headers), [Website/.env.example](./Website/.env.example) |
| **Mobile PWA** | Cloudflare Pages (`qa-gym-mobile`, Vite + React PWA) | [Mobile/wrangler.toml](./Mobile/wrangler.toml), [Mobile/public/manifest.webmanifest](./Mobile/public/manifest.webmanifest), [Mobile/public/sw.js](./Mobile/public/sw.js), [Mobile/.env.example](./Mobile/.env.example) |
| **CI/CD & Smoke Test** | GitHub Actions + `smoke-live.mjs` | [.github/workflows/ci.yml](./.github/workflows/ci.yml), [BE/scripts/smoke-live.mjs](./BE/scripts/smoke-live.mjs) |

---

## 2. Bước 1 — Khởi tạo Supabase & Chuyển dữ liệu (DB + Media)

1. **Áp dụng migration & seed lên Supabase:**
   ```bash
   npx supabase link --project-ref <PROJECT_REF>
   npx supabase db push
   ```
   *(Hoặc chạy tuần tự `202612170001_initial_schema.sql`, `202612170002_maintenance_cron.sql`, `202612170003_storage_bucket.sql` và `supabase/seed.sql` trong Supabase SQL Editor).*

2. **Chuyển dữ liệu MySQL -> Supabase PostgreSQL:**
   ```bash
   node database/supabase/migrate-mysql-to-postgres.js --dry-run
   node database/supabase/migrate-mysql-to-postgres.js
   node database/supabase/migrate-mysql-to-postgres.js --verify-only
   ```

3. **Chuyển ảnh từ `BE/uploads` lên Cloudflare R2 / Supabase Storage:**
   ```bash
   node database/supabase/migrate-uploads-to-cloud.js --dry-run
   node database/supabase/migrate-uploads-to-cloud.js --rewrite-db-urls
   ```

---

## 3. Bước 2 — Triển khai Backend API lên Cloudflare Workers

1. **Đăng nhập Wrangler & tạo tài nguyên Cloudflare:**
   ```bash
   npx --prefix BE wrangler login
   npx --prefix BE wrangler hyperdrive create qa-gym-supabase --connection-string="postgresql://postgres.<PROJECT_REF>:<DB_PASS>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
   npx --prefix BE wrangler r2 bucket create qa-gym-media
   npx --prefix BE wrangler kv namespace create AUTH_KV
   npx --prefix BE wrangler kv namespace create RATE_LIMIT_KV
   ```

2. **Cập nhật [BE/wrangler.toml](./BE/wrangler.toml):**
   - Bỏ `#` và điền ID thật cho `[[hyperdrive]]` (`HYPERDRIVE`), `[[r2_buckets]]` (`MEDIA_BUCKET`), `[[kv_namespaces]]` (`AUTH_KV`, `RATE_LIMIT_KV`).
   - Cập nhật `[vars]`:
     - `CORS_ORIGINS = "https://qa-gym-web.pages.dev,https://qa-gym-mobile.pages.dev"` *(hoặc domain custom của Website Admin và Mobile PWA, ngăn cách bằng dấu phẩy)*
     - `R2_PUBLIC_URL` & `MEDIA_PUBLIC_BASE_URL` *(nếu bật custom domain R2, ví dụ `https://media.qagym.vn`; nếu không, ảnh vẫn được phục vụ qua Worker tại `https://<worker-url>/uploads/...`)*

3. **Nạp Secrets cho Worker (`wrangler secret put`):**
   ```bash
   npx --prefix BE wrangler secret put AUTH_TOKEN_SECRET
   npx --prefix BE wrangler secret put CHECKIN_TOKEN_SECRET
   npx --prefix BE wrangler secret put CHECKIN_GATE_KEY
   npx --prefix BE wrangler secret put GEMINI_API_KEY
   npx --prefix BE wrangler secret put RESEND_API_KEY
   # Hoặc BREVO_API_KEY / MAIL_FROM / SHOP_BANK_* tùy cấu hình dự án
   ```

4. **Kiểm tra bundle & deploy:**
   ```bash
   npm --prefix BE run worker:check
   npm --prefix BE run worker:deploy
   ```

---

## 4. Bước 3 — Triển khai Website lên Cloudflare Pages

1. **Cấu hình Environment Variables trên Cloudflare Pages** (cho cả Production & Preview):
   - `VITE_API_BASE_URL=https://api.qagym.vn` *(URL Cloudflare Worker ở Bước 2)*
   - `VITE_MEDIA_BASE_URL=https://media.qagym.vn` *(hoặc để trống nếu phục vụ qua Worker `/uploads/...`)*

2. **Build & deploy qua Wrangler hoặc GitHub Actions:**
   ```bash
   npm --prefix Website run pages:deploy
   ```
   Cloudflare Pages tự phục vụ [Website/public/_redirects](./Website/public/_redirects) (SPA fallback) và [Website/public/_headers](./Website/public/_headers) (`nosniff`, `Permissions-Policy: camera=(self)` cho Face Check-In, cache `/assets/*` và `/face-models/*`).

---

## 5. Bước 4 — Triển khai Mobile PWA lên Cloudflare Pages (`qa-gym-mobile`)

1. Tạo `Mobile/.env.local` từ [Mobile/.env.example](./Mobile/.env.example) (hoặc đặt trong **Cloudflare Pages** / **GitHub Actions Variables**):
   - `VITE_API_URL=https://qa-gym-api.quocanhs-gym.workers.dev`
   - `VITE_MEDIA_BASE_URL=https://<project-ref>.supabase.co/storage/v1/object/public/qa-gym-media`
2. Chạy kiểm tra và deploy:
   ```bash
   npm --prefix Mobile run check
   npm --prefix Mobile run pages:deploy
   ```

---

## 6. Bước 5 — Kiểm tra toàn bộ (Local CI & Live Smoke Test)

- **Chạy toàn bộ check & unit test nội bộ trước khi phát hành:**
  ```bash
  npm run verify:all
  ```
- **Chạy Smoke Test End-to-End sau khi deploy thật:**
  ```bash
  npm run smoke:live -- --api https://qa-gym-api.quocanhs-gym.workers.dev --web https://qa-gym-web.pages.dev --mobile https://qa-gym-mobile.pages.dev --origin https://qa-gym-web.pages.dev
  ```
  Script sẽ kiểm tra `/`, `/health` (kết nối Supabase qua Hyperdrive), CORS preflight giữa Pages và Worker, endpoint công khai `/maytap/active`, cơ chế chặn truy cập chưa xác thực (`/auth/me`, `/goitap/active` -> `401`), SPA fallback trên Cloudflare Pages và tải static weights `/face-models/...` (truyền thêm `--token <JWT>` để kiểm tra các API cần đăng nhập `/goitap/active`, `/sanpham`, `/pt/active`).
