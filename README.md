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
2. **Xưởng Mã Nguồn Mở 4-trong-1 & Sculta 3D Studio (`#tab-recomp`)**:
   - **Cài đặt 1-Click xác thực SHA-256** cho 4 runtime mã nguồn mở hợp pháp (BYOD): **`BloodyRoar2Recomp v0.7.1`** (PS1 MIPS Static Recomp C/Vulkan/OpenGL), **`OpenKumiteBeast v0.2.0`** (Rust + `wgpu` Desktop & WebAssembly cho *BR2* + *BR3 PS2*, phím `F1` mở 3D Model Viewer), **`BloodyRoarExtremeRecomp v1.0.5`** (Xbox XBE Static Recomp C++ cho USA/EUR/JPN), và **`BloodyRoar2-gym v0.1.3`** (Sony ZN-1 Arcade + HTTP `:8765` RL/MCP).
   - **Cầu nối trích xuất Model `.glTF` gốc từ đĩa game**: Tích hợp hướng dẫn & ô nạp trực tiếp thư mục xuất `.glTF` từ `ok_br1_converter`, `ok_br2_converter`, `ok_br3_converter` vào *Tủ Model 3D*.
   - **Sculta 3D CAD Studio (`v0.4.7`)**: Tải on-demand GPL-3.0 có xác thực SHA-256, biên dịch ngôn ngữ hình học `Sculta-Pipe` (`--no-fs`, kiểm định manifold nghiêm ngặt) và kiểm tra mesh BYOD.
3. **50 Model Thực Tế + 50 Bộ Phụ Kiện Cá Nhân Sculta + 18 Clip Chuyển Động FK (`public/models/`)**:
   - Trang bị sẵn 50 model Người/Thú dựng bằng Blender 4.2 + MPFB, 50 bộ phụ kiện đặc trưng gắn cứng theo xương `BR_*` và thư viện 18 clip chuyển động FK có kiểm định chân trụ để chiến ngay khi chưa bỏ đĩa; hỗ trợ nạp đè hàng loạt `.zip/.dae/.glb/.fbx/.obj` từ đĩa gốc hoặc The Models Resource.
4. **Giao Diện Cổ Điển Máy Thùng Arcade ZN-1 / PS1 & Sảnh Đấu Online kiểu Fightcade (`server.js`)**:
   - Thiết kế tông sắt rèn, sơn đỏ thẫm và viền đồng thau cổ điển (1997–2003); tạo phòng công khai hoặc mã mời 6 ký tự, Netplay Gate, WebRTC P2P + WebSocket NAT Relay và bảng xếp hạng Elo (`K = 32`).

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
