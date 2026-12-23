"""
Merge sharded previews.*.json files and build a labelled contact sheet.

Usage: python3 scripts/build_preview_contact_sheet.py public/models/dcc/previews
Produces previews.json, contact_sheet.png (full grid) and contact_sheet_thumb.jpg.
"""
import glob
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else "public/models/dcc/previews"
COLS = 10
CELL = 256
LABEL_H = 34


def font(size):
    for cand in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                 "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        if os.path.exists(cand):
            return ImageFont.truetype(cand, size)
    return ImageFont.load_default()


def main():
    manifest_path = os.path.join(os.path.dirname(OUT.rstrip("/")), "manifest.json")
    order = [a["file"].replace(".glb", ".png") for a in json.load(open(manifest_path))["assets"]]
    previews = {}
    for path in glob.glob(os.path.join(OUT, "previews*.json")):
        for p in json.load(open(path)).get("previews", []):
            previews[p["preview"]] = p
        if os.path.basename(path) != "previews.json":
            os.remove(path)
    items = [previews[name] for name in order if name in previews]
    with open(os.path.join(OUT, "previews.json"), "w", encoding="utf-8") as fh:
        json.dump({"count": len(items), "resolution": 512, "previews": items}, fh, indent=2)

    rows = (len(items) + COLS - 1) // COLS
    header = 70
    sheet = Image.new("RGB", (COLS * CELL, header + rows * (CELL + LABEL_H)), (12, 8, 12))
    draw = ImageDraw.Draw(sheet)
    draw.text((20, 18), f"Zoanthrope Roster - {len(items)} Blender 4.2 + MPFB realistic assets (original designs, CC0/CC-BY parts)",
              fill=(250, 204, 21), font=font(28))
    f_label = font(15)
    for i, item in enumerate(items):
        x, y = (i % COLS) * CELL, header + (i // COLS) * (CELL + LABEL_H)
        im = Image.open(os.path.join(OUT, item["preview"])).convert("RGB").resize((CELL, CELL), Image.LANCZOS)
        sheet.paste(im, (x, y))
        tag = "HUMAN" if item.get("form") == "human" else f"BEAST - {item.get('beast', '')}"
        draw.rectangle([x, y + CELL, x + CELL - 1, y + CELL + LABEL_H - 1],
                       fill=(127, 29, 29) if item.get("form") == "beast" else (30, 41, 59))
        draw.text((x + 8, y + CELL + 8), f"{item.get('fighterId', '')}  {tag}"[:30], fill=(255, 255, 255), font=f_label)
    sheet.save(os.path.join(OUT, "contact_sheet.png"), optimize=True)
    thumb = sheet.copy()
    thumb.thumbnail((1600, 1600))
    thumb.save(os.path.join(OUT, "contact_sheet_thumb.jpg"), quality=86)
    print(f"contact sheet: {len(items)} assets, {sheet.size}")


main()
