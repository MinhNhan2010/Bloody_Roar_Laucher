"""
BYOD Model Normalizer for the Bloody Roar 5-in-1 Launcher (Blender 3.6+ / 4.x)
==============================================================================

Converts 3D models that YOU extracted from YOUR OWN legally-owned game discs
(e.g. with Noesis / ninjaripper / your own tools -> .dae / .fbx / .obj / .glb / .smd)
into launcher-ready GLB files that automatically drive the in-game rig.

What it does for every model found in the input folder (recursively):
  1. Imports the mesh (+ armature + textures) with the matching Blender importer.
  2. Normalizes it: applies transforms, scales to ~1.80 m tall, puts feet on z=0,
     centres it, and turns it to face the launcher's forward axis (glTF +Z).
  3. Renames bones to the launcher's BR_* convention using name heuristics
     (pelvis/hip/spine/neck/head/upperarm/forearm/thigh/calf ... in many
     naming schemes: Biped, Mixamo, Noesis "bone_##" with hints, Japanese romaji).
     If the model has NO armature, BR_* empties are placed by body proportions
     and mesh pieces are parented to the nearest joint so they still animate.
  4. Exports  <fighterId>_<human|beast>.glb  next to your launcher models folder.

Nothing in this script contains or downloads game data. You must provide your own.

Usage (GUI): Scripting tab -> open this file -> edit INPUT_DIR / OUTPUT_DIR -> Run.
Usage (CLI):
  blender --background --python blender_byod_normalize.py -- <input_dir> <output_dir> [fighterId] [human|beast]

The fighter/form are inferred from file or folder names (e.g. "Yugo/beast.dae",
"alice_rabbit.fbx", "BR4_Long_Tiger.dae") unless given explicitly.
"""
import math
import os
import re
import sys

import bpy
from mathutils import Vector

INPUT_DIR = ""   # e.g. r"C:\BR_Extracted"
OUTPUT_DIR = ""  # e.g. r"C:\BloodyRoar5in1\models"
TARGET_HEIGHT = 1.80

MESH_EXTS = (".dae", ".fbx", ".obj", ".glb", ".gltf", ".smd")

FIGHTER_ALIASES = [
    ("yugo", r"yugo|ogami"), ("alice", r"alice|tsukagami"), ("long", r"\blong\b|shin\s*long"),
    ("gado", r"gado"), ("bakuryu1", r"bakuryu\s*1|bakuryu1|br1\s*bakuryu"), ("fox", r"\bfox\b|kitsune"),
    ("mitsuko", r"mitsuko"), ("greg", r"greg"), ("uriko", r"uriko"), ("busuzima", r"busuzima|busujima"),
    ("jenny", r"jenny"), ("stun", r"stun"), ("shenlong", r"shen\s*long|shenlong"),
    ("bakuryu", r"bakuryu|kenji"), ("shina", r"shina"), ("xion", r"xion"), ("kohryu", r"kohryu|kouryu"),
    ("uranus", r"uranus"), ("cronos", r"cronos|kronos"), ("ganesha", r"ganesha"), ("nagi", r"nagi"),
    ("reiji", r"reiji"), ("ryoho", r"ryoho"), ("mana", r"\bmana\b"), ("fang", r"\bfang\b"),
]
BEAST_WORDS = r"beast|hyper|wolf|tiger|rabbit|mole|lion|bat|insect|beetle|leopard|chameleon|chimera|" \
              r"phoenix|penguin|elephant|crow|dragon|boar|gorilla|unborn|fox|kirin|jaguar|wildcat"

