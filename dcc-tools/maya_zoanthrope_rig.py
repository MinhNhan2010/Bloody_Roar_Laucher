"""
Autodesk Maya Python Starter Script for Bloody Roar 5-in-1 Launcher.
Creates the 15-joint BR_* Zoanthrope rig in Maya metric Y-Up space (+X left, +Y up, +Z forward)
compatible with FBX export -> models/ in Bloody Roar Launcher.

Usage (inside Maya Script Editor -> Python tab):
  exec(open(r"C:\path\to\maya_zoanthrope_rig.py").read())
"""
import maya.cmds as cmds


def create_joint_group(name, parent, pos_xyz):
    if cmds.objExists(name):
        cmds.delete(name)
    node = cmds.group(empty=True, name=name)
    if parent:
        cmds.parent(node, parent)
    cmds.xform(node, translation=pos_xyz, objectSpace=True)
    return node


def build_zoanthrope_rig():
    # Ensure Maya is set to meters & Y-Up to match Three.js / glTF arena scale (~1.72m)
    cmds.currentUnit(linear="meter")
    cmds.upAxis(axis="y", rotateView=True)

    hips = create_joint_group("BR_Hips", None, (0.0, 0.88, 0.0))
    torso = create_joint_group("BR_Torso", hips, (0.0, 0.08, 0.0))
    neck = create_joint_group("BR_Neck", torso, (0.0, 0.49, 0.0))
    head = create_joint_group("BR_Head", neck, (0.0, 0.175, 0.01))

    shoulder_l = create_joint_group("BR_ShoulderL", torso, (0.28, 0.39, 0.0))
    elbow_l = create_joint_group("BR_ElbowL", shoulder_l, (0.0, -0.27, 0.0))
    shoulder_r = create_joint_group("BR_ShoulderR", torso, (-0.28, 0.39, 0.0))
    elbow_r = create_joint_group("BR_ElbowR", shoulder_r, (0.0, -0.27, 0.0))

    hip_l = create_joint_group("BR_HipL", hips, (0.11, -0.05, 0.0))
    knee_l = create_joint_group("BR_KneeL", hip_l, (0.0, -0.42, 0.0))
    hip_r = create_joint_group("BR_HipR", hips, (-0.11, -0.05, 0.0))
    knee_r = create_joint_group("BR_KneeR", hip_r, (0.0, -0.42, 0.0))

    # Optional Beast Form attachments
    create_joint_group("BR_TailRoot", hips, (0.0, 0.02, -0.14))
    create_joint_group("BR_WingL", torso, (0.14, 0.36, -0.12))
    create_joint_group("BR_WingR", torso, (-0.14, 0.36, -0.12))

    # Starter sculpted torso + head placeholders
    torso_poly = cmds.polyCylinder(name="Sculpt_Torso", radius=0.18, height=0.46, subdivisionsAxis=16)[0]
    cmds.parent(torso_poly, torso)
    cmds.xform(torso_poly, translation=(0.0, 0.25, 0.0), objectSpace=True)

    head_poly = cmds.polySphere(name="Sculpt_Head", radius=0.13, subdivisionsAxis=16, subdivisionsHeight=12)[0]
    cmds.parent(head_poly, head)
    cmds.xform(head_poly, translation=(0.0, 0.0, 0.0), objectSpace=True)

    print("Bloody Roar Zoanthrope 15-node BR_* Rig ready! Export FBX (Y-Up, Embed Media) as e.g. Yugo_Human.fbx or Yugo_Beast.fbx.")


if __name__ == "__main__":
    build_zoanthrope_rig()
