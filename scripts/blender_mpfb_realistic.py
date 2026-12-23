"""
Realistic Zoanthrope fighter generator (Blender 4.2 LTS + MPFB 2 / MakeHuman CC0 assets).

Builds 25 fighters x 2 forms (human + beast) as realistic, textured, skinned GLB files that drive
the launcher's 15-joint BR_* rig, replacing the toy-like primitive meshes.

  * Body, face, skin, eyes, eyebrows, hair and clothes come from MPFB2 + MakeHuman asset packs that
    are licensed CC0 (system assets, skins01/02, shirts01, pants01, shoes01, gloves01, hair01, suits02,
    bodyparts01).  See public/models/realistic/CREDITS.md.
  * Characters are ORIGINAL interpretations built from colour/proportion parameters
    (shared/fighterVisualProfiles.js) with generic stock clothing - not copies of any game's models.
  * Beast forms: hulked phenotype, Cycles-baked procedural fur (stripes/rosettes/scales/carapace),
    muzzle/snout sculpt on the real head mesh, ears/horns, claws, tail and wings.

Every bone of the exported BR_Rig has an identity rest rotation (all bones point +Z, roll 0), so the
launcher can drive joints with absolute Euler angles exactly like the old BR_* empties.

Usage:
  <blender-4.2>/blender --background --python scripts/blender_mpfb_realistic.py -- \
      /tmp/br_fighter_profiles.json public/models/realistic [fighterId[,fighterId...]] [human|beast|both]
Env: BR_SHARD="k/n" renders every n-th fighter starting at k.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from bl_ext.user_default.mpfb.services.humanservice import HumanService

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PROFILES = ARGS[0] if len(ARGS) > 0 else "/tmp/br_fighter_profiles.json"
OUT_DIR = os.path.abspath(ARGS[1] if len(ARGS) > 1 else "public/models/realistic")
ONLY = set(filter(None, (ARGS[2] if len(ARGS) > 2 else "").split(",")))
FORMS = {"human": ["human"], "beast": ["beast"]}.get(ARGS[3] if len(ARGS) > 3 else "both", ["human", "beast"])
TARGET_HEIGHT = 1.75
SKIN_TEX = 1024
CLOTH_TEX = 512

# --------------------------------------------------------------------------------------------
# Wardrobe: generic CC0 stock assets (folder names inside the MPFB data dir)
# --------------------------------------------------------------------------------------------
HAIR = {
    "male": {"spiky": "cortu_short_messy_hair", "slick": "short02", "wavy": "short04", "mohawk": "short03",
             "tufts": "short01", "braid": "ponytail01", "monk": None, "hood": "short01", "tophat": "short02",
             "tuskBeard": "short01", "curls": "afro01", "default": "short04"},
    "female": {"ponytails": "ponytail01", "bob": "bob02", "braid": "braid01", "spiky": "cortu_straight_bangs",
               "curls": "toigo_curled_under_bob", "miko": "long01", "default": "bob01"},
}
OUTFIT = {
    # outfitStyle: (top, bottom, shoes, gloves) - generic stock garments
    "male": {
        "vest": ("toigo_basic_tucked_t-shirt", "cortu_jeans_shorts", "culturalibre_male_boots", "learning_mma_fighting_gloves"),
        "gi": ("rehmanpolanski_viking_tunic", "toigo_harem_pants", "toigo_mj_cloth_shoes", None),
        "longCoat": ("male_casualsuit04", None, None, None),
        "shinobi": ("joachip_cyborg_suit", None, None, None),
        "wrestlerShell": (None, "cortu_jeans_shorts", "culturalibre_male_boots", "learning_mma_fighting_gloves"),
        "royalArmor": ("matcreator_mc-scifi-armor_helios", None, None, None),
        "tactical": ("namuhekam_male_polo_shirt", "cortu_cargo_pants", "culturalibre_male_boots", None),
        "ceremonial": ("rehmanpolanski_viking_tunic", "rehmanpolanski_viking_pants", "rehmanpolanski_viking_boots", None),
        "spySuit": ("male_elegantsuit01", None, None, None),
        "ringmaster": ("male_casualsuit06", None, None, None),
        "monkRobe": ("donitz_monk_robe_hood_off", None, "toigo_mj_cloth_shoes", None),
        "default": ("toigo_basic_tucked_t-shirt", "cortu_cargo_pants", "shoes02", None),
    },
    "female": {
        "gi": ("toigo_keyhole_tank_top", "toigo_harem_pants", "toigo_flats", None),
        "nurseJacket": ("female_casualsuit02", None, None, None),
        "tactical": ("toigo_turtleneck_halter_top", "cortu_cargo_pants", "toigo_ankle_boots_female", "toigo_gloves_short"),
        "bodysuit": ("matcreator_mc-bodysuit-2021", None, "scailman_gogo_platform_boots", None),
        "spySuit": ("matcreator_mc-skinsuit_2022", None, "toigo_stiletto_booties", "toigo_gloves_long"),
        "overalls": ("female_casualsuit01", None, None, None),
        "mikoRobe": ("donitz_monk_robe_hood_off", None, "toigo_ballet_flats", None),
        "default": ("female_sportsuit01", None, None, None),
    },
}
BEAST_PANTS = {"male": "cortu_jeans_shorts", "female": "cortu_jeans_shorts"}
HORNS = {"dragon": "culturalibre_minotaur_horns", "unborn": "jaldmic_houndoom_horns",
         "chimera": "freezychan_lucoa_quetzalcoatl_horns", "beetle": "culturalibre_faun_horns"}

# MPFB game_engine bones -> launcher BR joints (everything below a key bone follows it)
KEY_BONES = {
    "pelvis": "BR_Hips", "Root": "BR_Hips", "spine_01": "BR_Torso", "neck_01": "BR_Neck", "head": "BR_Head",
    "upperarm_l": "BR_ShoulderL", "lowerarm_l": "BR_ElbowL", "upperarm_r": "BR_ShoulderR", "lowerarm_r": "BR_ElbowR",
    "thigh_l": "BR_HipL", "calf_l": "BR_KneeL", "thigh_r": "BR_HipR", "calf_r": "BR_KneeR",
}
BR_PARENT = {
    "BR_Hips": None, "BR_Torso": "BR_Hips", "BR_Neck": "BR_Torso", "BR_Head": "BR_Neck",
    "BR_ShoulderL": "BR_Torso", "BR_ElbowL": "BR_ShoulderL", "BR_ShoulderR": "BR_Torso", "BR_ElbowR": "BR_ShoulderR",
    "BR_HipL": "BR_Hips", "BR_KneeL": "BR_HipL", "BR_HipR": "BR_Hips", "BR_KneeR": "BR_HipR",
    "BR_TailRoot": "BR_Hips", "BR_WingL": "BR_Torso", "BR_WingR": "BR_Torso",
}


# --------------------------------------------------------------------------------------------
# Colour helpers
# --------------------------------------------------------------------------------------------
def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def saturation(c):
    return float(c.max() - c.min())


def luminance(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


# --------------------------------------------------------------------------------------------
# Scene / MPFB construction
# --------------------------------------------------------------------------------------------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mhclo(folder, sub):
    root = os.path.join(bpy.utils.extension_path_user("bl_ext.user_default.mpfb"), "data", sub, folder)
    if not os.path.isdir(root):
        return None
    for f in os.listdir(root):
        if f.endswith(".mhclo"):
            return f"{folder}/{f}"
    return None


def skin_for(p, beast):
    g = "female" if p["gender"] == "female" else "male"
    tone = hex_rgb(p["skinColor"])
    lum = float(luminance(tone))
    if beast:
        return f"young_caucasian_{g}/young_caucasian_{g}.mhmat"
    if lum < 0.55 and saturation(tone) < 0.35:
        race = "african"
    elif tone[0] - tone[2] > 0.25 and lum < 0.8:
        race = "asian"
    else:
        race = "caucasian"
    return f"young_{race}_{g}/young_{race}_{g}.mhmat"


def phenotype(p, beast):
    fem = p["gender"] == "female"
    m = float(p.get("muscleScale", 1.0))
    h = float(p.get("heightScale", 1.0))
    tone = hex_rgb(p["skinColor"])
    race = {"asian": 0.55, "caucasian": 0.4, "african": 0.05}
    if luminance(tone) < 0.55 and saturation(tone) < 0.35:
        race = {"asian": 0.1, "caucasian": 0.2, "african": 0.7}
    return {
        "gender": 0.0 if fem else 1.0,
        "age": 0.5,
        "muscle": min(1.0, 0.55 + (m - 0.8) * 0.9 + (0.25 if beast else 0.0)),
        "weight": min(1.0, 0.45 + max(0.0, m - 1.0) * 0.8 + (0.15 if beast else 0.0)),
        "proportions": 0.85,
        "height": min(1.0, max(0.0, 0.5 + (h - 1.0) * 2.0)),
        "cupsize": 0.55, "firmness": 0.7,
        "race": race,
    }


HEAD_BY_ARCH = {
    "lupine": [("jaldmic_wolf_headv3", 1.0)],
    "feline": [("jaldmic_tiger_head", 1.0)],
    "lagomorph": [("jaldmic_rabbit_hare_head", 1.0), ("jaldmic_bunny_rabbit_ears_v2", 0.4)],
    "boar": [("jaldmic_bear_head", 0.55), ("elvs_piggy_nose1", 1.0), ("jaldmic_dropped_ears", 0.6)],
    "gorilla": [("jaldmic_bear_head", 0.35)],
    "simian": [("jaldmic_bear_head", 0.3)],
    "reptile": [("jaldmic_furry_mouth_reptile", 1.0)],
    "dragon": [("jaldmic_furry_mouth_reptile", 1.0)],
    "chameleon": [("jaldmic_furry_mouth_reptile", 0.85)],
    "avian": [("jaldmic_furry_mouth_reptile", 0.6)],
    "chiroptera": [("jaldmic_furrymouth_canine_v4", 0.5), ("jaldmic_canine_ears_v2", 1.0)],
    "talpid": [("jaldmic_squirrel_head", 0.55), ("jaldmic_perro_dog_head", 0.35)],
    "elephant": [("jaldmic_vaca_cow_head", 0.5), ("jaldmic_dropped_ears", 1.0)],
    "unborn": [("jaldmic_furry_mouth_reptile", 0.5), ("titleknown_catgirl_ears", 0.8)],
    "chimera": [("jaldmic_furry_mouth_feline_v4", 0.7), ("jaldmic_feline_ears_v2", 1.0)],
    "beetle": [],
}
HEAD_BY_FIGHTER = {
    "gado": [("jaldmic_lion", 1.0)],
    "shina": [("jaldmic_cat_head", 1.0)],
    "uriko": [("jaldmic_cat_head", 0.85)],
    "fang": [("jaldmic_perro_dog_head", 1.0)],
    "fox": [("jaldmic_wolf_headv3", 0.85), ("jaldmic_canine_ears_v2", 0.3)],
    "mana": [("jaldmic_wolf_headv3", 0.75)],
}


def head_targets(fid, arch):
    return HEAD_BY_FIGHTER.get(fid, HEAD_BY_ARCH.get(arch, []))


def build_human_info(f, beast):
    p = f["profile"]
    g = "female" if p["gender"] == "female" else "male"
    clothes = []
    hair = None
    if beast:
        clothes.append(mhclo(BEAST_PANTS[g], "clothes"))
        horn = HORNS.get(p.get("beastArchetype"))
        if horn:
            clothes.append(mhclo(horn, "clothes"))
    else:
        top, bottom, shoes, gloves = OUTFIT[g].get(p.get("outfitStyle"), OUTFIT[g]["default"])
        for item in (top, bottom, shoes, gloves):
            if item:
                clothes.append(mhclo(item, "clothes"))
        hname = HAIR[g].get(p.get("hairStyle"), HAIR[g]["default"])
        hair = mhclo(hname, "hair") if hname else None
    targets = []
    if beast:
        targets = [{"target": t, "value": v} for t, v in head_targets(f["id"], p.get("beastArchetype"))]
    info = {
        "name": f["id"],
        "phenotype": phenotype(p, beast),
        "rig": "game_engine",
        "eyes": "low-poly/low-poly.mhclo",
        "eyebrows": "" if beast else "eyebrow001/eyebrow001.mhclo",
        "eyelashes": "",
        "tongue": "", "teeth": "",
        "hair": hair or "",
        "proxy": "",
        "targets": targets,
        "clothes": [c for c in clothes if c],
        "skin_mhmat": skin_for(p, beast),
        "skin_material_type": "MAKESKIN",
        "eyes_material_type": "MAKESKIN",
        "clothes_material_type": "MAKESKIN",
        "skin_material_settings": {},
        "eyes_material_settings": {},
        "alternative_materials": {},
    }
    return info


def make_character(f, beast):
    info = build_human_info(f, beast)
    settings = HumanService.get_default_deserialization_settings()
    settings["subdiv_levels"] = 0
    body = HumanService.deserialize_from_dict(info, settings)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    return body, arm, meshes


# --------------------------------------------------------------------------------------------
# Geometry baking: arms down, apply shape keys & masks, decimate
# --------------------------------------------------------------------------------------------
def set_active(obj):
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)


def lower_arms(arm, abduct_deg=9.0):
    set_active(arm)
    bpy.ops.object.mode_set(mode="POSE")
    for side, sx in (("l", 1.0), ("r", -1.0)):
        for bone_name, nxt in ((f"upperarm_{side}", f"lowerarm_{side}"), (f"lowerarm_{side}", f"hand_{side}")):
            pb = arm.pose.bones.get(bone_name)
            child = arm.pose.bones.get(nxt)
            if not pb or not child:
                continue
            bpy.context.view_layer.update()
            head = pb.head.copy()
            cur = (child.head - head).normalized()
            a = math.radians(abduct_deg if bone_name.startswith("upper") else abduct_deg * 0.6)
            target = Vector((sx * math.sin(a), -0.02 if bone_name.startswith("lower") else 0.0, -math.cos(a))).normalized()
            q = cur.rotation_difference(target)
            pb.matrix = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")


def joint_positions(arm):
    bpy.context.view_layer.update()
    pos = {}
    for bone_name, br in KEY_BONES.items():
        pb = arm.pose.bones.get(bone_name)
        if pb and br not in pos:
            pos[br] = arm.matrix_world @ pb.head
    return pos


def bake_mesh(obj):
    set_active(obj)
    if obj.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError:
            obj.modifiers.remove(mod)


def decimate(obj, max_faces):
    faces = len(obj.data.polygons)
    if faces <= max_faces:
        return
    set_active(obj)
    mod = obj.modifiers.new("dec", "DECIMATE")
    mod.ratio = max(0.05, max_faces / faces)
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


# --------------------------------------------------------------------------------------------
# BR rig with identity rest rotations
# --------------------------------------------------------------------------------------------
def build_br_rig(joints, extra):
    data = bpy.data.armatures.new("BR_Rig")
    rig = bpy.data.objects.new("BR_Rig", data)
    bpy.context.scene.collection.objects.link(rig)
    set_active(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    all_joints = dict(joints)
    all_joints.update(extra)
    for name in BR_PARENT:
        if name not in all_joints:
            continue
        eb = data.edit_bones.new(name)
        h = Vector(all_joints[name])
        eb.head = h
        eb.tail = h + Vector((0, 0, 0.06))
        eb.roll = 0.0
    for name, parent in BR_PARENT.items():
        if parent and name in data.edit_bones and parent in data.edit_bones:
            data.edit_bones[name].parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def br_group_for(bone_name, mpfb_bones):
    b = mpfb_bones.get(bone_name)
    while b is not None:
        if b.name in KEY_BONES:
            return KEY_BONES[b.name]
        b = b.parent
    return None


def remap_weights(obj, mpfb_arm):
    bones = {b.name: b for b in mpfb_arm.data.bones}
    mapping = {}
    for vg in obj.vertex_groups:
        br = br_group_for(vg.name, bones)
        if br:
            mapping[vg.index] = br
    if not mapping:
        return
    me = obj.data
    acc = {}
    for v in me.vertices:
        w = {}
        for g in v.groups:
            br = mapping.get(g.group)
            if br and g.weight > 0:
                w[br] = w.get(br, 0.0) + g.weight
        acc[v.index] = w
    for vg in list(obj.vertex_groups):
        obj.vertex_groups.remove(vg)
    groups = {}
    for vi, w in acc.items():
        total = sum(w.values())
        if total <= 0:
            w, total = {"BR_Hips": 1.0}, 1.0
        for br, val in w.items():
            if br not in groups:
                groups[br] = obj.vertex_groups.new(name=br)
            groups[br].add([vi], val / total, "REPLACE")


def bind(obj, rig):
    obj.parent = rig
    obj.matrix_parent_inverse = Matrix.Identity(4)
    mod = obj.modifiers.new("BR_Rig", "ARMATURE")
    mod.object = rig


# --------------------------------------------------------------------------------------------
# Materials: simple Principled + baked/recoloured textures (glTF friendly, small)
# --------------------------------------------------------------------------------------------
def first_image(mat):
    if not mat or not mat.use_nodes:
        return None
    best = None
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image:
            name = n.image.name.lower()
            if any(k in name for k in ("norm", "bump", "spec", "rough")):
                continue
            best = n.image
    return best


def load_pixels(img, size):
    img = img.copy()
    if max(img.size) > size:
        img.scale(size, size)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4), w, h


def new_image(name, arr, alpha):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=alpha)
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.file_format = "PNG" if alpha else "JPEG"
    img.pack()
    return img


def tint(arr, color_hex, strength=0.85, gain=1.9):
    c = hex_rgb(color_hex)
    lum = luminance(arr[..., :3])[..., None]
    target = np.clip(lum * c * gain, 0, 1)
    out = arr.copy()
    out[..., :3] = arr[..., :3] * (1 - strength) + target * strength
    return out


def simple_material(name, img, alpha=False, rough=0.6, metal=0.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha:
            rnd = nt.nodes.new("ShaderNodeMath")
            rnd.operation = "ROUND"
            nt.links.new(tex.outputs["Alpha"], rnd.inputs[0])
            nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
            mat.blend_method = "CLIP"
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*srgb_to_lin(hex_rgb(emission)), 1.0)
        bsdf.inputs["Emission Strength"].default_value = 2.5
    return mat


def classify(obj_name):
    n = obj_name.lower()
    if ".body" in n or n.endswith("body"):
        return "skin"
    if "low-poly" in n or "high-poly" in n:
        return "eyes"
    if "eyebrow" in n or "eyelash" in n:
        return "brows"
    if "horn" in n:
        return "horn"
    if any(k in n for k in ("hair", "bob", "ponytail", "braid", "afro", "short0", "long0", "bangs")):
        return "hair"
    if any(k in n for k in ("boot", "shoe", "flats", "booties")):
        return "boots"
    if "glove" in n:
        return "gloves"
    if any(k in n for k in ("pants", "shorts", "trousers")):
        return "pants"
    return "top"


def retexture(meshes, p, beast, fur_img):
    cache = {}
    for obj in meshes:
        kind = classify(obj.name)
        for slot in obj.material_slots:
            src = slot.material
            key = (kind, src.name if src else "")
            if key in cache:
                slot.material = cache[key]
                continue
            img = first_image(src)
            mat = None
            if kind == "skin":
                if beast and fur_img is not None:
                    mat = simple_material(f"{p['id']}_fur", fur_img, rough=0.85)
                elif img is not None:
                    arr, _, _ = load_pixels(img, SKIN_TEX)
                    tone = hex_rgb(p["skinColor"])
                    if saturation(tone) > 0.3 or luminance(tone) < 0.35:  # non-natural skin (blue, metal...)
                        arr = tint(arr, p["skinColor"], 0.75, 1.7)
                    mat = simple_material(f"{p['id']}_skin", new_image(f"{p['id']}_skin", arr, False), rough=0.55)
            elif kind == "eyes":
                if img is not None:
                    arr, _, _ = load_pixels(img, 256)
                    if beast:
                        arr = tint(arr, p["eyeGlowColor"], 0.9, 2.4)
                    mat = simple_material(f"{p['id']}_eyes", new_image(f"{p['id']}_eyes", arr, False), rough=0.15,
                                          emission=p["eyeGlowColor"] if beast else None)
            elif kind in ("brows", "hair"):
                if img is not None:
                    arr, _, _ = load_pixels(img, CLOTH_TEX)
                    arr = tint(arr, p["hairColor"], 0.9, 2.3)
                    mat = simple_material(f"{p['id']}_{kind}", new_image(f"{p['id']}_{kind}", arr, True), rough=0.5)
            else:
                color = {"top": p.get("topColor"), "pants": p.get("pantsColor"), "boots": p.get("bootColor"),
                         "gloves": p.get("gloveColor"), "horn": "#e7e5e4"}.get(kind) or p.get("accentColor")
                if beast and kind == "pants":
                    color = p.get("pantsColor")
                if img is not None:
                    arr, _, _ = load_pixels(img, CLOTH_TEX)
                    has_alpha = bool((arr[..., 3] < 0.5).mean() > 0.01)
                    arr = tint(arr, color, 0.8 if kind != "horn" else 0.3)
                    mat = simple_material(f"{p['id']}_{kind}", new_image(f"{p['id']}_{kind}", arr, has_alpha),
                                          rough=0.45 if kind in ("boots", "gloves") else 0.75,
                                          metal=0.3 if "armor" in obj.name else 0.0)
                else:
                    c = srgb_to_lin(hex_rgb(color))
                    mat = simple_material(f"{p['id']}_{kind}", None, rough=0.6)
                    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*c, 1)
            if mat is not None:
                cache[key] = mat
                slot.material = mat


# --------------------------------------------------------------------------------------------
# Beast features
# --------------------------------------------------------------------------------------------
BELLY_Z = (1.0, 1.4)
NOSE_TIP = (0.0, -0.2, 1.6)
FUR_PATTERN = {"tigerStripes": "stripes", "leopardRosettes": "rosettes", "calico": "patches",
               "scales": "scales", "carapace": "carapace", "metallic": "metal", "biolum": "biolum"}


def bake_fur(body, p, size=1024):
    """Cycles-bake a seamless 3D procedural fur pattern into the body UV layout."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4
    img = bpy.data.images.new(f"{p['id']}_fur", size, size, alpha=False)
    mat = bpy.data.materials.new("fur_bake")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(emit.outputs[0], out.inputs[0])
    coord = nt.nodes.new("ShaderNodeTexCoord")
    prim = (*srgb_to_lin(hex_rgb(p["furPrimary"])), 1)
    sec = (*srgb_to_lin(hex_rgb(p["furSecondary"])), 1)
    dark = tuple(c * 0.18 for c in prim[:3]) + (1,)

    # fine fur fibres: stretched noise along body height
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (90, 90, 14)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])
    fib = nt.nodes.new("ShaderNodeTexNoise")
    fib.inputs["Scale"].default_value = 1.0
    fib.inputs["Detail"].default_value = 8
    nt.links.new(mapping.outputs[0], fib.inputs["Vector"])
    fib_ramp = nt.nodes.new("ShaderNodeValToRGB")
    fib_ramp.color_ramp.elements[0].color = tuple(c * 0.62 for c in prim[:3]) + (1,)
    fib_ramp.color_ramp.elements[1].color = tuple(min(1, c * 1.25) for c in prim[:3]) + (1,)
    nt.links.new(fib.outputs["Fac"], fib_ramp.inputs[0])

    # large fur clumps: darker / lighter tufts
    clump = nt.nodes.new("ShaderNodeTexNoise")
    clump.inputs["Scale"].default_value = 16.0
    clump.inputs["Detail"].default_value = 4
    nt.links.new(coord.outputs["Object"], clump.inputs["Vector"])
    clump_ramp = nt.nodes.new("ShaderNodeValToRGB")
    clump_ramp.color_ramp.elements[0].color = (0.55, 0.55, 0.55, 1)
    clump_ramp.color_ramp.elements[1].color = (1.15, 1.15, 1.15, 1)
    nt.links.new(clump.outputs["Fac"], clump_ramp.inputs[0])
    clumped = nt.nodes.new("ShaderNodeMix")
    clumped.data_type = "RGBA"
    clumped.blend_type = "MULTIPLY"
    clumped.inputs["Factor"].default_value = 1.0
    nt.links.new(fib_ramp.outputs[0], clumped.inputs["A"])
    nt.links.new(clump_ramp.outputs[0], clumped.inputs["B"])

    # lighter belly stripe + muzzle/chin (secondary fur colour)
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(coord.outputs["Normal"], sep.inputs[0])
    front = nt.nodes.new("ShaderNodeMapRange")
    front.inputs["From Min"].default_value = -0.45
    front.inputs["From Max"].default_value = -0.9
    nt.links.new(sep.outputs["Y"], front.inputs["Value"])
    sep_o = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(coord.outputs["Object"], sep_o.inputs[0])
    absx = nt.nodes.new("ShaderNodeMath")
    absx.operation = "ABSOLUTE"
    nt.links.new(sep_o.outputs["X"], absx.inputs[0])
    centre = nt.nodes.new("ShaderNodeMapRange")
    centre.inputs["From Min"].default_value = 0.11
    centre.inputs["From Max"].default_value = 0.04
    nt.links.new(absx.outputs[0], centre.inputs["Value"])
    band = nt.nodes.new("ShaderNodeMapRange")  # torso only (between hips and neck)
    band.inputs["From Min"].default_value = BELLY_Z[0]
    band.inputs["From Max"].default_value = BELLY_Z[0] + 0.08
    nt.links.new(sep_o.outputs["Z"], band.inputs["Value"])
    band_top = nt.nodes.new("ShaderNodeMapRange")
    band_top.inputs["From Min"].default_value = BELLY_Z[1]
    band_top.inputs["From Max"].default_value = BELLY_Z[1] - 0.06
    nt.links.new(sep_o.outputs["Z"], band_top.inputs["Value"])
    m1 = nt.nodes.new("ShaderNodeMath"); m1.operation = "MULTIPLY"
    nt.links.new(front.outputs[0], m1.inputs[0]); nt.links.new(centre.outputs[0], m1.inputs[1])
    m2 = nt.nodes.new("ShaderNodeMath"); m2.operation = "MULTIPLY"
    nt.links.new(band.outputs[0], m2.inputs[0]); nt.links.new(band_top.outputs[0], m2.inputs[1])
    belly = nt.nodes.new("ShaderNodeMath"); belly.operation = "MULTIPLY"
    nt.links.new(m1.outputs[0], belly.inputs[0]); nt.links.new(m2.outputs[0], belly.inputs[1])
    # muzzle / chin: distance from nose tip
    nose = nt.nodes.new("ShaderNodeCombineXYZ")
    nose.inputs[0].default_value, nose.inputs[1].default_value, nose.inputs[2].default_value = NOSE_TIP
    dist = nt.nodes.new("ShaderNodeVectorMath"); dist.operation = "DISTANCE"
    nt.links.new(coord.outputs["Object"], dist.inputs[0]); nt.links.new(nose.outputs[0], dist.inputs[1])
    muzzle = nt.nodes.new("ShaderNodeMapRange")
    muzzle.inputs["From Min"].default_value = 0.09
    muzzle.inputs["From Max"].default_value = 0.05
    nt.links.new(dist.outputs["Value"], muzzle.inputs["Value"])
    lighter = nt.nodes.new("ShaderNodeMath"); lighter.operation = "MAXIMUM"
    nt.links.new(belly.outputs[0], lighter.inputs[0]); nt.links.new(muzzle.outputs[0], lighter.inputs[1])
    mix_belly = nt.nodes.new("ShaderNodeMix")
    mix_belly.data_type = "RGBA"
    nt.links.new(lighter.outputs[0], mix_belly.inputs["Factor"])
    nt.links.new(clumped.outputs["Result"], mix_belly.inputs["A"])
    mix_belly.inputs["B"].default_value = sec
    # dark wet nose
    nose_dark = nt.nodes.new("ShaderNodeMapRange")
    nose_dark.inputs["From Min"].default_value = 0.024
    nose_dark.inputs["From Max"].default_value = 0.014
    nt.links.new(dist.outputs["Value"], nose_dark.inputs["Value"])
    mix_nose = nt.nodes.new("ShaderNodeMix")
    mix_nose.data_type = "RGBA"
    nt.links.new(nose_dark.outputs[0], mix_nose.inputs["Factor"])
    nt.links.new(mix_belly.outputs["Result"], mix_nose.inputs["A"])
    mix_nose.inputs["B"].default_value = (0.02, 0.018, 0.018, 1)
    color_out = mix_nose.outputs["Result"]

    kind = FUR_PATTERN.get(p.get("pattern"), "solid")
    if kind in ("stripes", "rosettes", "patches", "scales", "carapace", "biolum"):
        pat_fac = None
        if kind == "stripes":
            wave = nt.nodes.new("ShaderNodeTexWave")
            wave.wave_type = "BANDS"
            wave.bands_direction = "Z"
            wave.inputs["Scale"].default_value = 2.2
            wave.inputs["Distortion"].default_value = 9.0
            wave.inputs["Detail"].default_value = 3.0
            nt.links.new(coord.outputs["Object"], wave.inputs["Vector"])
            ramp = nt.nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.78
            ramp.color_ramp.elements[1].position = 0.9
            nt.links.new(wave.outputs["Fac"], ramp.inputs[0])
            pat_fac = ramp.outputs[0]
        elif kind in ("rosettes", "patches", "scales", "carapace"):
            vor = nt.nodes.new("ShaderNodeTexVoronoi")
            vor.feature = "DISTANCE_TO_EDGE" if kind in ("rosettes", "scales", "carapace") else "F1"
            vor.inputs["Scale"].default_value = {"rosettes": 9.0, "patches": 3.0, "scales": 38.0, "carapace": 7.0}[kind]
            nt.links.new(coord.outputs["Object"], vor.inputs["Vector"])
            ramp = nt.nodes.new("ShaderNodeValToRGB")
            if kind == "patches":
                ramp.color_ramp.elements[0].position = 0.35
                ramp.color_ramp.elements[1].position = 0.4
                nt.links.new(vor.outputs["Color"], ramp.inputs[0])
            else:
                ramp.color_ramp.elements[0].position = 0.0
                ramp.color_ramp.elements[1].position = 0.06
                ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
                ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
                nt.links.new(vor.outputs["Distance"], ramp.inputs[0])
            pat_fac = ramp.outputs[0]
        elif kind == "biolum":
            noise = nt.nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 6.0
            nt.links.new(coord.outputs["Object"], noise.inputs["Vector"])
            ramp = nt.nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.6
            ramp.color_ramp.elements[1].position = 0.64
            nt.links.new(noise.outputs["Fac"], ramp.inputs[0])
            pat_fac = ramp.outputs[0]
        mix_pat = nt.nodes.new("ShaderNodeMix")
        mix_pat.data_type = "RGBA"
        nt.links.new(pat_fac, mix_pat.inputs["Factor"])
        nt.links.new(color_out, mix_pat.inputs["A"])
        mix_pat.inputs["B"].default_value = (*srgb_to_lin(hex_rgb(p["eyeGlowColor"])), 1) if kind == "biolum" else (
            sec if kind == "patches" else dark)
        color_out = mix_pat.outputs["Result"]
    nt.links.new(color_out, emit.inputs["Color"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.nodes.active = tex

    saved = [s.material for s in body.material_slots]
    for s in body.material_slots:
        s.material = mat
    set_active(body)
    scene.render.bake.margin = 8
    bpy.ops.object.bake(type="EMIT")
    for s, m in zip(body.material_slots, saved):
        s.material = m
    img.file_format = "JPEG"
    img.pack()
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    return img


def sculpt_muzzle(body, joints, arch, has_head_target=False):
    """Push the real face forward into a snout/muzzle (rest pose, before rigging)."""
    lengths = {"lupine": 0.15, "feline": 0.075, "boar": 0.09, "reptile": 0.13, "dragon": 0.14, "chimera": 0.1,
               "unborn": 0.06, "talpid": 0.11, "chameleon": 0.09, "lagomorph": 0.045, "simian": 0.035,
               "gorilla": 0.035, "elephant": 0.06, "avian": 0.08, "chiroptera": 0.05}
    L = 0.0 if has_head_target else lengths.get(arch, 0.0)
    if L <= 0:
        L = 0.0
    head = joints["BR_Head"]
    neck = joints["BR_Neck"]
    hh = max(0.18, (head.z - neck.z) * 2.2)
    me = body.data
    nose_z = head.z + hh * 0.18
    front_y = min(v.co.y for v in me.vertices if v.co.z > head.z and v.co.z < head.z + hh * 0.6 and abs(v.co.x) < 0.03)
    for v in me.vertices:
        co = v.co
        if co.z < head.z - 0.04 or co.z > head.z + hh * 0.55:
            continue
        depth = (co.y - front_y)  # 0 at nose tip, positive towards back of head
        if depth > 0.09:
            continue
        fy = max(0.0, 1.0 - depth / 0.09) ** 1.6
        fz = math.exp(-((co.z - nose_z) / (hh * 0.21)) ** 2)
        fx = math.exp(-(co.x / 0.055) ** 2)
        w = fy * fz * (0.55 + 0.45 * fx)
        co.y -= L * w
        co.z -= L * 0.18 * w
        co.x *= 1.0 - 0.25 * w
    me.update()
    tip = min(me.vertices, key=lambda v: v.co.y if abs(v.co.x) < 0.02 and abs(v.co.z - nose_z) < hh * 0.2 else 9)
    return tuple(tip.co)


def add_claws(meshes, arm, p, form_parent_mat):
    bm = bmesh.new()
    tips = [b for b in arm.pose.bones if b.name.endswith(("_03_l", "_03_r")) and not b.name.startswith("thumb")]
    for b in tips:
        base = arm.matrix_world @ b.tail
        d = (arm.matrix_world.to_3x3() @ (b.tail - b.head)).normalized()
        if b.name.startswith("ball"):
            d = Vector((0, -1, -0.25)).normalized()
            for dx in (-0.02, 0.0, 0.02):
                _cone(bm, base + Vector((dx, -0.03, -0.02)), base + Vector((dx, -0.03, -0.02)) + d * 0.04, 0.006)
        else:
            _cone(bm, base, base + d * (0.06 if p.get("clawStyle") == "moleBlades" else 0.035), 0.0055)
    me = bpy.data.meshes.new("claws")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(f"{p['id']}.claws", me)
    bpy.context.scene.collection.objects.link(obj)
    mat = simple_material(f"{p['id']}_claw", None, rough=0.25, metal=0.2)
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.85, 0.82, 0.75, 1)
    obj.data.materials.append(mat)
    return obj


def _cone(bm, a, b, r, segs=6):
    axis = (b - a)
    if axis.length < 1e-6:
        return
    q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
    ring = []
    for i in range(segs):
        t = 2 * math.pi * i / segs
        ring.append(bm.verts.new(a + q @ Vector((math.cos(t) * r, math.sin(t) * r, 0))))
    tip = bm.verts.new(b)
    for i in range(segs):
        bm.faces.new((ring[i], ring[(i + 1) % segs], tip))
    bm.faces.new(list(reversed(ring)))


def add_tail(joints, p, fur_mat):
    hips = joints["BR_Hips"]
    root = hips + Vector((0, 0.11, -0.04))
    arch = p.get("beastArchetype")
    length = {"feline": 0.75, "lupine": 0.55, "reptile": 0.85, "dragon": 0.95, "chameleon": 0.8, "lagomorph": 0.1,
              "chimera": 0.8, "boar": 0.18}.get(arch, 0.45)
    r0 = {"lupine": 0.07, "dragon": 0.09, "reptile": 0.08, "lagomorph": 0.07}.get(arch, 0.045)
    bm = bmesh.new()
    n_seg, segs = 14, 10
    rings = []
    for i in range(n_seg + 1):
        t = i / n_seg
        c = root + Vector((0, length * t * 0.85, -length * 0.55 * math.sin(t * 1.4) + length * 0.4 * t * t))
        r = r0 * (1 - 0.85 * t) * (1.25 if arch == "lupine" and 0.2 < t < 0.8 else 1.0)
        rings.append([bm.verts.new(c + Vector((math.cos(2 * math.pi * k / segs) * r, 0,
                                                math.sin(2 * math.pi * k / segs) * r))) for k in range(segs)])
    for i in range(n_seg):
        for k in range(segs):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % segs], rings[i + 1][(k + 1) % segs], rings[i + 1][k]))
    bm.verts.new(rings[-1][0].co)
    me = bpy.data.meshes.new("tail")
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(f"{p['id']}.tail", me)
    bpy.context.scene.collection.objects.link(obj)
    me.uv_layers.new(name="UVMap")
    obj.data.materials.append(fur_mat)
    return obj, root


