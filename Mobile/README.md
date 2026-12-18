# QA-Gym Mobile PWA

Ứng dụng hội viên QA-Gym được xây dựng bằng **Vite + React + TypeScript PWA**, triển khai lên **Cloudflare Pages** (`qa-gym-mobile`).

## Lệnh phát triển & kiểm tra

```bash
npm install
npm run dev          # Chạy dev server (mặc định proxy /api -> http://127.0.0.1:3000)
npm run typecheck    # Kiểm tra TypeScript (tsc -b)
npm run lint         # Kiểm tra mã nguồn với oxlint
npm run build        # Build production bundle vào Mobile/dist
npm run preview      # Xem trước bản build production cục bộ
npm run test         # Chạy kiểm thử unit & PWA
npm run check        # Chạy đầy đủ typecheck + lint + build + test
npm run pages:deploy # Triển khai Mobile/dist lên Cloudflare Pages (qa-gym-mobile)
```

## Tính năng PWA

- Cài đặt trực tiếp lên màn hình chính (Android Chrome, Desktop Edge/Chrome qua `manifest.webmanifest` + `beforeinstallprompt`, và iOS Safari qua hướng dẫn Add to Home Screen).
- Service Worker (`public/sw.js`): `NetworkFirst` cho điều hướng trang (fallback `/offline.html`), `CacheFirst` cho `/assets/*`, không cache yêu cầu `POST` hoặc API riêng tư `/api/*`.
- Tự động thông báo khi có bản cập nhật mới và cho phép kích hoạt ngay (`SKIP_WAITING`).
