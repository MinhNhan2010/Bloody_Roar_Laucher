# Arena stage props (Sculta)

Các file `stage_*.glb` trong thư mục này được **sinh tự động** từ mã nguồn
Sculta-Pipe trong `assets/sculta/*.sculta` bằng lệnh:

```bash
npm run arena:sculta
```

- Công cụ: [Sculta v0.4.7](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7)
  (GPL-3.0). Binary Sculta **không** được đóng gói trong repo hay ZIP portable;
  launcher tải về theo yêu cầu từ GitHub Releases chính thức và kiểm tra SHA-256.
- Hình học (cột thép, cổng torii, đèn đá, bể tiêu bản...) là thiết kế gốc của dự án
  này, viết bằng tay trong file `.sculta`. Đầu ra của một chương trình GPL không
  bị ràng buộc bởi GPL; các GLB này dùng chung giấy phép với dự án.
- Hệ toạ độ: Sculta Z-up, mét; sau khi xuất glTF, `+Y` của Sculta = phía sau
  sàn đấu (`-Z` trong three.js).
