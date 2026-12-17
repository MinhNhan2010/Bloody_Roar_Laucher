"""
Standalone Blender 3.6 / 4.x Starter Script for Bloody Roar 5-in-1 Launcher.
Creates the exact 15-joint BR_* Zoanthrope rig + starter mesh and exports to .GLB.

Usage (inside Blender Scripting tab -> Run Script, or headless CLI):
  blender --background --python blender_zoanthrope_rig.py -- yugo human Yugo_Human_Custom.glb
"""
import os
import sys
import bpy


def create_joint(name, parent, location_xyz):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.08
    bpy.context.scene.collection.objects.link(empty)
    if parent:
        empty.parent = parent
    empty.location = location_xyz
    return empty


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Blender coordinates (+X left, -Y forward, +Z up) align with glTF export_yup=True
    hips = create_joint("BR_Hips", None, (0.0, 0.0, 0.88))
    torso = create_joint("BR_Torso", hips, (0.0, 0.0, 0.08))
    neck = create_joint("BR_Neck", torso, (0.0, 0.0, 0.49))
    head = create_joint("BR_Head", neck, (0.0, -0.01, 0.175))

    shoulder_l = create_joint("BR_ShoulderL", torso, (0.28, 0.0, 0.39))
    elbow_l = create_joint("BR_ElbowL", shoulder_l, (0.0, 0.0, -0.27))
    shoulder_r = create_joint("BR_ShoulderR", torso, (-0.28, 0.0, 0.39))
    elbow_r = create_joint("BR_ElbowR", shoulder_r, (0.0, 0.0, -0.27))

    hip_l = create_joint("BR_HipL", hips, (0.11, 0.0, -0.05))
    knee_l = create_joint("BR_KneeL", hip_l, (0.0, 0.0, -0.42))
    hip_r = create_joint("BR_HipR", hips, (-0.11, 0.0, -0.05))
    knee_r = create_joint("BR_KneeR", hip_r, (0.0, 0.0, -0.42))

    # Optional Beast Form attachments
    create_joint("BR_TailRoot", hips, (0.0, 0.14, 0.02))
    create_joint("BR_WingL", torso, (0.14, 0.12, 0.36))
    create_joint("BR_WingR", torso, (-0.14, 0.12, 0.36))

    # Starter sculpt proxy torso & head parented cleanly
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.13, location=(0.0, 0.0, 0.0))
    head_mesh = bpy.context.active_object
    head_mesh.name = "Sculpt_Head"
    head_mesh.parent = head

    bpy.ops.mesh.primitive_cylinder_add(radius=0.18, depth=0.46, location=(0.0, 0.0, 0.25))
    torso_mesh = bpy.context.active_object
    torso_mesh.name = "Sculpt_Torso"
    torso_mesh.parent = torso

    # Keep knee_l/knee_r/elbow_l/elbow_r ready for sculpted limb meshes
    _ = (elbow_l, elbow_r, knee_l, knee_r)

    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if args:
            out_path = os.path.abspath(args[-1])
            bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True)
            print(f"Exported starter rig GLB to {out_path}")


if __name__ == "__main__":
    main()
