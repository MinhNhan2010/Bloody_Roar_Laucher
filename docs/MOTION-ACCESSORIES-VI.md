# Thư Viện Chuyển Động FK & Phụ Kiện Cá Nhân Gắn Xương `BR_*`

Tài liệu này mô tả cách dự án học và áp dụng phương pháp từ [`squall01337/mixamo-llm-mocap`](https://github.com/squall01337/mixamo-llm-mocap) (MIT), [`scenario-labs/skills`](https://github.com/scenario-labs/skills) (MIT) và [`wrong-nebula/sculta`](https://github.com/wrong-nebula/sculta) (GPL-3.0, công cụ) vào hệ thống đấu sĩ 3D của **Bloody Roar 5-in-1 Launcher**.

---

## 1. Thư Viện Chuyển Động 18 Clip FK (`public/models/motion/`)

- **Đặc tả chuyển động:** [`assets/motion/br_moves.spec.json`](../assets/motion/br_moves.spec.json) định nghĩa 4 tư thế nền (`S`, `GUARD`, `CROUCH`, `TUCK`) và **18 clip** khớp với khung thời gian chiêu thức (`moveStartup` / `moveActive`) trong [`shared/kumiteEngine.js`](../shared/kumiteEngine.js):
  - Di chuyển & trạng thái: `idle`, `walk`, `guard`, `crouch`, `jump`, `hitstun`, `knockdown`, `transform`, `BEAST_DRIVE`.
  - Đòn tấn công: `PUNCH_1`, `PUNCH_2`, `PUNCH_3`, `HEAVY_KICK`, `AIR_KICK`, `LOW_SWEEP`, `BEAST_CLAW`, `HEAVY_STRIKE`, `THROW`.
- **Bộ giải chân trụ & cổng kiểm định QA:** [`scripts/build-motion-library.mjs`](../scripts/build-motion-library.mjs) áp dụng các nguyên tắc cốt lõi từ `mixamo-llm-mocap/docs/PITFALLS.md`:
  1. **Chỉ dùng FK thuần (không phụ thuộc ràng buộc IK lúc chạy):** hoạt động đồng nhất trên mọi trình duyệt WebGL và Blender.
  2. **Lịch chân trụ (`plant schedule`) + giải FK `plantLeg`:** ghim mắt cá chân trụ xuống mặt sàn, nâng gối chân vung để chống xuyên sàn và chống trượt chân (*foot skate*).
  3. **Đường cong ra đòn bậc hai (`snap`):** giữ vận tốc góc dưới ngưỡng giật khớp (`1.8 rad/frame`).
  4. **Bù hướng nhìn (`gaze`) & cổng QA 6 rig:** kiểm tra tự động xuyên sàn, lơ lửng, trượt chân, giật khớp, tầm đòn đánh, tay thủ và khớp nối vòng lặp (`0` lỗi trên rig chuẩn trong `public/models/motion/qa_report.json`).
- **Tùy chọn trong giao diện:** Mở **Tủ Model 3D** → mục **Bộ Chuyển Động Đấu Sĩ** để chuyển tức thời giữa **Thư Viện Chuyển Động (18 Clip FK)** và **Cổ Điển**.
- **Lưu ý về GVHMR (Video → Mocap) & Scenario MCP:**
  - Nhánh trích xuất chuyển động từ video bằng **GVHMR** trong `mixamo-llm-mocap` yêu cầu **GPU NVIDIA có CUDA** (môi trường build cloud không gắn GPU nên dự án sử dụng nhánh đặc tả FK + QA gate không cần GPU). Nếu máy cá nhân của bạn có card NVIDIA, bạn có thể xuất FBX/GLB theo chuẩn xương `mixamorig*` và nạp thẳng vào Tủ Model — hàm `extractRigJointsFromObject3D` trong [`src/lib/kumite3dBuilder.ts`](../src/lib/kumite3dBuilder.ts) đã tự động ánh xạ `mixamorig*` sang `BR_*`.
  - Bộ kỹ năng đám mây Scenario MCP trong `scenario-labs/skills` yêu cầu tài khoản & API key trả phí của Scenario (tùy chọn, không bắt buộc); các nguyên tắc Blender/animation MIT của họ đã được điều chỉnh tương thích với **Blender 4.2 LTS** của dự án.

### Lệnh tái tạo chuyển động & bảng review Blender
```bash
npm run motion:build
npm run motion:sheet
```

---

## 2. Phụ Kiện Cá Nhân Cho Cả 25 Đấu Sĩ (`public/models/accessories/`)

- **Đặc tả phụ kiện:** [`assets/accessories/br_accessories.spec.json`](../assets/accessories/br_accessories.spec.json) định nghĩa bộ phụ kiện đặc trưng lấy cảm hứng từ phong cách kinh điển cho từng nhân vật trong toàn bộ 25 đấu sĩ:
  - *Ví dụ:* **Yugo** (băng cổ tay, thẻ bài dogtag, thắt lưng), **Alice** (mũ y tá trắng sọc hồng — **tuyệt đối không dùng biểu tượng Chữ Thập Đỏ**, vòng cổ choker, băng tay), **Long / Shenlong** (quấn băng tay & cổ chân, đai lưng võ phục), **Bakuryu** (khăn bịt mặt ninja, giáp móng tay, túi nhẫn cụ), **Gado** (mũ nồi quân đội, thẻ bài dogtag, thắt lưng túi chiến thuật), **Shina** (băng trán, thẻ bài, bao dao đùi, găng chiến thuật), **Busuzima** (kính bảo hộ tròng xanh, quấn băng, vòng cổ), **Jenny** (kính râm, khuyên tai vòng vàng, choker), **Xion** (kính râm tròn, vòng cổ đinh tán, dây xích hông), **Ganesha** (khăn xếp đính ngọc, chuỗi hạt vàng, vòng bắp tay), **Cronos** (vương miện, giáp vai vàng), **Uranus / Kohryu** (mũ giáp kính visor phát sáng, giáp vai, găng giáp), **Greg** (mũ quả dưa bowler, nơ cổ đỏ, đai lưng), **Mitsuko** (trâm cài tóc hoa, đai obi), **Mana** (nơ tóc, chuỗi hạt, đai lưng), **Ryoho** (chuỗi tràng hạt lớn, băng trán, băng tay), **Reiji** (khăn quàng rủ tà, khuyên tai), **Stun / Fang / Nagi / Fox / Uriko / Bakuryu1**...
- **Đo thân thể tự động & gắn cứng theo xương (`BR_*`):**
  - [`scripts/build-accessories.mjs`](../scripts/build-accessories.mjs) đọc từng file `.glb` thực tế trong `public/models/realistic/`, đo lát cắt đỉnh thuộc từng xương (`BR_Head`, `BR_Neck`, `BR_Torso`, `BR_Hips`, `BR_ShoulderL/R`, `BR_ElbowL/R`, `BR_HipL/R`, `BR_KneeL/R`) rồi sinh mã Sculta-Pipe trong hệ tọa độ cục bộ của xương đó (`group("BR_<Xương>/<chi_tiết>")`).
  - Ở runtime ([`attachAccessoriesToRig`](../src/lib/customModelStore.ts)), phụ kiện được gắn trực tiếp vào xương tương ứng của model Thực Tế và có thể bật/tắt ngay trong **Tủ Model 3D** (`Phụ Kiện: Bật / Tắt`).

### Lệnh chỉnh sửa & tái tạo phụ kiện
Chỉnh thông số màu sắc / kích thước / loại phụ kiện trong `assets/accessories/br_accessories.spec.json`, sau đó chạy:
```bash
npm run accessories:sculta
```