# Ordered (BR joint, regex). First match wins; side is resolved separately.
BONE_RULES = [
    ("BR_Hips", r"pelvis|hips?$|^hip\b|root_?hip|koshi|bip\d*$|waist"),
    ("BR_Head", r"head(?!.*(end|top|nub))|atama"),
    ("BR_Neck", r"neck|kubi"),
    ("BR_Torso", r"spine2|spine1|chest|spine|torso|mune|upperbody|body"),
    ("BR_Shoulder", r"upper_?arm|uparm|arm(?!.*(fore|low|twist))|ude|shoulder(?!.*pad)|clavicle"),
    ("BR_Elbow", r"fore_?arm|lower_?arm|lowarm|elbow|hiji"),
    ("BR_Hip", r"thigh|up_?leg|upper_?leg|momo|leg(?!.*(low|calf|shin))"),
    ("BR_Knee", r"calf|shin|knee|lower_?leg|lowleg|sune|hiza"),
    ("BR_TailRoot", r"tail|shippo"),
    ("BR_Wing", r"wing|hane"),
]
SIDED = {"BR_Shoulder", "BR_Elbow", "BR_Hip", "BR_Knee", "BR_Wing"}


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    inp = a[0] if len(a) > 0 else INPUT_DIR
    out = a[1] if len(a) > 1 else OUTPUT_DIR
    fid = a[2] if len(a) > 2 else ""
    form = a[3] if len(a) > 3 else ""
    return inp, out or inp, fid, form


def infer(path):
    text = re.sub(r"[()\[\]_.\-\\/]+", " ", path.lower())
    fid = next((f for f, rx in FIGHTER_ALIASES if re.search(rx, text)), "")
    form = "beast" if re.search(BEAST_WORDS, os.path.basename(path).lower() + " " +
                                os.path.basename(os.path.dirname(path)).lower()) and "human" not in text else "human"
    return fid, form


def side_of(name):
    if re.search(r"[a-z](L)\d*$", name):
        return "L"
    if re.search(r"[a-z](R)\d*$", name):
        return "R"
    n = name.lower()
    if re.search(r"(^|[^a-z])(l|left|hidari)([^a-z]|$)|\.l$|_l$|left|^l_|lft", n):
        return "L"
    if re.search(r"(^|[^a-z])(r|right|migi)([^a-z]|$)|\.r$|_r$|right|^r_|rgt", n):
        return "R"
    return ""


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def import_any(path):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".dae":
        bpy.ops.wm.collada_import(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=True)
    elif ext == ".obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=path)
        else:
            bpy.ops.import_scene.obj(filepath=path)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".smd":
        if not hasattr(bpy.ops.import_scene, "smd"):
            raise RuntimeError("Install the 'Blender Source Tools' add-on to import .smd")
        bpy.ops.import_scene.smd(filepath=path)


