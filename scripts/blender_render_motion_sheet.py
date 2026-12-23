"""Render a motion review sheet (bx_review-style stills) from an animated preview GLB.

Usage:
  blender -b --python scripts/blender_render_motion_sheet.py -- <preview.glb> <out_dir>

The preview GLB is written by `node scripts/build-motion-library.mjs --preview <glb>`;
it holds one glTF animation per clip. Each clip is bound explicitly before rendering
(mixamo-llm-mocap PITFALLS #16: the live scene holds one action) and every still is
re-rendered from a temporary camera (PITFALLS #12/#15) - never judged from stale PNGs.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = argv[0], argv[1]
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.endswith(".png"):
        os.remove(os.path.join(OUT, f))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 60
bpy.ops.import_scene.gltf(filepath=GLB)

# remove importer bone-shape helpers
for ob in list(bpy.data.objects):
    if ob.type == "MESH" and ob.name.lower().startswith("icosphere"):
        bpy.data.objects.remove(ob, do_unlink=True)

arm = next(o for o in scene.objects if o.type == "ARMATURE")
if arm.animation_data is None:
    arm.animation_data_create()
for tr in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(tr)

engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
try:
    scene.eevee.taa_render_samples = 16
except Exception:
    pass
scene.render.resolution_x = 300
scene.render.resolution_y = 360
scene.render.film_transparent = False
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.05, 0.06, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
scene.world = world

floor_mesh = bpy.data.meshes.new("floor")
floor_mesh.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
floor = bpy.data.objects.new("floor", floor_mesh)
fm = bpy.data.materials.new("floor")
fm.use_nodes = True
fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.18, 0.17, 0.18, 1)
floor.data.materials.append(fm)
scene.collection.objects.link(floor)

for name, energy, loc in (("key", 900, (3, -2, 4)), ("fill", 250, (-3, -3, 2.5)), ("rim", 700, (0, 4, 3))):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.size = 3
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    lo.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lo)

cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 58
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
# glTF +Z (character forward) = Blender -Y; profile camera on the character's left (+X), 3/4 front
target = Vector((0, -0.25, 0.95))
cam.location = Vector((4.3, -2.6, 1.35))
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

lib = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "models", "motion", "br_motion_library.json")))
actions = {a.name: a for a in bpy.data.actions}
rendered = []
for clip, data in lib["clips"].items():
    act = actions.get(clip) or next((a for n, a in actions.items() if n.startswith(clip + "_") or n.startswith(clip + ".")), None)
    if act is None:
        print("missing action", clip)
        continue
    arm.animation_data.action = act
    start = int(round(act.frame_range[0]))
    n = data["length"]
    c = data["contact"]
    picks = [max(0, c - 2), c, min(n, c + 5)] if c is not None else [n // 3, (2 * n) // 3, n]
    for k, fr in enumerate(picks):
        scene.frame_set(start + fr)
        scene.render.filepath = os.path.join(OUT, f"{clip}__{k}_{fr:02d}.png")
        bpy.ops.render.render(write_still=True)
        rendered.append(scene.render.filepath)
        print("rendered", scene.render.filepath, flush=True)
print("done", len(rendered))
