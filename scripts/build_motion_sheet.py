"""Compose the Blender motion stills into one review sheet.

Usage: python3 scripts/build_motion_sheet.py <stills_dir> <out.jpg>
"""
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

src, out = sys.argv[1], sys.argv[2]
files = sorted(f for f in os.listdir(src) if f.endswith(".png") and "__" in f)
clips = {}
for f in files:
    m = re.match(r"(.+)__(\d)_(\d+)\.png", f)
    if m:
        clips.setdefault(m.group(1), []).append((int(m.group(2)), int(m.group(3)), f))

order = ["idle", "walk", "guard", "crouch", "jump", "hitstun", "knockdown", "transform", "BEAST_DRIVE",
         "PUNCH_1", "PUNCH_2", "PUNCH_3", "HEAVY_KICK", "AIR_KICK", "LOW_SWEEP", "BEAST_CLAW", "HEAVY_STRIKE", "THROW"]
names = [n for n in order if n in clips] + [n for n in clips if n not in order]
tw, th = 200, 240
per_row = 3  # clips per row, 3 stills each
rows = (len(names) + per_row - 1) // per_row
W, H = per_row * 3 * tw + (per_row - 1) * 12, 44 + rows * (th + 26)
sheet = Image.new("RGB", (W, H), (14, 12, 16))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 15)
    big = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
except OSError:
    font = big = ImageFont.load_default()
d.text((12, 10), "BR motion library - spec-driven FK + foot planting + QA gate (Blender review stills)", fill=(250, 204, 21), font=big)
for i, name in enumerate(names):
    r, c = divmod(i, per_row)
    x0 = c * (3 * tw + 12)
    y0 = 44 + r * (th + 26)
    d.text((x0 + 4, y0 + 2), name, fill=(240, 240, 240), font=font)
    for k, fr, f in sorted(clips[name])[:3]:
        im = Image.open(os.path.join(src, f)).convert("RGB").resize((tw, th))
        sheet.paste(im, (x0 + k * tw, y0 + 24))
        d.text((x0 + k * tw + 4, y0 + 26), f"f{fr}", fill=(250, 204, 21), font=font)
sheet.save(out, quality=86)
print("motion sheet", out, sheet.size)
