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

## Cài đặt & Chạy trên Windows 10/11 (Dành cho máy Windows)

### Cách 1: Tải file ZIP (Không cần cài Git)
1. Tải mã nguồn tại `https://github.com/MinhNhan2010/Bloody_Roar_Laucher/archive/refs/heads/feat/hybrid-online-launcher.zip` và giải nén.
2. Đặt các file đĩa hợp pháp (`.bin/.cue/.iso/.xiso/.xbe`) vào thư mục **`games\`** và giải nén bản Recomp hoặc Giả lập (`DuckStation`, `PCSX2`, `Dolphin`, `Xemu`) vào thư mục **`runtimes\`** (hệ thống tự tìm `.exe` trong thư mục con).
3. Nhấp đúp **`Start-All-Windows.bat`** (tự cài thư viện, build giao diện, bật Desktop Companion `:19970` + UDP Tunnel `:7777` và tự mở trình duyệt).

### Cách 2: Chạy 1 lệnh PowerShell tự động hoàn toàn
Mở **PowerShell** trên Windows và chạy **`Quick-Install-Windows.ps1`** (tự cài Node.js LTS qua `winget`, tải & giải nén mã nguồn, build và khởi động Launcher):
```powershell
irm https://raw.githubusercontent.com/MinhNhan2010/Bloody_Roar_Laucher/feat/hybrid-online-launcher/Quick-Install-Windows.ps1 | iex
```

### Mở phòng đấu Online qua LAN hoặc Internet (Không cần mở port Router)
- **Qua mạng LAN / Radmin VPN / Tailscale**: `Start-All-Windows.bat` tự hiển thị địa chỉ IPv4 của máy bạn. Bạn bè mở `http://<IP-của-bạn>:8080` để vào sảnh.
- **Qua Internet công khai (1-Click)**: Sau khi chạy `Start-All-Windows.bat`, nhấp đúp **`Share-Online-Windows.bat`** để tạo đường dẫn `https://....trycloudflare.com` (hỗ trợ cả WebSocket Netplay) gửi cho bạn bè ở xa.

---

## Khởi chạy trên Linux / macOS

```bash
git clone https://github.com/MinhNhan2010/Bloody_Roar_Laucher.git
cd Bloody_Roar_Laucher
./start-all-linux.sh
```

Kiểm thử tự động (Parser 5 phần, Dual Runtime Resolver, WebSocket Netplay Gate & Elo):
```bash
npm test
```
