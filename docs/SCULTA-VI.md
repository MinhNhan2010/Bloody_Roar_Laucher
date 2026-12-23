# Tích Hợp Sculta v0.4.7 Trong Bloody Roar 5-in-1 Launcher

Dự án tích hợp bộ dựng hình CAD thủ tục [**Sculta v0.4.7**](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7) (viết bằng Rust, dựng lưới đa diện kín nước *watertight manifold* trong vài mili-giây không cần GPU) cho 4 hạng mục:

1. **Đạo cụ 3D cho 3 sàn đấu (`public/models/arena/`):**
   - Mã nguồn Sculta-Pipe tại [`assets/sculta/stage_cage.sculta`](../assets/sculta/stage_cage.sculta), [`assets/sculta/stage_shrine.sculta`](../assets/sculta/stage_shrine.sculta), [`assets/sculta/stage_tylon.sculta`](../assets/sculta/stage_tylon.sculta).
   - Biên dịch ra `.glb` + ảnh `.png` bằng `npm run arena:sculta` ([`scripts/build-sculta-props.mjs`](../scripts/build-sculta-props.mjs)) và tự động nạp vào sàn đấu 3D trong [`src/lib/kumite3dArena.ts`](../src/lib/kumite3dArena.ts).
2. **50 bộ phụ kiện cá nhân gắn xương `BR_*` (`public/models/accessories/`):**
   - Sinh từ [`assets/accessories/br_accessories.spec.json`](../assets/accessories/br_accessories.spec.json) bằng `npm run accessories:sculta` ([`scripts/build-accessories.mjs`](../scripts/build-accessories.mjs)). Xem chi tiết trong [`docs/MOTION-ACCESSORIES-VI.md`](./MOTION-ACCESSORIES-VI.md).
3. **Tải Sculta theo yêu cầu (On-Demand, xác thực SHA-256) & Sculta 3D Studio:**
   - Vì `sculta` mang giấy phép **GPL-3.0**, launcher **không đóng gói kèm binary Sculta** trong repo hay file `.ZIP` portable.
   - Trong giao diện **Recomp & RL Gym → Sculta 3D Studio**, bấm **Cài 1-Click Sculta v0.4.7**: server (`POST /api/sculta/install` trong [`server.js`](../server.js)) tải gói chính thức đúng hệ điều hành (`win32-x64`, `linux-x64`, `linux-arm64`, `darwin-arm64`, `darwin-x64`), đối chiếu kích thước byte + mã băm **SHA-256** gốc của bản phát hành, rồi giải nén vào `runtimes/sculta/` (đã gitignore).
   - Tab **Sculta 3D Studio** ([`src/components/ScultaStudioPanel.tsx`](../src/components/ScultaStudioPanel.tsx)) cho phép viết mã `Sculta-Pipe`, biên dịch an toàn với cờ `--no-fs` và kiểm định manifold nghiêm ngặt (không bao giờ dùng `--no-strict`), xem ảnh render các góc, tải `.GLB` hoặc nạp thẳng vào **Tủ Model 3D**.
4. **Kiểm tra Model Gốc BYOD (`GET /api/sculta/inspect/:name`):**
   - Trong **Tủ Model 3D → Nhập Model Gốc (BYOD)**, bạn có thể bấm **Kiểm tra `<tên_file>.glb`** để Sculta đo số tam giác, số đỉnh, chiều cao (mét), tính kín nước (*watertight*), số cạnh *non-manifold* và gợi ý chuẩn hoá tỷ lệ/hiệu năng bằng tiếng Việt.

---

## Cấu hình `sculta-mcp` cho AI Agent / IDE (Thủ công)

Theo quy tắc an toàn môi trường, dự án **không tự ý chỉnh sửa tệp `mcp_config.json`** của máy bạn. Nếu muốn kết nối trực tiếp `sculta-mcp` vào trình soạn thảo AI (Antigravity / Cursor / Claude Desktop), hãy dán đoạn JSON sau vào `mcp_config.json` của bạn:

### Cách 1: Chạy qua WASM npm (không cần cài trước)
```json
{
  "mcpServers": {
    "sculta": {
      "command": "npx",
      "args": ["-y", "-p", "sculta-3d@0.4.7", "sculta-mcp"]
    }
  }
}
```

### Cách 2: Dùng binary native đã tải trong `runtimes/sculta/`
- Trên Windows: đặt `"command"` là `"D:\\BloodyRoar5in1\\runtimes\\sculta\\sculta-mcp.exe"` (hoặc copy đường dẫn hiển thị sẵn trong tab **Sculta 3D Studio**).
- Trên Linux / macOS: đặt `"command"` là `"/đường/dẫn/tới/runtimes/sculta/sculta-mcp"`.
