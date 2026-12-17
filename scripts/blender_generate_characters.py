import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector


def argv_after_double_dash():
    if "--" not in sys.argv:
        return []
    return sys.argv[sys.argv.index("--") + 1 :]


def hex_to_linear(hex_color):
    s = str(hex_color or "#cccccc").lstrip("#")
    if len(s) != 6:
        return (0.6, 0.6, 0.6, 1.0)
    r = int(s[0:2], 16) / 255.0
    g = int(s[2:4], 16) / 255.0
    b = int(s[4:6], 16) / 255.0

    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (lin(r), lin(g), lin(b), 1.0)


def t2b(tx, ty, tz):
    """Map Three.js local (+X left, +Y up, +Z forward) to Blender (+X left, +Z up, -Y forward).
    With glTF export_yup=True, exported glTF equals (tx, ty, tz) identically!"""
    return (tx, -tz, ty)


def make_mat(name, hex_color, roughness=0.5, metalness=0.1, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_linear(hex_color)
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = metalness
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if emission_hex and emission_strength > 0.0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = hex_to_linear(emission_hex)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_joint(name, parent, three_pos):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.06
    bpy.context.scene.collection.objects.link(empty)
    if parent is not None:
        empty.parent = parent
    empty.location = t2b(*three_pos)
    return empty


def create_mesh_obj(name, parent, bm, mat, subsurf=1, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(mat)
    if subsurf > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
    return obj


def bm_add_lathe(bm, profile_ry, segs=12, scale_xyz=(1.0, 1.0, 1.0), offset_three=(0.0, 0.0, 0.0), cap=True):
    sx, sy, sz = scale_xyz
    ox, oy, oz = offset_three
    rings = []
    for radius, ty in profile_ry:
        r = max(0.002, radius)
        ring = []
        for i in range(segs):
            ang = (2.0 * math.pi * i) / segs
            tx = ox + math.cos(ang) * r * sx
            vz = oz + math.sin(ang) * r * sz
            vy = oy + ty * sy
            ring.append(bm.verts.new(t2b(tx, vy, vz)))
        rings.append(ring)

    for r_idx in range(len(rings) - 1):
        a = rings[r_idx]
        b = rings[r_idx + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((a[i], a[ni], b[ni], b[i]))

    if cap and len(rings) >= 2:
        c_bot = bm.verts.new(t2b(ox, oy + profile_ry[0][1] * sy, oz))
        c_top = bm.verts.new(t2b(ox, oy + profile_ry[-1][1] * sy, oz))
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((c_bot, rings[0][ni], rings[0][i]))
            bm.faces.new((c_top, rings[-1][i], rings[-1][ni]))


def bm_add_ellipsoid(bm, center_three, radii_three, segs=10, rings=7):
    cx, cy, cz = center_three
    rx, ry, rz = radii_three
    mat = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    for v in mat["verts"]:
        tx = cx + v.co.x * rx
        ty = cy + v.co.z * ry
        tz = cz - v.co.y * rz
        v.co = Vector(t2b(tx, ty, tz))


def bm_add_box(bm, center_three, size_three, rot_three=(0.0, 0.0, 0.0)):
    res = bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size_three
    cx, cy, cz = center_three
    rx, ry, rz = rot_three
    for v in res["verts"]:
        x = v.co.x * sx
        y = v.co.y * sy
        z = v.co.z * sz
        if rx:
            ny = y * math.cos(rx) - z * math.sin(rx)
            nz = y * math.sin(rx) + z * math.cos(rx)
            y, z = ny, nz
        if ry:
            nx = x * math.cos(ry) + z * math.sin(ry)
            nz = -x * math.sin(ry) + z * math.cos(ry)
            x, z = nx, nz
        if rz:
            nx = x * math.cos(rz) - y * math.sin(rz)
            ny = x * math.sin(rz) + y * math.cos(rz)
            x, y = nx, ny
        v.co = Vector(t2b(cx + x, cy + y, cz + z))


def bm_add_cone_between(bm, p0_three, p1_three, r0, r1, segs=8):
    x0, y0, z0 = p0_three
    x1, y1, z1 = p1_three
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    length = math.sqrt(dx * dx + dy * dy + dz * dz) or 1e-4
    fwd = Vector((dx / length, dy / length, dz / length))
    up_ref = Vector((0.0, 1.0, 0.0)) if abs(fwd.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    right = fwd.cross(up_ref).normalized()
    up = right.cross(fwd).normalized()

    ring0 = []
    ring1 = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        nvec = right * ca + up * sa
        p_a = Vector((x0, y0, z0)) + nvec * max(0.002, r0)
        p_b = Vector((x1, y1, z1)) + nvec * max(0.002, r1)
        ring0.append(bm.verts.new(t2b(p_a.x, p_a.y, p_a.z)))
        ring1.append(bm.verts.new(t2b(p_b.x, p_b.y, p_b.z)))

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i]))
    bm.faces.new(tuple(reversed(ring0)))
    bm.faces.new(tuple(ring1))


def build_character_glb(entry, is_beast, out_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    p = entry["profile"]
    m_scale = min(1.28, p.get("muscleScale", 1.0) * (1.14 if is_beast else 1.0))
    is_fem = p.get("gender") == "female"
    archetype = p.get("beastArchetype", "lupine")

    # Materials
    skin_mat = make_mat("Skin_Or_Fur", p["furPrimary"] if is_beast else p["skinColor"], roughness=0.58 if is_beast else 0.45, metalness=0.05)
    torso_mat = make_mat(
        "Torso_Mat",
        p["furPrimary"] if is_beast else p["topColor"],
        roughness=0.25 if (is_beast and p.get("pattern") == "metallic") else 0.5,
        metalness=0.72 if (is_beast and p.get("pattern") == "metallic") else 0.14,
    )
    pants_mat = make_mat("Pants_Mat", p["furPrimary"] if is_beast else p["pantsColor"], roughness=0.55)
    sec_mat = make_mat("Secondary_Mat", p["furSecondary"] if is_beast else p["innerColor"], roughness=0.48)
    glove_mat = make_mat("Glove_Mat", p["furSecondary"] if is_beast else p["gloveColor"], roughness=0.38, metalness=0.22)
    boot_mat = make_mat("Boot_Mat", p["furPrimary"] if is_beast else p["bootColor"], roughness=0.42, metalness=0.2)
    hair_mat = make_mat("Hair_Mat", p["hairColor"], roughness=0.6)
    accent_mat = make_mat("Accent_Mat", p["accentColor"], roughness=0.34, metalness=0.38)
    metal_mat = make_mat("Metal_Claw_Mat", "#dbeafe", roughness=0.18, metalness=0.9)
    glow_mat = make_mat("Eye_Glow_Mat", p["eyeGlowColor"], roughness=0.25, metalness=0.1, emission_hex=p["eyeGlowColor"], emission_strength=2.2)
    dark_mat = make_mat("Dark_Detail_Mat", "#0f172a", roughness=0.35, metalness=0.2)
    sclera_mat = make_mat("Eye_White_Mat", "#f8fafc", roughness=0.25, emission_hex="#ffffff", emission_strength=0.15)

    shoulder_w = 0.19 if is_fem else 0.255
    waist_w = 0.105 if is_fem else 0.135
    shoulder_x = shoulder_w * m_scale + 0.052
    hip_x = 0.11 * min(1.22, m_scale)

    # Joint Hierarchy (Exact 15-node BR_* compatible with kumite3dBuilder RigJoints)
    hips = create_joint("BR_Hips", None, (0.0, 0.88, 0.0))
    torso = create_joint("BR_Torso", hips, (0.0, 0.08, 0.0))
    neck = create_joint("BR_Neck", torso, (0.0, 0.49, 0.0))
    head = create_joint("BR_Head", neck, (0.0, 0.175, 0.01))

    shoulder_l = create_joint("BR_ShoulderL", torso, (shoulder_x, 0.39, 0.0))
    elbow_l = create_joint("BR_ElbowL", shoulder_l, (0.0, -0.27, 0.0))
    shoulder_r = create_joint("BR_ShoulderR", torso, (-shoulder_x, 0.39, 0.0))
    elbow_r = create_joint("BR_ElbowR", shoulder_r, (0.0, -0.27, 0.0))

    hip_l = create_joint("BR_HipL", hips, (hip_x, -0.05, 0.0))
    knee_l = create_joint("BR_KneeL", hip_l, (0.0, -0.42, 0.0))
    hip_r = create_joint("BR_HipR", hips, (-hip_x, -0.05, 0.0))
    knee_r = create_joint("BR_KneeR", hip_r, (0.0, -0.42, 0.0))

    # 1. Pelvis & Belt Buckle
    bm = bmesh.new()
    bm_add_lathe(bm, [(0.132 * m_scale, -0.075), (0.155 * m_scale, 0.0), (0.14 * m_scale, 0.08)], segs=12, scale_xyz=(1.05, 1.0, 0.72))
    create_mesh_obj("Pelvis", hips, bm, pants_mat, subsurf=1)

    bm_belt = bmesh.new()
    bm_add_box(bm_belt, (0.0, 0.06, 0.115 * m_scale), (0.095, 0.055, 0.04))
    bm_add_lathe(bm_belt, [(0.144 * m_scale, 0.045), (0.144 * m_scale, 0.078)], segs=12, scale_xyz=(1.06, 1.0, 0.74))
    create_mesh_obj("Belt_Buckle", hips, bm_belt, accent_mat, subsurf=0)

    # 2. Muscular V-Taper Torso & Anatomy
    bm_torso = bmesh.new()
    bm_add_lathe(
        bm_torso,
        [
            (waist_w * m_scale, 0.0),
            ((waist_w + 0.032) * m_scale, 0.14),
            ((shoulder_w * 0.96) * m_scale, 0.31),
            (shoulder_w * m_scale, 0.4),
            ((shoulder_w * 0.68) * m_scale, 0.47),
            (0.062, 0.5),
        ],
        segs=14,
        scale_xyz=(1.08, 1.0, 0.68),
    )
    for sx_sign in (-1.0, 1.0):
        bm_add_ellipsoid(bm_torso, (sx_sign * 0.082 * m_scale, 0.34, 0.09 * m_scale), (0.092 * m_scale, 0.072 * m_scale, 0.052 * m_scale), segs=10, rings=6)
    create_mesh_obj("Torso_Chest", torso, bm_torso, torso_mat, subsurf=1)

    # Chest / Outfit / Beast Shell adornments on Torso
    bm_outfit = bmesh.new()
    outfit_style = p.get("outfitStyle", "vest")
    if is_beast:
        # Lighter chest/belly fur plate
        bm_add_ellipsoid(bm_outfit, (0.0, 0.27, 0.085 * m_scale), (0.14 * m_scale, 0.16, 0.075 * m_scale), segs=10, rings=6)
        if archetype in ("beetle", "mantis"):
            bm_add_ellipsoid(bm_outfit, (0.0, 0.24, -0.11 * m_scale), (0.21 * m_scale, 0.26, 0.12), segs=10, rings=6)
        elif p.get("pattern") == "tigerStripes":
            for sy in (0.14, 0.26, 0.37):
                bm_add_box(bm_outfit, (0.0, sy, 0.0), (shoulder_w * m_scale * 1.9, 0.025, 0.28 * m_scale))
        elif archetype in ("dragon", "chimera"):
            for i in range(4):
                bm_add_cone_between(bm_outfit, (0.0, 0.42 - i * 0.09, -0.11), (0.0, 0.44 - i * 0.09, -0.22), 0.032, 0.005, segs=6)
    else:
        if outfit_style == "longCoat":
            bm_add_lathe(bm_outfit, [(0.19 * m_scale, -0.34), (0.145 * m_scale, 0.08)], segs=12, scale_xyz=(1.05, 1.0, 0.72), cap=False)
        elif outfit_style in ("vest", "tactical", "nurseJacket"):
            for s in (-1.0, 1.0):
                bm_add_box(bm_outfit, (s * 0.12 * m_scale, 0.43, 0.02), (0.07, 0.045, 0.18), rot_three=(0.0, 0.0, -s * 0.25))
        elif outfit_style in ("gi", "shinobi"):
            bm_add_box(bm_outfit, (0.0, 0.30, 0.115 * m_scale), (0.06, 0.34, 0.03), rot_three=(0.0, 0.0, 0.5))
    if len(bm_outfit.verts) > 0:
        create_mesh_obj("Torso_Overlay", torso, bm_outfit, sec_mat if is_beast else accent_mat, subsurf=1)
    else:
        bm_outfit.free()

    # 3. Neck & Sculpted Cranium
    bm_neck = bmesh.new()
    bm_add_lathe(bm_neck, [(0.068, 0.0), (0.056, 0.05), (0.054, 0.095)], segs=10)
    create_mesh_obj("Neck_Col", neck, bm_neck, skin_mat, subsurf=1)

    bm_head = bmesh.new()
    bm_add_ellipsoid(bm_head, (0.0, 0.0, 0.0), (0.124, 0.142, 0.132), segs=14, rings=8)
    if not is_beast:
        # Nose & Jawline
        bm_add_ellipsoid(bm_head, (0.0, -0.055, 0.038), (0.075, 0.062, 0.088), segs=10, rings=6)
        bm_add_cone_between(bm_head, (0.0, 0.015, 0.12), (0.0, -0.025, 0.152), 0.016, 0.008, segs=6)
    create_mesh_obj("Head_Cranium", head, bm_head, skin_mat, subsurf=1)

    # Eyes (Glowing Iris + Dark/White sclera)
    bm_eyes = bmesh.new()
    for s in (-1.0, 1.0):
        bm_add_ellipsoid(bm_eyes, (s * 0.044, 0.015, 0.118 if not is_beast else 0.122), (0.021, 0.016, 0.012), segs=8, rings=5)
    create_mesh_obj("Head_Eyes", head, bm_eyes, glow_mat if is_beast else glow_mat, subsurf=0)

    if not is_beast:
        # Human Eye Sclera whites behind glowing irises
        bm_whites = bmesh.new()
        for s in (-1.0, 1.0):
            bm_add_ellipsoid(bm_whites, (s * 0.044, 0.015, 0.112), (0.028, 0.018, 0.01), segs=8, rings=5)
        create_mesh_obj("Head_Sclera", head, bm_whites, sclera_mat, subsurf=0)

        # Hair Style Sculpt
        bm_hair = bmesh.new()
        hstyle = p.get("hairStyle", "spiky")
        bm_add_ellipsoid(bm_hair, (0.0, 0.055, -0.02), (0.132, 0.105, 0.135), segs=12, rings=6)
        if hstyle in ("spiky", "mohawk", "wild", "tufts"):
            count = 7 if hstyle != "mohawk" else 5
            for i in range(count):
                ang = (i - (count - 1) / 2.0) * 0.38
                sx = math.sin(ang) * (0.03 if hstyle == "mohawk" else 0.11)
                sy = 0.09 + math.cos(ang) * 0.05
                sz = -0.04 + (i % 2) * 0.05
                bm_add_cone_between(bm_hair, (sx * 0.4, 0.08, sz), (sx, sy + 0.11, sz - 0.03), 0.038, 0.004, segs=6)
        elif hstyle in ("ponytails", "bob", "long", "braid", "wavy"):
            if hstyle == "ponytails":
                for s in (-1.0, 1.0):
                    bm_add_cone_between(bm_hair, (s * 0.11, 0.08, -0.05), (s * 0.24, -0.04, -0.14), 0.048, 0.016, segs=7)
            elif hstyle == "braid":
                for seg_i in range(4):
                    bm_add_ellipsoid(bm_hair, (0.0, 0.02 - seg_i * 0.08, -0.13 - seg_i * 0.02), (0.035, 0.05, 0.035), segs=8, rings=5)
            else:
                bm_add_cone_between(bm_hair, (0.0, 0.05, -0.09), (0.0, -0.22, -0.14), 0.135, 0.09, segs=10)
        create_mesh_obj("Head_Hair", head, bm_hair, hair_mat, subsurf=1)

        # Face accessories (X-scar, eyepatch, headband, mask, glasses)
        fd = p.get("faceDetail", "none")
        if fd != "none":
            bm_fd = bmesh.new()
            if fd == "xScar":
                bm_add_box(bm_fd, (0.06, -0.015, 0.118), (0.045, 0.01, 0.01), rot_three=(0.0, 0.0, 0.7))
                bm_add_box(bm_fd, (0.06, -0.015, 0.118), (0.045, 0.01, 0.01), rot_three=(0.0, 0.0, -0.7))
            elif fd == "eyepatch":
                bm_add_ellipsoid(bm_fd, (-0.045, 0.016, 0.125), (0.032, 0.026, 0.014), segs=8, rings=5)
            elif fd == "glasses":
                bm_add_box(bm_fd, (0.0, 0.016, 0.128), (0.14, 0.032, 0.018))
            elif fd == "headband":
                bm_add_lathe(bm_fd, [(0.138, 0.048), (0.138, 0.088)], segs=14, cap=False)
                bm_add_cone_between(bm_fd, (0.0, 0.065, -0.13), (-0.09, -0.04, -0.26), 0.024, 0.008, segs=5)
            elif fd == "mask":
                bm_add_ellipsoid(bm_fd, (0.0, -0.052, 0.06), (0.092, 0.055, 0.086), segs=10, rings=5)
            if len(bm_fd.verts) > 0:
                create_mesh_obj("Head_Detail", head, bm_fd, accent_mat if fd in ("xScar", "headband") else dark_mat, subsurf=0)
            else:
                bm_fd.free()
    else:
        # Beast Muzzle, Ears, Horns, Snouts, Tusks
        bm_bhead = bmesh.new()
        bm_bextra = bmesh.new()
        if archetype in ("lupine", "feline", "boar", "reptile", "chimera", "dragon", "unborn"):
            # Forward beast snout/muzzle + lower jaw + twin ears
            muzzle_len = 0.22 if archetype in ("lupine", "reptile", "dragon") else 0.17
            bm_add_cone_between(bm_bhead, (0.0, -0.02, 0.06), (0.0, -0.035, muzzle_len), 0.078, 0.036, segs=8)
            bm_add_cone_between(bm_bhead, (0.0, -0.065, 0.05), (0.0, -0.078, muzzle_len * 0.9), 0.058, 0.024, segs=8)
            for s in (-1.0, 1.0):
                ear_tip_y = 0.24 if archetype in ("lupine", "chimera") else 0.19
                bm_add_cone_between(bm_bhead, (s * 0.08, 0.09, -0.02), (s * 0.135, ear_tip_y, -0.04), 0.044, 0.008, segs=6)
            bm_add_ellipsoid(bm_bextra, (0.0, -0.015, muzzle_len + 0.005), (0.022, 0.016, 0.018), segs=6, rings=4)
            # Fangs / Tusks / Horns
            if archetype in ("boar", "dragon", "chimera"):
                for s in (-1.0, 1.0):
                    bm_add_cone_between(bm_bextra, (s * 0.045, -0.055, 0.13), (s * 0.085, 0.04, 0.20), 0.018, 0.003, segs=6)
            if archetype in ("dragon", "chimera", "unborn"):
                for s in (-1.0, 1.0):
                    bm_add_cone_between(bm_bextra, (s * 0.06, 0.11, -0.02), (s * 0.16, 0.28, -0.14), 0.032, 0.004, segs=6)
        elif archetype == "lagomorph":
            bm_add_ellipsoid(bm_bhead, (0.0, -0.035, 0.12), (0.052, 0.04, 0.05), segs=8, rings=5)
            for s in (-1.0, 1.0):
                bm_add_cone_between(bm_bhead, (s * 0.06, 0.10, -0.02), (s * 0.095, 0.40, -0.06), 0.042, 0.022, segs=7)
                bm_add_cone_between(bm_bextra, (s * 0.06, 0.11, 0.0), (s * 0.09, 0.36, -0.03), 0.022, 0.01, segs=6)
        elif archetype == "talpid":
            bm_add_cone_between(bm_bhead, (0.0, -0.03, 0.08), (0.0, -0.04, 0.22), 0.065, 0.018, segs=8)
            bm_add_ellipsoid(bm_bextra, (0.0, 0.02, 0.12), (0.095, 0.03, 0.035), segs=8, rings=4)
        elif archetype == "pachyderm":
            # Trunk & Tusks
            for idx in range(5):
                t0 = idx * 0.05
                bm_add_cone_between(bm_bhead, (0.0, -0.02 - t0, 0.12 + idx * 0.03), (0.0, -0.07 - t0, 0.15 + idx * 0.03), 0.05 - idx * 0.005, 0.044 - idx * 0.005, segs=7)
            for s in (-1.0, 1.0):
                bm_add_cone_between(bm_bhead, (s * 0.12, 0.04, -0.02), (s * 0.26, 0.06, -0.06), 0.08, 0.06, segs=6)
                bm_add_cone_between(bm_bextra, (s * 0.06, -0.06, 0.11), (s * 0.10, -0.01, 0.27), 0.025, 0.004, segs=6)
        elif archetype in ("beetle", "mantis"):
            bm_add_cone_between(bm_bextra, (0.0, 0.02, 0.10), (0.0, 0.24, 0.24), 0.036, 0.006, segs=7)
        elif archetype in ("avian", "chiroptera"):
            bm_add_cone_between(bm_bextra, (0.0, -0.02, 0.10), (0.0, -0.05, 0.24), 0.048, 0.006, segs=6)
            for s in (-1.0, 1.0):
                bm_add_cone_between(bm_bhead, (s * 0.07, 0.10, 0.0), (s * 0.14, 0.26, -0.03), 0.04, 0.006, segs=6)
        elif archetype == "simian":
            bm_add_ellipsoid(bm_bhead, (0.0, -0.05, 0.08), (0.095, 0.075, 0.08), segs=10, rings=5)
            bm_add_box(bm_bhead, (0.0, 0.048, 0.115), (0.14, 0.032, 0.042))
        else:
            bm_add_cone_between(bm_bhead, (0.0, -0.03, 0.08), (0.0, -0.04, 0.18), 0.065, 0.032, segs=8)

        if len(bm_bhead.verts) > 0:
            create_mesh_obj("Beast_Head_Sculpt", head, bm_bhead, skin_mat, subsurf=1)
        else:
            bm_bhead.free()
        if len(bm_bextra.verts) > 0:
            create_mesh_obj("Beast_Head_Detail", head, bm_bextra, metal_mat if archetype == "talpid" else sec_mat, subsurf=0)
        else:
            bm_bextra.free()

    # 4. Articulated Muscular Arms + Forearms + Gauntlets / Claws / Mole Blades
    for side_sign, sh, el, suffix in ((1.0, shoulder_l, elbow_l, "L"), (-1.0, shoulder_r, elbow_r, "R")):
        bm_up = bmesh.new()
        bm_add_ellipsoid(bm_up, (0.0, 0.0, 0.0), (0.082 * m_scale, 0.088 * m_scale, 0.078 * m_scale), segs=10, rings=6)
        bm_add_lathe(bm_up, [(0.066 * m_scale, 0.0), (0.072 * m_scale, -0.09), (0.068 * m_scale, -0.17), (0.048 * m_scale, -0.27)], segs=10)
        create_mesh_obj(f"UpperArm_{suffix}", sh, bm_up, torso_mat, subsurf=1)

        bm_fa = bmesh.new()
        bm_add_lathe(bm_fa, [(0.049 * m_scale, 0.0), (0.057 * m_scale, -0.08), (0.048 * m_scale, -0.17), (0.036 * m_scale, -0.24)], segs=10)
        create_mesh_obj(f"Forearm_{suffix}", el, bm_fa, skin_mat, subsurf=1)

        bm_hand = bmesh.new()
        bm_add_box(bm_hand, (0.0, -0.265, 0.0), (0.08, 0.08, 0.084))
        bm_add_lathe(bm_hand, [(0.046 * m_scale, -0.23), (0.044 * m_scale, -0.17)], segs=8)
        create_mesh_obj(f"Gauntlet_{suffix}", el, bm_hand, glove_mat, subsurf=0)

        if is_beast:
            bm_claw = bmesh.new()
            blade_len = 0.24 if p.get("clawStyle") == "moleBlades" else 0.11
            for ci in (-0.025, 0.0, 0.025):
                bm_add_cone_between(bm_claw, (ci, -0.29, 0.02), (ci, -0.29 - blade_len, 0.06), 0.013, 0.002, segs=5)
            create_mesh_obj(f"Claws_{suffix}", el, bm_claw, metal_mat, subsurf=0)

    # 5. Articulated Legs + Boots / Claws
    for side_sign, hp, kn, suffix in ((1.0, hip_l, knee_l, "L"), (-1.0, hip_r, knee_r, "R")):
        bm_th = bmesh.new()
        bm_add_lathe(bm_th, [(0.092 * m_scale, 0.0), (0.104 * m_scale, -0.14), (0.088 * m_scale, -0.28), (0.062 * m_scale, -0.42)], segs=10)
        create_mesh_obj(f"Thigh_{suffix}", hp, bm_th, pants_mat, subsurf=1)

        bm_sh = bmesh.new()
        bm_add_lathe(bm_sh, [(0.062 * m_scale, 0.0), (0.072 * m_scale, -0.13), (0.056 * m_scale, -0.27), (0.044 * m_scale, -0.39)], segs=10)
        bm_add_box(bm_sh, (0.0, -0.40, 0.045), (0.096, 0.076, 0.19))
        create_mesh_obj(f"Shin_Boot_{suffix}", kn, bm_sh, boot_mat, subsurf=1)

    # 6. Optional Articulated Tail & Wings for Beast Forms
    tail_count = p.get("tailCount", 0)
    if is_beast and tail_count > 0:
        tail_root = create_joint("BR_TailRoot", hips, (0.0, 0.02, -0.14))
        bm_tail = bmesh.new()
        for ti in range(tail_count):
            ang = (ti - (tail_count - 1) / 2.0) * 0.42
            tx_tip = math.sin(ang) * 0.25
            bm_add_cone_between(bm_tail, (0.0, 0.0, 0.0), (tx_tip * 0.5, 0.04, -0.24), 0.044, 0.028, segs=7)
            bm_add_cone_between(bm_tail, (tx_tip * 0.5, 0.04, -0.24), (tx_tip, 0.18, -0.48), 0.028, 0.008, segs=7)
        create_mesh_obj("Beast_Tail", tail_root, bm_tail, skin_mat, subsurf=1)

    if is_beast and p.get("hasWings"):
        for side_sign, wname in ((1.0, "BR_WingL"), (-1.0, "BR_WingR")):
            wing_joint = create_joint(wname, torso, (side_sign * 0.14, 0.36, -0.12))
            bm_wing = bmesh.new()
            bm_add_cone_between(bm_wing, (0.0, 0.0, 0.0), (side_sign * 0.46, 0.22, -0.16), 0.03, 0.015, segs=6)
            bm_add_cone_between(bm_wing, (side_sign * 0.46, 0.22, -0.16), (side_sign * 0.72, -0.14, -0.22), 0.02, 0.006, segs=5)
            bm_add_box(bm_wing, (side_sign * 0.36, 0.02, -0.14), (0.58, 0.38, 0.016), rot_three=(0.0, -side_sign * 0.25, -side_sign * 0.18))
            create_mesh_obj(f"WingMesh_{wname[-1]}", wing_joint, bm_wing, sec_mat, subsurf=0)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        use_selection=False,
    )


def main():
    args = argv_after_double_dash()
    if len(args) < 2:
        raise RuntimeError("Usage: blender --background --python blender_generate_characters.py -- <profiles.json> <out_dir>")

    profiles_path = args[0]
    out_dir = args[1]
    os.makedirs(out_dir, exist_ok=True)

    with open(profiles_path, "r", encoding="utf-8") as fh:
        fighters = json.load(fh)

    manifest = []
    for entry in fighters:
        fid = entry["id"]
        for is_beast, form in ((False, "human"), (True, "beast")):
            out_file = f"{fid}_{form}.glb"
            out_path = os.path.join(out_dir, out_file)
            build_character_glb(entry, is_beast, out_path)
            size_bytes = os.path.getsize(out_path)
            manifest.append({
                "fighterId": fid,
                "name": entry["name"],
                "beast": entry["beast"],
                "form": form,
                "file": out_file,
                "sizeBytes": size_bytes,
            })
            print(f"Exported {out_file} ({size_bytes} bytes)")

    manifest_path = os.path.join(out_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as mf:
        json.dump({"count": len(manifest), "generator": "Blender", "assets": manifest}, mf, indent=2)
    print(f"Completed {len(manifest)} Blender character GLB exports in {out_dir}")


if __name__ == "__main__":
    main()
