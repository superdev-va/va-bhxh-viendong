# Quản lý BHXH – Việt Mỹ

Ứng dụng quản lý BHXH cho **Công ty Cổ phần Văn hóa Giáo dục Việt Mỹ** (MST `0305072778`), nhân bản từ BHXH Viễn Đông.

- **Front End**: React + Vite (`src/`, `index.html`)
- **Back End**: Node.js + Express (`server.ts`, `server/`) – nghiệp vụ, đăng nhập Google, xuất Excel/PDF
- **Cơ sở dữ liệu**: PostgreSQL / MySQL (dùng chung) hoặc file JSON
- **Thương hiệu**: VA Schools · màu chủ đạo `#9A0036`, `#009082`, `#1750B5`, `#725139`, `#C49C57`

## Chạy trên máy

```bash
bun install
cp .env.example .env   # điền GOOGLE_CLIENT_ID, SESSION_SECRET, DATABASE_URL…
bun run dev            # http://localhost:3000
```

## Cơ sở dữ liệu

| `DATABASE_URL` | Lưu ở đâu |
| --- | --- |
| `mysql://user:pass@127.0.0.1:3306/db` | MySQL (vd. MySQL của Hostinger) |
| `postgresql://user:pass@host:5432/postgres` | PostgreSQL (vd. Supabase, Neon, Railway) |
| (để trống) | File `data/bhxh-db.json` (hoặc `DATA_FILE`) – chỉ để chạy thử |

Ứng dụng tự tạo bảng `bhxh_state` khi chạy lần đầu. Nếu CSDL trống, dữ liệu trong `data/bhxh-db.json`
(gồm danh sách Phân quyền) được đưa lên làm dữ liệu ban đầu. Mọi thay đổi sau đó lưu trong CSDL và mọi thiết bị,
trình duyệt đều thấy ngay.

### Danh mục (Khoản trích đóng, Mã phân loại, Tỉ lệ Công đoàn)

Ba bảng này được quản lý trong `data/bhxh-db.json`. Khi nội dung của chúng trong file thay đổi, lần khởi động sau
máy chủ ghi đè đúng 3 bảng đó trong CSDL (một lần cho mỗi phiên bản, có ghi Nhật ký); dữ liệu khác giữ nguyên.

### Chuyển sang CSDL khác (vd. MySQL Hostinger → Supabase)

```bash
FROM_URL="mysql://…" TO_URL="postgresql://…" npm run db:copy   # thêm --force để ghi đè dữ liệu ở đích
```

Sau đó đổi `DATABASE_URL` của ứng dụng sang chuỗi mới và khởi động lại.

## Hostinger (Node.js)

- Domain: `vietmy.bhxh.langnghe.me`
- Hostinger hPanel → Websites → Node.js: Build command `npm run build`,
  Entry file `dist-server/server.js`, Node 22.
- Biến môi trường: `NODE_ENV=production`, `GOOGLE_CLIENT_ID`,
  `SESSION_SECRET`, `DATABASE_URL`:
  - MySQL của Hostinger: `mysql://<user>:<mật khẩu>@127.0.0.1:3306/<tên database>`
  - Supabase: Connect → Connection string → **Session pooler** (cổng 5432).

## Đưa lên nền tảng khác

Ứng dụng cần một nơi chạy Node.js (không phải trang tĩnh):

- **Docker** (VPS Hostinger, Render, Railway, Fly.io, Google Cloud Run…): dùng `Dockerfile` có sẵn.
- **Node.js trực tiếp** (Hostinger Node.js, VPS…):
  ```bash
  bun install && bun run build          # giao diện → dist/, máy chủ → dist-server/server.js
  NODE_ENV=production PORT=3000 node dist-server/server.js
  ```

Biến môi trường cần đặt trên nền tảng: `DATABASE_URL`, `GOOGLE_CLIENT_ID` (hoặc cấu hình Firebase),
`SESSION_SECRET`, và tùy chọn `GOOGLE_ALLOWED_DOMAIN`, `ADMIN_EMAIL`, `PORT`. Xem `.env.example`.

Đăng nhập Google: thêm địa chỉ trang (vd. `https://vietmy.bhxh.langnghe.me`) vào **Authorized JavaScript origins**
của OAuth Client trong Google Cloud Console.
