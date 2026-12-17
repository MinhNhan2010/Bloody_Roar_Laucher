# Bloody Roar Arena — 5-in-1 Hybrid Online Launcher (BYOD)

Hệ thống **Launcher Portable đóng gói sẵn + Web Lobby trực tuyến + Desktop Companion** cho toàn bộ **5 phần Bloody Roar** (*Bloody Roar 1*, *Bloody Roar II*, *Bloody Roar 3*, *Bloody Roar: Primal Fury / Extreme*, và *Bloody Roar 4*) tuân thủ nguyên tắc **BYOD (Bring Your Own Disc — không chứa ROM, ISO, hay BIOS bản quyền trong mã nguồn)**.

## Tải Ngay Bản Đóng Gói Portable Launcher (.ZIP) — v1.0.0

> [!TIP]
> Trên GitHub, hãy mở mục **Releases** (bên phải trang repo) để tải file `.ZIP` chạy thẳng — **không dùng mục GitHub Packages** (vốn dành cho thư viện Maven / NuGet / npm / Docker).

- **Trang phát hành chính thức**: `https://github.com/MinhNhan2010/Bloody_Roar_Laucher/releases/tag/v1.0.0`
- **Tải trực tiếp gói Portable `.ZIP` (Zero `npm install`)**: `https://github.com/MinhNhan2010/Bloody_Roar_Laucher/releases/download/v1.0.0/BloodyRoar5in1-Portable-v1.0.0.zip`

## Tính năng chính

1. **Quét & Xác Thực Đĩa Nhị Phân 5 Phần (`shared/discParserCore.js`)**:
   - Đọc trực tiếp phần header bằng `File.slice()` (trình duyệt) hoặc `fs.open` (Desktop) dưới 1 MB RAM cho cả đĩa DVD 4.7 GB:
   - **PS1 / PS2 (`.bin`, `.iso`, `.cue`)**: Phân tích sector 2048-byte & raw 2352-byte Mode1/Mode2, đọc `SYSTEM.CNF` (`BOOT` / `BOOT2`) và đối chiếu SHA-1 Redump (`SCUS-94199`, `SLES-01722`, `SCUS-94424`, `SLPS-01842`, `SLUS-20212`, `SLES-51877`, v.v.).
   - **Arcade Sony ZN-1 (`bldyror2.zip`)**: Nhận diện gói ROM MAME cho **BloodyRoar2-gym**.
   - **GameCube (`.iso`, `.gcm`)**: Nhận diện magic `0xC2339F3D` và mã đĩa `GBRJ18` / `GBRE08` / `GBRP7D`.
   - **Original Xbox (`.xiso`, `default.xbe`)**: Nhận diện cấu trúc XDVDFS / `XBEH` và đối chiếu SHA-1 bản lẻ USA / EUR / JPN.
2. **Studio `BloodyRoar2Recomp v0.7.1` & `BloodyRoar2-gym v0.1.3` (`#tab-recomp`)**:
   - **Cài đặt Runtime chính thức 1-Click có kiểm tra SHA-256**: Tải & giải nén trực tiếp `BloodyRoar2Recomp v0.7.1` (`20.65 MB` Win / `19.64 MB` Linux) và `BloodyRoar2-gym v0.1.3` vào `runtimes/`.
   - **4 Preset Đồ Họa & 7 Mod v0.7.1**: *Authentic 1999*, *Enhanced HD 16:9 + PGXP*, *Tournament Lock-Step Netplay*, *Turbo 120Hz + Full Roster*; chọn OpenGL/Vulkan, `--launcher`, `--no-launcher`, `--verify-disc`, `--debug-port 4370`.
   - **Gym RL Telemetry HUD**: Khung hình quan sát trực tiếp 14 trường (`frame`, `player_health`, `opponent_health`, `beast_meter`, `rendered_frame_checksum`, `screenshot_b64`, ...), 11 đấu sĩ ZN-1, 18 macro `NAMED_ACTIONS`, bảng phím ZN-1 và cấu hình JSON MCP.
3. **Nạp Hàng Loạt & Đồng Bộ 1-Click Model 3D từ The Models Resource (`models/`)**:
   - Chọn **nhiều file `.zip/.dae/.glb/.obj` cùng lúc** trong *Tủ Model 3D* hoặc tải bằng trình duyệt đã đăng nhập trên máy Windows từ `models.spriters-resource.com`, sau đó nhấn **"Quét Thư Mục Downloads → Nạp Tự Động Vào Game"** (hoặc chạy `Open-And-Sync-ModelsResource.bat`).
4. **Sảnh Đấu Online kiểu Fightcade (`server.js` + `src/components/OnlineLobbyView.tsx`)**:
   - Tạo phòng công khai hoặc phòng riêng tư vào bằng **Mã Mời 6 ký tự**, Netplay Gate tự tắt mod offline, kết nối **WebRTC P2P + WebSocket NAT Relay**, bảng xếp hạng Elo (`K = 32`).

## Cài đặt & Chạy trên Windows 10/11

### Cách 1: Tải Bản Portable `.ZIP` (Khuyên dùng — Không cần `npm install`)
1. Tải `BloodyRoar5in1-Portable-v1.0.0.zip` từ [GitHub Releases v1.0.0](https://github.com/MinhNhan2010/Bloody_Roar_Laucher/releases/tag/v1.0.0) và giải nén.
2. Đặt các file đĩa hợp pháp (`.bin/.cue/.iso/.xiso/.xbe/bldyror2.zip`) vào thư mục **`games\`** và chạy **`Play-BloodyRoar.bat`** (tự mở giao diện App Window Edge/Chrome; dùng `Play-BloodyRoar.bat --shortcut` để ghim ngoài Desktop hoặc mở **`BloodyRoar-Launcher.vbs`** để chạy ẩn không hiện CMD).
3. Chạy **`Open-And-Sync-ModelsResource.bat`** nếu muốn mở nhanh The Models Resource bằng trình duyệt trên máy bạn và tự đồng bộ toàn bộ `.zip` về `models\`.

### Cách 2: Chạy 1 lệnh PowerShell tự động hoàn toàn
Mở **PowerShell** trên Windows và chạy (tự giữ nguyên `games\`, `runtimes\`, `data\`, `models\`, đóng gói Portable + tạo shortcut Desktop):
```powershell
irm "https://raw.githubusercontent.com/MinhNhan2010/Bloody_Roar_Laucher/feat/hybrid-online-launcher/Quick-Install-Windows.ps1?v=6" | iex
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
