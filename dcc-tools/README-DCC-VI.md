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
