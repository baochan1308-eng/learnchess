# Hướng dẫn chạy Chess.com Diamond (Stockfish 19 Full + CEE CAPS2) trên Web, Desktop App & GitHub

Ứng dụng dùng **100% Node.js chuẩn (0 gói `npm`)**, hỗ trợ đầy đủ 4 module: **61.195 khai cuộc**, **Trung cuộc**, **Tàn cuộc**, và **Phân tích / Xem lại ván đấu Stockfish 19 Full 95MB Đa luồng + Chess.com CEE WASM**.

---

## 1. Biến thành Desktop App (Windows / macOS / Linux)

### Trên máy Windows này (hoặc máy Windows khác sau khi chép thư mục)
1. **Tạo icon App ngoài Desktop (1 lần duy nhất):**
   - Bấm đúp `INSTALL-DESKTOP-APP.bat` → tạo shortcut **`Chess.com Diamond (SF19)`** trên Desktop.
2. **Mở App (không hiện cửa sổ đen Terminal, không thanh địa chỉ trình duyệt):**
   - Bấm đúp icon Desktop (hoặc bấm đúp `ChessCom-Diamond.vbs`).
3. **Tắt server ngầm khi cần:**
   - Bấm đúp `STOP.bat`.
4. **Đóng gói mang sang máy khác (chạy offline 100%):**
   - Chép thư mục `dist\ChessCom-Diamond-Portable` (tạo bằng `powershell -ExecutionPolicy Bypass -File build-portable.ps1`) sang máy khác có cài Node.js >= 18 → bấm đúp `START.bat` (Windows) hoặc chạy `./start.sh` (macOS / Linux).

---

## 2. Đưa lên Web (Mở trên điện thoại & máy tính ở mọi nơi)

### Cách A: Chia sẻ Online qua HTTPS ngay lập tức từ máy bạn (Miễn phí, 1 click)
- Bấm đúp **`SHARE-ONLINE.bat`**:
  - Tự bật server cổng `4321` (nếu chưa chạy).
  - Tự tải `cloudflared.exe` (chỉ 1 lần) và mở link **`https://xxxx.trycloudflare.com`**.
  - Gửi link đó cho máy khác hoặc mở trên **điện thoại** → bấm **"Thêm vào màn hình chính" (PWA)** để dùng như app điện thoại full-screen!
- **Hoặc dùng trong cùng Wi-Fi LAN:** Mở `http://<IP-WiFi-máy-bạn>:4321` (xem IP in ra khi chạy `node viewer/server.js`; lưu ý mở cổng TCP `4321` trong Windows Firewall nếu máy khác bị chặn).

### Cách B: Deploy Web chạy 24/7 trên Cloud / VPS (Docker)
Đã tạo sẵn `Dockerfile`, `docker-compose.yml`, `railway.json`, `fly.toml`, `render.yaml`:
- **Trên VPS Linux (Ubuntu/Debian):**
  ```bash
  docker compose up -d --build
  ```
  Sau đó trỏ Nginx / Caddy HTTPS về `127.0.0.1:4321` (khuyên dùng HTTPS để trình duyệt mở khóa `SharedArrayBuffer` cho Stockfish 19 Đa luồng).
- **Trên Railway / Render / Fly.io (1-click từ GitHub Private):**
  - Tạo dự án mới → kết nối GitHub Private repo của bạn → nền tảng tự nhận `Dockerfile` (`railway.json` / `render.yaml` / `fly.toml`), tự chạy `node scripts/setup-assets.js` để tải WASM/ECO trong lúc build và cấp sẵn link HTTPS!
  - Khuyến nghị cấu hình tối thiểu: **2–4 vCPU, 2–4 GB RAM**.

---

## 3. Đưa lên GitHub (Khuyến nghị Private Repository)

> **Lưu ý:** Để tránh lỗi giới hạn dung lượng 100MB và tránh công khai tài nguyên bên thứ ba, file `.gitignore` đã loại sẵn `raw/`, `src-recovered/`, `*.wasm`, `eco.json`, `saved_games.json` — toàn bộ repo chỉ nặng **~200 KB**!

### Cách đẩy lên GitHub:
- **Nếu đã cài Git:**
  ```bash
  cd <thu-muc-du-an>
  git init
  git add .
  git commit -m "Initial LearnChess (Stockfish 19 Full + CAPS2) app"
  git branch -M main
  git remote add origin https://github.com/baochan1308-eng/learnchess.git
  git push -u origin main
  ```
- **Nếu chưa cài Git:**
  - Dùng ngay gói sạch **`dist\ChessCom-Diamond-GitHub-Clean.zip`** (giải nén rồi kéo thả trực tiếp vào repo Private mới trên https://github.com/new).

### Khi `git clone` về máy mới bất kỳ:
```bash
git clone https://github.com/<username>/<ten-repo-private>.git
cd <ten-repo-private>
npm run setup   # Tự động tải Stockfish 19 Full (95MB), CEE WASM và 61.195 khai cuộc
npm start       # Khởi động tại http://localhost:4321
```