def world_bounds(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = -mins
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mins = Vector(map(min, mins, w))
            maxs = Vector(map(max, maxs, w))
    return mins, maxs


def normalize(meshes):
    roots = [o for o in bpy.context.scene.objects if o.parent is None]
    mins, maxs = world_bounds(meshes)
    size = maxs - mins
    # Some rips come Y-up without conversion: tallest axis must be Z.
    if size.y > size.z * 1.3:
        for r in roots:
            r.rotation_euler.x += math.radians(90)
        bpy.context.view_layer.update()
        mins, maxs = world_bounds(meshes)
        size = maxs - mins
    scale = TARGET_HEIGHT / max(size.z, 1e-6)
    centre = (mins + maxs) * 0.5
    for r in roots:
        r.location = (r.location - Vector((centre.x, centre.y, mins.z))) * scale
        r.scale = r.scale * scale
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


BR_NAMES = {"BR_Hips", "BR_Torso", "BR_Neck", "BR_Head", "BR_ShoulderL", "BR_ShoulderR", "BR_ElbowL",
            "BR_ElbowR", "BR_HipL", "BR_HipR", "BR_KneeL", "BR_KneeR", "BR_TailRoot", "BR_WingL", "BR_WingR"}


def rename_bones(arm):
    # Bones that already follow the launcher convention are kept as-is.
    used = {b.name for b in arm.data.bones if b.name in BR_NAMES}
    for bone in arm.data.bones:
        if bone.name in BR_NAMES:
            continue
        n = bone.name.lower()
        for target, rx in BONE_RULES:
            if not re.search(rx, n):
                continue
            name = target + (side_of(bone.name) if target in SIDED else "")
            if target in SIDED and not name[-1] in "LR":
                continue
            if name in used:
                break
            used.add(name)
            old = bone.name
            bone.name = name
            for o in bpy.context.scene.objects:  # keep skin weights linked
                vg = o.vertex_groups.get(old) if o.type == "MESH" else None
                if vg:
                    vg.name = name
            break
    return used


def add_empty_rig(meshes):
    mins, maxs = world_bounds(meshes)
    h = maxs.z - mins.z
    w = maxs.x - mins.x
    joints = {
        "BR_Hips": (0, 0, 0.50 * h), "BR_Torso": (0, 0, 0.55 * h), "BR_Neck": (0, 0, 0.83 * h),
        "BR_Head": (0, 0, 0.90 * h),
        "BR_ShoulderL": (0.18 * w, 0, 0.80 * h), "BR_ShoulderR": (-0.18 * w, 0, 0.80 * h),
        "BR_ElbowL": (0.30 * w, 0, 0.63 * h), "BR_ElbowR": (-0.30 * w, 0, 0.63 * h),
        "BR_HipL": (0.10 * w, 0, 0.48 * h), "BR_HipR": (-0.10 * w, 0, 0.48 * h),
        "BR_KneeL": (0.10 * w, 0, 0.27 * h), "BR_KneeR": (-0.10 * w, 0, 0.27 * h),
    }
    parents = {"BR_Torso": "BR_Hips", "BR_Neck": "BR_Torso", "BR_Head": "BR_Neck",
               "BR_ShoulderL": "BR_Torso", "BR_ShoulderR": "BR_Torso", "BR_ElbowL": "BR_ShoulderL",
               "BR_ElbowR": "BR_ShoulderR", "BR_HipL": "BR_Hips", "BR_HipR": "BR_Hips",
               "BR_KneeL": "BR_HipL", "BR_KneeR": "BR_HipR"}
    objs = {}
    for name, loc in joints.items():
        e = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(e)
        e.location = loc
        objs[name] = e
    for child, parent in parents.items():
        objs[child].parent = objs[parent]
        objs[child].matrix_parent_inverse = objs[parent].matrix_world.inverted()
    # Parent each separate mesh piece to the nearest joint (works for segmented rips).
    for m in meshes:
        c = sum((m.matrix_world @ Vector(v) for v in m.bound_box), Vector()) / 8
        best = min(objs.values(), key=lambda j: (j.matrix_world.translation - c).length)
        mw = m.matrix_world.copy()
        m.parent = best
        m.matrix_world = mw


def process(path, out_dir, fid, form):
    clear_scene()
    import_any(path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        print(f"[BYOD] skip (no mesh): {path}")
        return None
    normalize(meshes)
    arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    mapped = set()
    for arm in arms:
        mapped |= rename_bones(arm)
    has_br_empties = bpy.data.objects.get("BR_Hips") is not None and not arms
    if (not arms or "BR_Hips" not in mapped) and not has_br_empties:
        add_empty_rig(meshes)
    if has_br_empties:
        mapped = {o.name for o in bpy.context.scene.objects if o.name in BR_NAMES}
    inf_fid, inf_form = infer(path)
    fid = fid or inf_fid or "custom"
    form = form or inf_form
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, f"{fid}_{form}_byod.glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True,
                              export_apply=True, export_image_format="AUTO")
    print(f"[BYOD] {path} -> {out}  (bones mapped: {sorted(mapped) or 'empty-rig'})")
    return out


def main():
    inp, out, fid, form = args()
    if not inp or not os.path.isdir(inp):
        raise SystemExit("Set INPUT_DIR (or pass it after --) to the folder with your extracted models.")
    found = []
    for root, _dirs, files in os.walk(inp):
        for f in files:
            if f.lower().endswith(MESH_EXTS):
                found.append(os.path.join(root, f))
    print(f"[BYOD] {len(found)} model file(s) found in {inp}")
    for p in sorted(found):
        try:
            process(p, out, fid, form)
        except Exception as exc:
            print(f"[BYOD] FAILED {p}: {exc}")


main()
