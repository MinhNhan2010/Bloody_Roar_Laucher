# Bloody Roar Arena — 5-in-1 Hybrid Online Launcher (BYOD)

Hệ thống **Web Lobby trực tuyến + Desktop Companion Launcher** cho toàn bộ **5 phần Bloody Roar** (*Bloody Roar 1*, *Bloody Roar II*, *Bloody Roar 3*, *Bloody Roar: Primal Fury / Extreme*, và *Bloody Roar 4*) tuân thủ nguyên tắc **BYOD (Bring Your Own Disc — không chứa ROM, ISO, hay BIOS bản quyền trong mã nguồn)**.

## Tính năng chính

1. **Quét & Xác Thực Đĩa Nhị Phân 5 Phần (`shared/discParserCore.js`)**:
   - Đọc trực tiếp phần header bằng `File.slice()` (trình duyệt) hoặc `fs.open` (Desktop) dưới 1 MB RAM cho cả đĩa DVD 4.7 GB:
   - **PS1 / PS2 (`.bin`, `.iso`, `.cue`)**: Phân tích sector 2048-byte & raw 2352-byte Mode1/Mode2, đọc `SYSTEM.CNF` (`BOOT` / `BOOT2`) và tính dấu vân tay SHA-1 (`SCUS-94199`, `SLES-01722`, `SCUS-94424`, `SLUS-20212`, `SLES-51877`, v.v.).
   - **GameCube (`.iso`, `.gcm`)**: Nhận diện magic `0xC2339F3D` và mã đĩa `GBRJ18` / `GBRE08` / `GBRP7D`.
   - **Original Xbox (`.xiso`, `default.xbe`)**: Nhận diện cấu trúc XDVDFS / `XBEH` và đối chiếu SHA-1 bản lẻ USA / EUR / JPN.
2. **Sảnh Đấu Online kiểu Fightcade (`server.js` + `src/components/OnlineLobbyView.tsx`)**:
   - Tạo phòng công khai hoặc phòng riêng tư vào bằng **Mã Mời 6 ký tự**.
   - **Netplay Gate**: Chặn đối thủ `Ready` nếu khác phân vùng hoặc mã serial đĩa; tự động đồng bộ kế hoạch Mod của chủ phòng và tắt các mod offline (như `unlock-all`) khi thi đấu.
   - Kết nối xuyên NAT qua **WebRTC P2P DataChannel** kèm dự phòng **WebSocket NAT Relay** (`/ws`), hiển thị Ping RTT và bảng xếp hạng Elo (`K = 32`).
3. **Chơi Trên Trình Duyệt (BR1 & BR2) & Desktop Companion 60 FPS (Cả 5 Phần)**:
   - **Trên trình duyệt**: Nạp trực tiếp file `.bin/.iso` của bạn vào lõi PS1 WebAssembly.
   - **Desktop Companion (`desktop/launcher.mjs`)**: Cầu nối cục bộ `http://127.0.0.1:19970` + đường hầm UDP `127.0.0.1:7777`, ưu tiên các bản **Native PC Recomp** (`PSXRecomp`, `BloodyRoar2Recomp`, `BloodyRoar3`, `BloodyRoarExtremeRecomp`, `ModernGekko`, `bloody-roar4-recomp`) và tự động fallback sang giả lập (`DuckStation`, `PCSX2`, `Dolphin`, `Xemu`).

## Khởi chạy 1-Click trên máy tính cá nhân (Windows / Linux / macOS)

```bash
git clone https://github.com/MinhNhan2010/Bloody_Roar_Laucher.git
cd Bloody_Roar_Laucher
```

- **Trên Windows**: Nhấp đúp **`Start-All-Windows.bat`** (tự cài thư viện, build giao diện, bật Desktop Companion `:19970` + đường hầm UDP `:7777` và mở trình duyệt tại `http://localhost:8080`).
- **Trên Linux / macOS**: Chạy **`./start-all-linux.sh`**.

Hoặc chạy thủ công từng bước:

```bash
npm install
npm run build
npm start
# Terminal thứ 2 (tùy chọn để chơi cả 5 phần 60 FPS qua Recomp/Giả lập):
node desktop/launcher.mjs --games ./games --runtimes ./runtimes
```

### Chơi Online qua LAN hoặc Internet
`server.js` mặc định mở dual-stack (`::` / `0.0.0.0`) tại cổng `8080`. Người chơi thứ 2 chỉ cần mở `http://<IP-LAN-hoặc-Domain>:8080` trên trình duyệt, hoặc nối Desktop Companion của họ tới `--server "http://<IP-hoặc-Domain>:8080"`.

Kiểm thử tự động (Parser 5 phần, Dual Runtime Resolver, WebSocket Netplay Gate & Elo):
```bash
npm test
```