def add_wings(joints, p):
    objs = []
    t = joints["BR_Torso"]
    neck = joints["BR_Neck"]
    for sx, name in ((1, "BR_WingL"), (-1, "BR_WingR")):
        root = Vector((sx * 0.09, t.y + 0.1, (t.z + neck.z) * 0.5 + 0.05))
        bm = bmesh.new()
        pts = [root, root + Vector((sx * 0.55, 0.15, 0.35)), root + Vector((sx * 1.0, 0.2, 0.05)),
               root + Vector((sx * 0.8, 0.18, -0.35)), root + Vector((sx * 0.45, 0.12, -0.5)), root + Vector((sx * 0.15, 0.08, -0.4))]
        vs = [bm.verts.new(c) for c in pts]
        for i in range(1, len(vs) - 1):
            bm.faces.new((vs[0], vs[i], vs[i + 1]))
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.01)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(f"{p['id']}.{name}", me)
        bpy.context.scene.collection.objects.link(obj)
        mat = simple_material(f"{p['id']}_wing", None, rough=0.7)
        mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb_to_lin(hex_rgb(p["furSecondary"])) * 0.6, 1)
        obj.data.materials.append(mat)
        objs.append((obj, name, root))
    return objs


def weight_all(obj, group):
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=group)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def weight_claws(obj, joints):
    obj.vertex_groups.clear()
    groups = {n: obj.vertex_groups.new(name=n) for n in ("BR_ElbowL", "BR_ElbowR", "BR_KneeL", "BR_KneeR")}
    for v in obj.data.vertices:
        low = v.co.z < joints["BR_KneeL"].z
        side = "L" if v.co.x > 0 else "R"
        groups[("BR_Knee" if low else "BR_Elbow") + side].add([v.index], 1.0, "REPLACE")


