# LearnChess — Stockfish 19 Full + 61,195 Openings Mastery

Ứng dụng học & luyện cờ vua chạy cục bộ / Docker (0 gói `npm`, thuần Node.js >= 18):

- **📖 Khai cuộc:** Toàn bộ 61.195 biến thể ECO chia theo 103 họ khai cuộc, cây biến thể tương tác, chế độ Học từng nước / Luyện nhớ / Đấu Stockfish 19.
- **⚔️ Trung cuộc:** 16 bài luyện chiến lược & chiến thuật đối kháng trực tiếp với Stockfish 19.
- **👑 Tàn cuộc:** 16 chuyên đề tàn cuộc kinh điển luyện thực chiến với Stockfish 19.
- **🔍 Phân tích & ⭐ Xem lại ván đấu:** Stockfish 19 Full (95MB NNUE, đa luồng 8T live + pool đa nhân server) kết hợp CAPS2 Game Review, biểu đồ ưu thế, ký hiệu quân cờ Figurine và hỗ trợ PWA trên điện thoại.

## Cài đặt & Chạy nhanh

```bash
npm run setup   # Tải engine WASM & dữ liệu khai cuộc (chỉ chạy 1 lần)
npm start       # Khởi động tại http://localhost:4321
```

Hoặc trên Windows bấm đúp `START.bat` (hoặc `INSTALL-DESKTOP-APP.bat` để tạo icon Desktop).

## Deploy Docker / Cloud (Railway · Render · Fly.io · VPS)

```bash
docker compose up -d --build
```

Xem chi tiết hướng dẫn trong [DEPLOY.md](DEPLOY.md).
