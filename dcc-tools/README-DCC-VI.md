# Hướng Dẫn Vẽ & Gắn Nhân Vật Từ Blender / Autodesk Maya / 3ds Max

Bloody Roar 5-in-1 Launcher hỗ trợ trực tiếp định dạng **`.GLB` / `.GLTF`**, **`.FBX`**, **`.DAE`**, **`.OBJ + .MTL`** và gói **`.ZIP`**.

## 1. Quy chuẩn Tên Khớp Xương (Rig `BR_*` Tự Động Đánh Quyền & Combat Poses)
Để nhân vật bạn tự vẽ hoặc chỉnh sửa trong **Blender**, **Maya**, hoặc **3ds Max** tự động thực hiện đủ chiêu đấm, đá, quét chân, gạt đòn, biến thú và vẫy đuôi/cánh trong game:
- **Gốc & Thân trên**: `BR_Hips` → `BR_Torso` → `BR_Neck` → `BR_Head`
- **Tay Trái / Phải**: `BR_ShoulderL` → `BR_ElbowL`, `BR_ShoulderR` → `BR_ElbowR`
- **Chân Trái / Phải**: `BR_HipL` → `BR_KneeL`, `BR_HipR` → `BR_KneeR`
- **Thú Hóa (Tùy chọn)**: `BR_TailRoot` (gắn vào `BR_Hips`), `BR_WingL` & `BR_WingR` (gắn vào `BR_Torso`)

*(Ngoài ra Launcher cũng tự nhận diện xương **Mixamo** (`mixamorigHips`, `Spine`, ...) và **3ds Max Biped** (`Bip01_Pelvis`, `Bip01_Spine`, ...)).*

## 2. Quy Trình Nhanh 3 Bước
1. **Xuất mẫu sẵn từ Game hoặc tải Script Khởi Tạo**:
   - Trong **Tủ Model 3D**, nhấn **"Xuất .GLB Sang Blender / Maya / 3ds Max"** để xuất nhân vật chuẩn sẵn ra `.glb` mở ngay trong phần mềm 3D của bạn, hoặc tải `blender_zoanthrope_rig.py`, `maya_zoanthrope_rig.py`, `3dsmax_zoanthrope_rig.ms`.
2. **Điêu khắc / Vẽ Asset & Xuất File**:
   - **Blender 3.6 / 4.x**: `File → Export → glTF 2.0 (.glb)` (bật *+Y Up*, *Apply Modifiers*).
   - **Autodesk Maya**: `File → Export All → FBX export` (chọn *Up Axis: Y*, bật *Embed Media* để nhúng texture).
   - **Autodesk 3ds Max**: `File → Export → Export` chọn `.FBX` (chọn *Axis Conversion: Y-Up*, bật *Embed Media*).
3. **Đặt Tên & Nạp Vào Game**:
   - Đặt tên file theo nhân vật & dạng để tự phân loại: ví dụ `Yugo_Human.glb`, `Yugo_Beast.fbx`, `Alice_Rabbit_3dsmax.fbx`, `Long_Tiger_Maya.glb`.
   - Kéo thả trực tiếp vào **Tủ Model 3D** hoặc chép vào thư mục `models\` của Launcher.

## 3. Model Thực Tế Tích Hợp Sẵn (Blender 4.2 + MPFB2 / MakeHuman)
- 50 model (25 đấu sĩ × Người/Thú) trong `public/models/realistic/` được dựng tự động bằng `scripts/blender_mpfb_realistic.py`: thân người thật (MakeHuman), da/tóc/mắt/quần áo CC0, đầu thú từ morph target (sói, hổ, sư tử, thỏ, gấu...), lông nướng (bake) bằng Cycles, móng, đuôi, cánh.
- Đây là **thiết kế gốc lấy cảm hứng** từ màu sắc/vóc dáng của từng nhân vật, **không phải** bản sao model chính thức của game.
- Tự dựng lại (cần Blender 4.2+ có cài extension MPFB 2 và các asset pack):
  ```
  node scripts/export-fighter-profiles-json.mjs fighters.json
  blender --background --python scripts/blender_mpfb_realistic.py -- fighters.json public/models/realistic
  ```
- Trong **Tủ Model 3D → Kiểu Model Tích Hợp** có thể chuyển **Model Thực Tế / Stylized**. Thứ tự ưu tiên: model bạn tự nhập > Thực tế > Stylized > khung thủ tục.

## 4. Dùng Model Gốc Từ Đĩa Game CỦA BẠN (BYOD)
> Launcher **không** kèm ROM/ISO/BIOS hay model trích xuất từ game. Chỉ dùng đĩa/ISO bạn sở hữu hợp pháp.

1. **Trích xuất**: dùng công cụ như *Noesis* (hoặc plugin tương ứng) mở file dữ liệu nhân vật trong đĩa của bạn → xuất `.dae`, `.fbx`, `.obj` hoặc `.gltf` (kèm texture `.png/.tga`).
2. **Chuẩn hoá bằng Blender** (tải nút **"Script Chuẩn Hoá (.py)"** trong Tủ Model 3D, file `blender_byod_normalize.py`):
   ```
   blender --background --python blender_byod_normalize.py -- <thư_mục_trích_xuất> <thư_mục_đầu_ra>
   ```
   Script tự xoay trục Y-up, chuẩn chiều cao 1.80 m, đổi tên xương sang `BR_*` (hoặc thêm khung nếu thiếu), đoán đấu sĩ/dạng theo tên file & thư mục và xuất `<id>_<human|beast>_byod.glb`.
3. **Nạp vào Launcher**: trong **Tủ Model 3D → Nhập Model Gốc Từ Đĩa Game Của Bạn**, dán đường dẫn thư mục (VD `D:\BloodyRoar\extracted`) rồi bấm **"Nhập Thư Mục Model Gốc"**. Launcher quét tới 4 cấp thư mục con, nhận tên đấu sĩ theo tên file *hoặc* tên thư mục cha (VD `Yugo\beast\body.dae`), tự đóng gói `.dae/.obj/.gltf` kèm texture cùng thư mục thành `.zip`.
4. Mẹo đặt tên: `yugo_human`, `alice_beast`, thư mục `Long/Tiger/...` đều được nhận diện.
