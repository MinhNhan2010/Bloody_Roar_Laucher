# Thư viện chuyển động đấu sĩ (BR Motion Library)

- **Tệp dữ liệu runtime:** `br_motion_library.json` (18 clip chuyển động FK cho rig `BR_*`: `idle`, `walk`, `guard`, `crouch`, `jump`, `hitstun`, `knockdown`, `transform`, `BEAST_DRIVE`, `PUNCH_1`, `PUNCH_2`, `PUNCH_3`, `HEAVY_KICK`, `AIR_KICK`, `LOW_SWEEP`, `BEAST_CLAW`, `HEAVY_STRIKE`, `THROW`).
- **Báo cáo kiểm định tự động:** `qa_report.json` (0 lỗi trên rig chuẩn, kiểm tra xuyên sàn, trượt chân trụ, giật khớp, tầm đòn đánh, hướng nhìn và khớp nối vòng lặp).
- **Phương pháp:** Học hỏi và áp dụng quy trình đặc tả động tác FK + lịch chân trụ (`plant schedule`) + cổng kiểm định QA từ [`squall01337/mixamo-llm-mocap`](https://github.com/squall01337/mixamo-llm-mocap) (MIT) và nguyên tắc keyframe/timing từ [`scenario-labs/skills`](https://github.com/scenario-labs/skills) (MIT). Dữ liệu keyframe trong [`assets/motion/br_moves.spec.json`](../../../assets/motion/br_moves.spec.json) và bộ giải [`scripts/build-motion-library.mjs`](../../../scripts/build-motion-library.mjs) được viết mới hoàn toàn cho hệ xương `BR_*` và khung thời gian chiêu thức của `shared/kumiteEngine.js`.

## Tái tạo
```bash
npm run motion:build
npm run motion:sheet
```
