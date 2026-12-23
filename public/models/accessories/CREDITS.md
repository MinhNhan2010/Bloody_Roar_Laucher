# Phụ kiện cá nhân (Signature Accessories — Sculta 0.4.7)

Thư mục này chứa 50 bộ phụ kiện cá nhân (`.glb`) cho 25 đấu sĩ ở cả dạng **Human** và **Beast**, được sinh tự động từ đặc tả [`assets/accessories/br_accessories.spec.json`](../../../assets/accessories/br_accessories.spec.json) bằng [`scripts/build-accessories.mjs`](../../../scripts/build-accessories.mjs) thông qua ngôn ngữ hình học **Sculta-Pipe** (`sculta 0.4.7`).

## Nguyên tắc bản quyền & thiết kế
- **Hình học gốc 100% (Original Procedural CAD):** Mọi chi tiết (băng tay, thẻ bài dogtag, mũ y tá sọc hồng **không dùng biểu tượng Chữ Thập Đỏ**, kính râm, vòng cổ gai, đai võ phục, giáp vai, móng sắt, mũ nồi, khăn quàng, chuỗi hạt...) được dựng từ các phép toán CSG/extrude/tube nguyên bản của Sculta, lấy cảm hứng từ phong cách đặc trưng của từng đấu sĩ nhưng không trích xuất hay sao chép bất kỳ mesh/texture/logo có bản quyền nào.
- **Giấy phép công cụ:** `sculta` được phát hành theo GPL-3.0 (chỉ tải theo yêu cầu, không đóng gói kèm launcher); đầu ra `.glb` sinh từ mã nguồn `.sculta` của dự án thuộc quyền sở hữu của dự án này.

## Quy ước gắn xương (`BR_*` Bone-Local Attachment)
- Mỗi node cấp cao nhất trong file `.glb` mang tên trùng với xương chuẩn của rig (`BR_Head`, `BR_Neck`, `BR_Torso`, `BR_Hips`, `BR_ShoulderL/R`, `BR_ElbowL/R`, `BR_HipL/R`, `BR_KneeL/R`).
- Các mesh con nằm trong hệ tọa độ cục bộ của xương tương ứng (rest rotation = identity). Khi nạp ở runtime (`attachAccessoriesToRig` trong [`src/lib/customModelStore.ts`](../../../src/lib/customModelStore.ts)), từng nhóm được đặt vào gốc xương và gắn cứng (`bone.attach(...)`), tự động di chuyển theo mọi đòn đánh trong thư viện chuyển động mà không cần skinning phụ.

## Tái tạo
```bash
npm run accessories:sculta
```
