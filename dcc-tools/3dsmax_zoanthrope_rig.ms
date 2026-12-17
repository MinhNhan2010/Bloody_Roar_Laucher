/*
 * Autodesk 3ds Max MAXScript Starter for Bloody Roar 5-in-1 Launcher.
 * Creates the exact 15-node BR_* hierarchy aligned for Y-Up FBX Export -> models/.
 * Note: In 3ds Max Z-Up, (+X left, -Y forward, +Z up) converts cleanly to Three.js Y-Up
 * when FBX Export -> Axis Conversion is set to "Y-up".
 *
 * Usage: Scripting -> Run Script -> 3dsmax_zoanthrope_rig.ms
 */
units.SystemType = #Meters

fn makeBrJoint jName jParent localPos = (
    local d = Dummy name:jName boxsize:[0.08, 0.08, 0.08]
    if jParent != undefined do d.parent = jParent
    in coordsys parent d.pos = localPos
    return d
)

clearSelection()
for n in #("BR_Hips","BR_Torso","BR_Neck","BR_Head","BR_ShoulderL","BR_ElbowL","BR_ShoulderR","BR_ElbowR","BR_HipL","BR_KneeL","BR_HipR","BR_KneeR","BR_TailRoot","BR_WingL","BR_WingR","Sculpt_Torso","Sculpt_Head") do (
    local obj = getNodeByName n
    if obj != undefined do delete obj
)

brHips      = makeBrJoint "BR_Hips" undefined [0, 0, 0.88]
brTorso     = makeBrJoint "BR_Torso" brHips [0, 0, 0.08]
brNeck      = makeBrJoint "BR_Neck" brTorso [0, 0, 0.49]
brHead      = makeBrJoint "BR_Head" brNeck [0, -0.01, 0.175]

brShoulderL = makeBrJoint "BR_ShoulderL" brTorso [0.28, 0, 0.39]
brElbowL    = makeBrJoint "BR_ElbowL" brShoulderL [0, 0, -0.27]
brShoulderR = makeBrJoint "BR_ShoulderR" brTorso [-0.28, 0, 0.39]
brElbowR    = makeBrJoint "BR_ElbowR" brShoulderR [0, 0, -0.27]

brHipL      = makeBrJoint "BR_HipL" brHips [0.11, 0, -0.05]
brKneeL     = makeBrJoint "BR_KneeL" brHipL [0, 0, -0.42]
brHipR      = makeBrJoint "BR_HipR" brHips [-0.11, 0, -0.05]
brKneeR     = makeBrJoint "BR_KneeR" brHipR [0, 0, -0.42]

-- Optional Beast Form joints
brTailRoot  = makeBrJoint "BR_TailRoot" brHips [0, 0.14, 0.02]
brWingL     = makeBrJoint "BR_WingL" brTorso [0.14, 0.12, 0.36]
brWingR     = makeBrJoint "BR_WingR" brTorso [-0.14, 0.12, 0.36]

torsoMesh = Cylinder name:"Sculpt_Torso" radius:0.18 height:0.46 sides:16
torsoMesh.parent = brTorso
in coordsys parent torsoMesh.pos = [0, 0, 0.25]

headMesh = Sphere name:"Sculpt_Head" radius:0.13 segs:16
headMesh.parent = brHead
in coordsys parent headMesh.pos = [0, 0, 0]

if (FBXExporterSetParam != undefined) do (
    try (
        FBXExporterSetParam "UpAxis" "Y"
        FBXExporterSetParam "EmbedTextures" true
    ) catch ()
)

messageBox "Bloody Roar 15-node BR_* Rig ready! Export as Yugo_Human.fbx or Yugo_Beast.fbx (UpAxis=Y, Embed Media) and drop into models/."