# --------------------------------------------------------------------------------------------
# Normalise & export
# --------------------------------------------------------------------------------------------
def normalise_height(objs, rig):
    mins_z, maxs_z = 1e9, -1e9
    for o in objs:
        for v in o.data.vertices:
            z = (o.matrix_world @ v.co).z
            mins_z, maxs_z = min(mins_z, z), max(maxs_z, z)
    return TARGET_HEIGHT / max(1e-6, maxs_z - mins_z), mins_z


def export(path, rig, objs):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    rig.select_set(True)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_skins=True, export_animations=False, export_morph=False, export_image_format="WEBP",
        export_image_quality=80, export_draco_mesh_compression_enable=False, export_def_bones=False,
        export_hierarchy_flatten_bones=False, export_rest_position_armature=True,
    )


def build(f, form):
    reset()
    beast = form == "beast"
    p = f["profile"]
    body, arm, meshes = make_character(f, beast)
    lower_arms(arm)
    joints = joint_positions(arm)
    for o in meshes:
        bake_mesh(o)
    # remove hidden helper geometry left over by masks
    if beast:
        global NOSE_TIP, BELLY_Z
        NOSE_TIP = sculpt_muzzle(body, joints, p.get("beastArchetype"), bool(head_targets(f["id"], p.get("beastArchetype"))))
        BELLY_Z = (joints["BR_Hips"].z - 0.05, joints["BR_Neck"].z - 0.03)
    fur_img = bake_fur(body, p) if beast else None
    budgets = {"skin": 7000, "hair": 2600, "eyes": 400, "brows": 300, "boots": 1300, "gloves": 900}
    for o in meshes:
        decimate(o, budgets.get(classify(o.name), 1800))
    retexture(meshes, p, beast, fur_img)
    extra = {}
    extras_objs = []
    if beast:
        fur_mat = next((s.material for s in body.material_slots if s.material), None)
        claws = add_claws(meshes, arm, p, None)
        weight_claws(claws, joints)
        extras_objs.append(claws)
        if p.get("tailCount", 0) > 0:
            tail, troot = add_tail(joints, p, fur_mat)
            weight_all(tail, "BR_TailRoot")
            extra["BR_TailRoot"] = troot
            extras_objs.append(tail)
        if p.get("hasWings"):
            for wobj, wname, wroot in add_wings(joints, p):
                weight_all(wobj, wname)
                extra[wname] = wroot
                extras_objs.append(wobj)
    for o in meshes:
        remap_weights(o, arm)
    # scale everything so the fighter is TARGET_HEIGHT tall with feet on z=0
    all_objs = meshes + extras_objs
    for o in all_objs:
        o.parent = None
    scale, minz = normalise_height(all_objs, None)
    S = Matrix.Diagonal((scale, scale, scale, 1.0)) @ Matrix.Translation((0, 0, -minz))
    for o in all_objs:
        o.data.transform(S @ o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
    joints = {k: S @ v for k, v in joints.items()}
    extra = {k: S @ v for k, v in extra.items()}
    bpy.data.objects.remove(arm)
    rig = build_br_rig(joints, extra)
    for o in all_objs:
        o.name = f"{f['id']}_{form}_{classify(o.name)}"
        bind(o, rig)
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, f"{f['id']}_{form}.glb")
    export(path, rig, all_objs)
    tris = sum(sum(len(pl.vertices) - 2 for pl in o.data.polygons) for o in all_objs)
    print(f"[REAL] {f['id']} {form}: {os.path.getsize(path) / 1024:.0f} KB, {tris} tris -> {path}")
    return {"fighterId": f["id"], "name": f["name"], "beast": f.get("beast", ""), "form": form,
            "file": os.path.basename(path), "sizeBytes": os.path.getsize(path), "triangles": tris}


def main():
    fighters = json.load(open(PROFILES, encoding="utf-8"))
    if ONLY:
        fighters = [f for f in fighters if f["id"] in ONLY]
    shard = os.environ.get("BR_SHARD")
    if shard:
        k, n = (int(x) for x in shard.split("/"))
        fighters = fighters[k::n]
    results = []
    for f in fighters:
        for form in FORMS:
            try:
                results.append(build(f, form))
            except Exception as exc:
                import traceback
                traceback.print_exc()
                print(f"[REAL] FAILED {f['id']} {form}: {exc}")
    tag = shard.replace("/", "of") if shard else "all"
    with open(os.path.join(OUT_DIR, f"manifest.{tag}.json"), "w", encoding="utf-8") as fh:
        json.dump(results, fh, indent=2)


main()
