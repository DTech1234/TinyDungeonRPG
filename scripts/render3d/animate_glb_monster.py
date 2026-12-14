"""
RTX 4090 Blender 5.3.1 Pipeline: Auto-Rig & Render Image-to-3D (.glb) Monsters into
8-Direction Vibrant 16-bit Cel-Shaded Isometric Sprite Strips.

Preserves 100% of the original Nano Banana painted face, colors, and silhouette from
TripoSR vertex colors, multiplies by crisp 3-band 16-bit cel lighting, adds a razor-crisp
dark ink outline, and animates smoothly using deterministic anatomical bone weighting.

Usage:
  blender --background --python scripts/render3d/animate_glb_monster.py -- slime goblin
"""

import math
import os
import sys
import time
import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import iso_studio as studio

# Per-monster profile: (loco_mode, yaw_fix_deg, ortho_scale, focus_z, cell_size, y_inflate, min_depth)
MONSTER_SPECS = {
    # Act 1
    "slime":         ("hop",     0.0,   2.15, 0.56, 128, 1.0,  0.0),
    "goblin":        ("biped",   -16.0, 2.20, 0.78, 128, 1.15, 0.0),
    "goblin_archer": ("biped",   -68.0, 2.25, 0.78, 128, 1.18, 0.0),
    "bat":           ("fly",     -12.0, 2.55, 0.84, 128, 1.15, 0.0),
    "demon":         ("biped",   -14.0, 2.25, 0.80, 128, 1.18, 0.0),
    "spider":        ("scuttle", -18.0, 2.72, 0.65, 128, 1.05, 0.0),
    "boss_demon":    ("heavy",   -10.0, 2.10, 0.82, 192, 1.55, 0.0),
    # Act 2 (Batch 2!)
    "bone_archer":   ("biped",   -56.0, 2.25, 0.78, 128, 1.25, 0.66),
    "ghost":         ("hover",   -10.0, 2.25, 0.82, 128, 1.35, 0.74),
    "wizard":        ("biped",   -14.0, 2.20, 0.78, 128, 1.25, 0.0),
    "knight":        ("heavy",   -16.0, 2.28, 0.80, 128, 1.32, 0.0),
    "boss_zombie":   ("heavy",   -10.0, 2.10, 0.82, 192, 1.50, 0.0),
}


def build_painted_slime_dome(src_png: str):
    """
    Builds a plump, organically rounded 3D jelly dome and projects our exact original
    azure-blue Nano Banana Slime sprite (eyes, rosy cheeks, glossy white bubbles) onto
    the front with smooth glossy blue jelly on the back — pure numpy + bpy!
    """
    import bmesh

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=44, v_segments=30, radius=1.0)
    for v in bm.verts:
        z = v.co.z
        if z < -0.15:
            v.co.z = -0.15 + (z + 0.15) * 0.18
            v.co.x *= 1.08
            v.co.y *= 1.08
        taper = 1.0 - max(0.0, z) * 0.16
        v.co.x *= 0.68 * taper
        v.co.y *= 0.66 * taper
        v.co.z = (v.co.z + 0.30) * 0.86
    mesh = bpy.data.meshes.new("MonsterMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("MonsterMesh", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for p in mesh.polygons:
        p.use_smooth = True

    # Load original Slime PNG via studio's pure-bpy loader
    arr = studio.load_rgba_uint8(src_png)
    ys, xs = np.where(arr[:, :, 3] > 40)
    crop = arr[int(ys.min()) : int(ys.max()) + 1, int(xs.min()) : int(xs.max()) + 1]
    ch, cw, _ = crop.shape

    # Compute pure azure-blue median body color for clean rim/back fallback
    r, g, b, a = crop[:, :, 0], crop[:, :, 1], crop[:, :, 2], crop[:, :, 3]
    blue_mask = (a > 200) & (b.astype(int) > r.astype(int) + 30) & (b > 140)
    body_blue = np.median(crop[blue_mask, :3], axis=0).astype(np.float32) if np.any(blue_mask) else np.array([62.0, 158.0, 232.0])
    # Slightly darker bottom ocean-blue gradient for jelly depth on the back
    deep_blue = body_blue * np.array([0.55, 0.65, 0.90], dtype=np.float32)

    verts = np.array([v.co[:] for v in mesh.vertices], dtype=np.float32)
    norms = np.array([v.normal[:] for v in mesh.vertices], dtype=np.float32)
    mins, maxs = verts.min(axis=0), verts.max(axis=0)
    u = np.clip((verts[:, 0] - mins[0]) / max(1e-4, float(maxs[0] - mins[0])), 0.0, 1.0)
    vv = np.clip(1.0 - (verts[:, 2] - mins[2]) / max(1e-4, float(maxs[2] - mins[2])), 0.0, 1.0)
    # Inset UV slightly (0.08..0.92) so we never sample outer dark pixel border!
    px = np.clip(np.round((0.08 + u * 0.84) * (cw - 1)).astype(int), 0, cw - 1)
    py = np.clip(np.round((0.08 + vv * 0.84) * (ch - 1)).astype(int), 0, ch - 1)

    sampled = crop[py, px]
    samp_rgb = sampled[:, :3].astype(np.float32)
    samp_valid = (sampled[:, 3] > 200) & (sampled[:, :3].max(axis=1) > 70)
    # Smooth gradient back color (bright aqua top -> deep royal blue base)
    back_col = body_blue[None, :] * (1.0 - vv[:, None] * 0.55) + deep_blue[None, :] * (vv[:, None] * 0.55)
    front_col = np.where(samp_valid[:, None], samp_rgb, back_col)

    fw = np.clip((-norms[:, 1] - 0.15) / 0.35, 0.0, 1.0)[:, None]
    col_srgb = np.clip((front_col * fw + back_col * (1.0 - fw)) / 255.0, 0.0, 1.0)
    col_lin = np.power(col_srgb, 2.2)

    attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    rgba = np.ones((len(verts), 4), dtype=np.float32)
    rgba[:, :3] = col_lin
    attr.data.foreach_set("color", rgba.ravel())

    mesh.materials.clear()
    mesh.materials.append(make_vcol_cel_material(obj))
    return obj


def paint_spider_3d(obj):
    """
    Re-paints the sculpted Hunyuan3D Forest Spider mesh cleanly in 3D anatomical space
    using the exact palette of our original Nano Banana spider_idle_f0.png:
    - Deep forest-emerald carapace & 8 jointed legs (#245a3a / #183e28 / #3f7f52)
    - Crisp symmetric golden-amber dorsal chevron stripes on the abdomen (#da8934)
    - Subtle warm-amber knee accents on the spider's leg joints
    - Glossy ruby-crimson eyes (#ee241c) clustered on the front cephalothorax
    Eliminates 100% of 2D purple outline projection bleed and washed-out top-down smears!
    """
    mesh = obj.data
    verts = np.array([v.co[:] for v in mesh.vertices], dtype=np.float32)
    norms = np.array([v.normal[:] for v in mesh.vertices], dtype=np.float32)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    span = np.maximum(maxs - mins, 1e-4)

    # Normalized local coords after yaw alignment:
    # nx in [-1, 1] (left/right), ny in [0, 1] (0 = front mandibles/head, 1 = rear abdomen), nz in [0, 1]
    nx = (verts[:, 0] - 0.5 * (mins[0] + maxs[0])) / (0.5 * span[0])
    ny = (verts[:, 1] - mins[1]) / span[1]
    nz = (verts[:, 2] - mins[2]) / span[2]
    ax = np.abs(nx)

    # Exact sRGB palette sampled from spider_idle_f0.png (lifted slightly so legs stay crisp on dark Forest/Cave floors)
    c_emerald_dark = np.array([0.16, 0.36, 0.24], dtype=np.float32)
    c_emerald_mid  = np.array([0.25, 0.54, 0.36], dtype=np.float32)
    c_emerald_hi   = np.array([0.38, 0.70, 0.46], dtype=np.float32)
    c_amber        = np.array([0.86, 0.54, 0.21], dtype=np.float32)
    c_amber_hi     = np.array([0.96, 0.70, 0.32], dtype=np.float32)
    c_ruby         = np.array([0.96, 0.16, 0.13], dtype=np.float32)
    c_claw         = np.array([0.13, 0.29, 0.20], dtype=np.float32)

    # Organic base forest-emerald shading: darker underneath & on low feet, richer emerald on dorsal shell
    dorsal = np.clip(norms[:, 2] * 0.5 + 0.5, 0.0, 1.0)
    mottle = 0.5 + 0.5 * np.sin(nx * 19.0 + ny * 23.0) * np.cos(ny * 17.0 - nz * 15.0)
    col = (
        c_emerald_dark[None, :] * (1.0 - dorsal[:, None])
        + c_emerald_mid[None, :] * (dorsal[:, None] * 0.72)
        + c_emerald_hi[None, :] * (dorsal[:, None] * (0.28 * mottle[:, None]))
    )

    # Darken very bottom claw tips cleanly (deep pine, never purple!)
    claw_w = np.clip((0.16 - nz) / 0.14, 0.0, 1.0)[:, None]
    col = col * (1.0 - claw_w) + c_claw[None, :] * claw_w

    # Warm amber knee joint rings on the 8 outer legs (|nx| > 0.28, upper-knee arch)
    is_leg = (ax > 0.27) | (ny < 0.24)
    knee_ring = np.exp(-((nz - 0.50) / 0.055) ** 2) * (ax > 0.30) * (nz > 0.36) * (norms[:, 2] > 0.05)
    knee_w = np.clip(knee_ring * 0.85, 0.0, 0.85)[:, None]
    col = col * (1.0 - knee_w) + c_amber[None, :] * knee_w

    # Crisp symmetric golden-amber chevron stripes across dorsal abdomen (rear bulk: ny > 0.44, |nx| < 0.36)
    abdomen = (ny > 0.42) & (ny < 0.93) & (ax < 0.38) & (nz > 0.34) & (norms[:, 2] > -0.10)
    # 3 bold V-shaped chevron tiger stripes curving outward along the abdomen flanks
    chev_phase = (ny - 0.46) - 0.48 * ax
    stripe_mask = np.zeros(len(verts), dtype=np.float32)
    for center in (0.04, 0.18, 0.32):
        band = np.exp(-((chev_phase - center) / 0.032) ** 2)
        stripe_mask = np.maximum(stripe_mask, band)
    # Taper stripes softly near the central spine so they form classic twin forest-spider markings
    spine_gap = np.clip((ax - 0.04) / 0.06, 0.25, 1.0)
    stripe_w = np.where(abdomen, np.clip(stripe_mask * spine_gap * 1.15, 0.0, 1.0), 0.0)[:, None]
    stripe_col = c_amber[None, :] * 0.65 + c_amber_hi[None, :] * 0.35
    col = col * (1.0 - stripe_w) + stripe_col * stripe_w

    # Warm bronze collar accent between cephalothorax and abdomen
    collar = (np.abs(ny - 0.41) < 0.03) & (ax < 0.24) & (nz > 0.30) & (norms[:, 2] > 0.1)
    col[collar] = col[collar] * 0.45 + c_amber * 0.55

    # Glossy ruby-crimson spider eye cluster on the front face (2 main eyes + 2 outer eyes)
    front_head = (ny < 0.34) & (ax < 0.24) & (norms[:, 1] < -0.30) & (nz > 0.28) & (nz < 0.66)
    # Main inner pair at |nx| ~ 0.055, nz ~ 0.44; outer pair at |nx| ~ 0.135, nz ~ 0.49
    d_eye1 = np.sqrt(((ax - 0.055) / 0.036) ** 2 + ((nz - 0.44) / 0.052) ** 2)
    d_eye2 = np.sqrt(((ax - 0.130) / 0.028) ** 2 + ((nz - 0.49) / 0.040) ** 2)
    d_eye = np.minimum(d_eye1, d_eye2)
    # Dark socket ring right around each ruby eye for 16-bit readability
    socket = front_head & (d_eye < 1.35) & (d_eye >= 0.88)
    col[socket] = c_claw
    eye_hit = front_head & (d_eye < 0.88)
    col[eye_hit] = c_ruby

    col_lin = np.power(np.clip(col, 0.0, 1.0), 2.2)
    if mesh.color_attributes and len(mesh.color_attributes) > 0:
        attr = mesh.color_attributes[0]
        if attr.domain != "POINT":
            mesh.color_attributes.remove(attr)
            attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    else:
        attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    rgba = np.ones((len(verts), 4), dtype=np.float32)
    rgba[:, :3] = col_lin
    attr.data.foreach_set("color", rgba.ravel())


def make_vcol_cel_material(mesh_obj, name: str = "PaintedCel", sat: float = 1.32, val: float = 0.88, contrast: float = 0.14):
    """
    Combines the imported GLB's original painted vertex colors with crisp 3-band 16-bit
    cel-shaded lighting (warm highlight, rich true midtone, cool-tinted shadow) so the
    monster looks 100% faithful to our Nano Banana art from all 8 directions!
    """
    vcol_name = None
    if mesh_obj.data.color_attributes and len(mesh_obj.data.color_attributes) > 0:
        vcol_name = mesh_obj.data.color_attributes[0].name

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")

    # 1. Read original painted vertex color & punch up 16-bit vibrancy + crisp contrast!
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    if vcol_name:
        vcol.layer_name = vcol_name
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = sat
    hsv.inputs["Value"].default_value = val
    bc = nt.nodes.new("ShaderNodeBrightContrast")
    bc.inputs["Bright"].default_value = -0.02
    bc.inputs["Contrast"].default_value = contrast
    nt.links.new(vcol.outputs["Color"], hsv.inputs["Color"])
    nt.links.new(hsv.outputs["Color"], bc.inputs["Color"])

    # 2. Compute clean 3-band stepped cel lighting from our studio Sun/Fill/Rim lights
    diff = nt.nodes.new("ShaderNodeBsdfPrincipled")
    diff.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    diff.inputs["Roughness"].default_value = 0.50
    s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    bw = nt.nodes.new("ShaderNodeRGBToBW")

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "CONSTANT"
    # Rich cool-tinted shadow -> crisp true midtone -> warm sunlit highlight
    cr.elements[0].position = 0.0
    cr.elements[0].color = (0.50, 0.54, 0.72, 1.0)
    cr.elements[1].position = 0.24
    cr.elements[1].color = (0.98, 0.98, 1.00, 1.0)
    e_hi = cr.elements.new(0.64)
    e_hi.color = (1.18, 1.15, 1.02, 1.0)

    nt.links.new(diff.outputs["BSDF"], s2rgb.inputs["Shader"])
    nt.links.new(s2rgb.outputs["Color"], bw.inputs["Color"])
    nt.links.new(bw.outputs["Val"], ramp.inputs["Fac"])

    # 3. Multiply Painted Color x Cel Lighting Band
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(bc.outputs["Color"], mix.inputs[6])    # A
    nt.links.new(ramp.outputs["Color"], mix.inputs[7])  # B
    nt.links.new(mix.outputs[2], emit.inputs["Color"])  # Result
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def import_and_normalize_glb(glb_path: str, yaw_fix_deg: float, y_inflate: float = 1.0, min_depth: float = 0.0, monster_name: str = ""):
    """Imports a Hunyuan3D .glb mesh, applies yaw alignment, centers XY, enforces min 3D depth, seats feet at Z=0, smooths."""
    bpy.ops.import_scene.gltf(filepath=glb_path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh imported from {glb_path}")
    # Join if multiple mesh objects
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "MonsterMesh"
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    obj.rotation_mode = "XYZ"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Rotate around Z to align sculpted front cleanly toward -Y (camera South)
    obj.rotation_euler = (0.0, 0.0, math.radians(yaw_fix_deg))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Re-center XY and seat lowest vertex at Z=0 with height = 1.50
    coords = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    mins = coords.min(axis=0)
    maxs = coords.max(axis=0)
    h = float(maxs[2] - mins[2]) or 1.0
    scale = 1.50 / h
    raw_depth = float(maxs[1] - mins[1]) * scale
    eff_y_inflate = y_inflate
    if min_depth > 0.0 and raw_depth * eff_y_inflate < min_depth:
        eff_y_inflate = min_depth / max(0.05, raw_depth)
    cx = float((mins[0] + maxs[0]) * 0.5)
    cy = float((mins[1] + maxs[1]) * 0.5)
    zmin = float(mins[2])
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale * eff_y_inflate
        v.co.z = (v.co.z - zmin) * scale
    obj.data.update()

    # Smooth normals & lightly decimate if very high poly (>18K tris) for fast clean skinning
    for p in obj.data.polygons:
        p.use_smooth = True
    if len(obj.data.polygons) > 18000:
        dec = obj.modifiers.new("Decimate", type="DECIMATE")
        dec.ratio = 14000.0 / len(obj.data.polygons)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=dec.name)

    # Clean 3D anatomical repaint for Forest Spider (zero purple outline bleed!)
    if monster_name == "spider":
        paint_spider_3d(obj)

    # Replace material with Painted 16-bit Cel Shader (tuned per monster palette!)
    obj.data.materials.clear()
    if monster_name == "spider":
        obj.data.materials.append(make_vcol_cel_material(obj, sat=1.18, val=0.94, contrast=0.12))
    elif monster_name == "bone_archer":
        obj.data.materials.append(make_vcol_cel_material(obj, sat=1.38, val=0.72, contrast=0.22))
    else:
        obj.data.materials.append(make_vcol_cel_material(obj))
    return obj


def add_aligned_bone(eb, name, head, tail, parent=None, connected=False):
    b = eb.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    d = (b.tail - b.head).normalized()
    if abs(d.dot(Vector((0.0, -1.0, 0.0)))) < 0.95:
        b.align_roll(Vector((0.0, -1.0, 0.0)))
    else:
        b.align_roll(Vector((0.0, 0.0, 1.0)))
    if parent is not None:
        b.parent = eb[parent]
        b.use_connect = connected
    return b


def build_auto_skinned_rig(mesh_obj, mode: str):
    """
    Creates a clean turntable root + Armature and assigns smooth, deterministic anatomical
    vertex weights directly onto the sculpted TripoSR mesh so limbs, torso, head, and jelly
    bodies deform organically with zero Lego joints and zero heat-weighting failures!
    """
    root = bpy.data.objects.new("MonsterTurntable", None)
    bpy.context.scene.collection.objects.link(root)

    arm_data = bpy.data.armatures.new("MonsterArm")
    arm_obj = bpy.data.objects.new("MonsterArm", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    arm_obj.parent = root

    coords = np.array([v.co[:] for v in mesh_obj.data.vertices], dtype=np.float32)
    xmin, ymin, zmin = coords.min(axis=0)
    xmax, ymax, zmax = coords.max(axis=0)
    H = float(zmax - zmin)
    W = float(xmax - xmin)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    if mode == "hop":
        add_aligned_bone(eb, "body", (0.0, 0.0, 0.02), (0.0, 0.0, H * 0.9))
    elif mode == "hover":
        # Ethereal floating Wraith: upper cloak + trailing tattered spectral tail + reaching spectral arms!
        add_aligned_bone(eb, "body", (0.0, 0.0, H * 0.45), (0.0, 0.0, H * 0.92))
        add_aligned_bone(eb, "tail", (0.0, 0.0, H * 0.45), (0.0, 0.0, 0.02), "body")
        add_aligned_bone(eb, "arm_R", (-W * 0.22, 0.0, H * 0.65), (-W * 0.48, 0.0, H * 0.40), "body")
        add_aligned_bone(eb, "arm_L", (W * 0.22, 0.0, H * 0.65), (W * 0.48, 0.0, H * 0.40), "body")
    elif mode == "fly":
        add_aligned_bone(eb, "body", (0.0, 0.0, H * 0.3), (0.0, 0.0, H * 0.8))
        add_aligned_bone(eb, "wing_R", (-W * 0.12, 0.0, H * 0.55), (-W * 0.48, 0.0, H * 0.55), "body")
        add_aligned_bone(eb, "wing_L", (W * 0.12, 0.0, H * 0.55), (W * 0.48, 0.0, H * 0.55), "body")
    elif mode == "scuttle":
        add_aligned_bone(eb, "body", (0.0, 0.0, H * 0.35), (0.0, 0.0, H * 0.85))
        add_aligned_bone(eb, "legs_FL", (W * 0.16, -0.18, H * 0.42), (W * 0.46, -0.25, 0.02), "body")
        add_aligned_bone(eb, "legs_FR", (-W * 0.16, -0.18, H * 0.42), (-W * 0.46, -0.25, 0.02), "body")
        add_aligned_bone(eb, "legs_BL", (W * 0.16, 0.18, H * 0.42), (W * 0.46, 0.25, 0.02), "body")
        add_aligned_bone(eb, "legs_BR", (-W * 0.16, 0.18, H * 0.42), (-W * 0.46, 0.25, 0.02), "body")
    else:
        # Biped / Heavy / Scuttle anatomical rig fitted directly to mesh bounds!
        hip_z = H * 0.38
        chest_z = H * 0.68
        head_z = H * 0.96
        leg_x = max(0.14, W * 0.16)
        arm_x = max(0.26, W * 0.28)
        add_aligned_bone(eb, "pelvis", (0.0, 0.0, hip_z), (0.0, 0.0, hip_z + H * 0.10))
        add_aligned_bone(eb, "chest", (0.0, 0.0, hip_z + H * 0.10), (0.0, 0.0, chest_z), "pelvis", True)
        add_aligned_bone(eb, "head", (0.0, 0.0, chest_z), (0.0, 0.0, head_z), "chest", True)
        add_aligned_bone(eb, "leg_R", (-leg_x, 0.0, hip_z), (-leg_x, 0.0, 0.02), "pelvis")
        add_aligned_bone(eb, "leg_L", (leg_x, 0.0, hip_z), (leg_x, 0.0, 0.02), "pelvis")
        add_aligned_bone(eb, "arm_R", (-arm_x, 0.0, chest_z * 0.92), (-W * 0.48, 0.0, hip_z * 1.15), "chest")
        add_aligned_bone(eb, "arm_L", (arm_x, 0.0, chest_z * 0.92), (W * 0.48, 0.0, hip_z * 1.15), "chest")

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    # Assign smooth anatomical vertex weights
    mesh_obj.vertex_groups.clear()
    if mode == "hop":
        vg = mesh_obj.vertex_groups.new(name="body")
        vg.add(list(range(len(mesh_obj.data.vertices))), 1.0, "REPLACE")
    elif mode == "hover":
        for bn in ("body", "tail", "arm_R", "arm_L"):
            mesh_obj.vertex_groups.new(name=bn)
        for idx, (vx, vy, vz) in enumerate(coords):
            ax = abs(vx)
            if vz < H * 0.42:
                wt = min(1.0, (H * 0.44 - vz) / (H * 0.18))
                mesh_obj.vertex_groups["tail"].add([idx], wt, "REPLACE")
                if 1.0 - wt > 0.02:
                    mesh_obj.vertex_groups["body"].add([idx], 1.0 - wt, "REPLACE")
            elif ax > W * 0.24 and vz < H * 0.72:
                wa = min(1.0, (ax - W * 0.22) / (W * 0.10))
                mesh_obj.vertex_groups["arm_R" if vx < 0 else "arm_L"].add([idx], wa, "REPLACE")
                if 1.0 - wa > 0.02:
                    mesh_obj.vertex_groups["body"].add([idx], 1.0 - wa, "REPLACE")
            else:
                mesh_obj.vertex_groups["body"].add([idx], 1.0, "REPLACE")
    elif mode == "fly":
        for bn in ("body", "wing_R", "wing_L"):
            mesh_obj.vertex_groups.new(name=bn)
        for idx, (vx, vy, vz) in enumerate(coords):
            ax = abs(vx)
            if ax < W * 0.14:
                mesh_obj.vertex_groups["body"].add([idx], 1.0, "REPLACE")
            else:
                w_wing = min(1.0, (ax - W * 0.12) / (W * 0.12))
                w_body = 1.0 - w_wing
                wing_name = "wing_R" if vx < 0 else "wing_L"
                mesh_obj.vertex_groups[wing_name].add([idx], w_wing, "REPLACE")
                if w_body > 0.01:
                    mesh_obj.vertex_groups["body"].add([idx], w_body, "REPLACE")
    elif mode == "scuttle":
        for bn in ("body", "legs_FL", "legs_FR", "legs_BL", "legs_BR"):
            mesh_obj.vertex_groups.new(name=bn)
        for idx, (vx, vy, vz) in enumerate(coords):
            r_xy = math.hypot(vx, vy)
            if r_xy < W * 0.24 and vz > H * 0.28:
                mesh_obj.vertex_groups["body"].add([idx], 1.0, "REPLACE")
            else:
                w_leg = min(1.0, max(0.0, (r_xy - W * 0.18) / (W * 0.14)))
                fb = "F" if vy < 0 else "B"
                lr = "R" if vx < 0 else "L"
                mesh_obj.vertex_groups[f"legs_{fb}{lr}"].add([idx], max(0.15, w_leg), "REPLACE")
                if 1.0 - w_leg > 0.05:
                    mesh_obj.vertex_groups["body"].add([idx], 1.0 - w_leg, "REPLACE")
    else:
        bone_names = ("pelvis", "chest", "head", "leg_R", "leg_L", "arm_R", "arm_L")
        for bn in bone_names:
            mesh_obj.vertex_groups.new(name=bn)

        hip_z = H * 0.34
        chest_z = H * 0.64
        arm_thresh = max(0.24, W * 0.24)

        for idx, (vx, vy, vz) in enumerate(coords):
            weights = {}
            ax = abs(vx)
            # Keep outstretched arms & weapons (outside torso/leg lane) cleanly bound to arm bones!
            if ax > arm_thresh and vz > H * 0.24:
                arm_blend = min(1.0, (ax - arm_thresh) / (W * 0.08))
                aname = "arm_R" if vx < 0 else "arm_L"
                weights[aname] = arm_blend
                weights["chest"] = 1.0 - arm_blend
            elif vz < hip_z and ax <= arm_thresh * 1.05:
                # Lower body -> smooth blend between leg_R, leg_L, and pelvis near hip!
                leg_blend = min(1.0, max(0.0, (hip_z - vz) / (H * 0.14)))
                side_r = 1.0 / (1.0 + math.exp(vx * 18.0))
                weights["leg_R"] = leg_blend * side_r
                weights["leg_L"] = leg_blend * (1.0 - side_r)
                weights["pelvis"] = 1.0 - leg_blend
            elif vz > chest_z:
                # Upper head region
                head_blend = min(1.0, max(0.0, (vz - chest_z) / (H * 0.10)))
                weights["head"] = head_blend
                weights["chest"] = 1.0 - head_blend
            else:
                pelv_blend = max(0.0, 1.0 - (vz - hip_z) / (H * 0.14))
                weights["pelvis"] = pelv_blend
                weights["chest"] = 1.0 - pelv_blend

            total = sum(weights.values()) or 1.0
            for bn, w in weights.items():
                if w > 0.005:
                    mesh_obj.vertex_groups[bn].add([idx], w / total, "REPLACE")

    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", type="ARMATURE")
    mod.object = arm_obj
    return root, arm_obj


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)


def key_bone(arm, name, rot_deg=(0, 0, 0), loc=None, scale=None, frame=1):
    pb = arm.pose.bones[name]
    pb.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    if loc is not None:
        pb.location = loc
        pb.keyframe_insert(data_path="location", frame=frame)
    if scale is not None:
        pb.scale = scale
        pb.keyframe_insert(data_path="scale", frame=frame)


def bake_organic_clips(arm, mode: str):
    clips = {}
    c = 1
    if mode == "hop":
        clips["idle"] = (c, 8)
        for i in range(8):
            t = (i / 8) * math.tau
            s = math.sin(t)
            reset_pose(arm)
            key_bone(arm, "body", (2.5 * s, 0, 0), scale=(1.0 + 0.08 * s, 1.0 - 0.09 * s, 1.0 + 0.08 * s), frame=c + i)
        c += 10
        clips["run"] = (c, 12)
        hop_keys = [
            (0.00, 1.20, 0.74, -8),
            (0.05, 1.04, 0.96, -12),
            (0.28, 0.82, 1.24, -14),
            (0.50, 0.88, 1.15, -6),
            (0.58, 0.98, 1.03, 0),
            (0.54, 1.03, 0.97, 5),
            (0.38, 0.92, 1.10, 10),
            (0.16, 0.86, 1.18, 12),
            (0.00, 1.26, 0.68, 4),
            (0.00, 1.15, 0.80, -2),
            (0.00, 0.96, 1.05, -4),
            (0.00, 1.06, 0.92, -5),
        ]
        for i, (lift, sxz, sy, lx) in enumerate(hop_keys):
            reset_pose(arm)
            key_bone(arm, "body", (lx, 0, 0), loc=(0, lift, 0), scale=(sxz, sy, sxz), frame=c + i)
        c += 14
    elif mode == "hover":
        clips["idle"] = (c, 8)
        for i in range(8):
            t = (i / 8) * math.tau
            s = math.sin(t)
            reset_pose(arm)
            key_bone(arm, "body", (-4 + 4 * s, 0, 3 * math.cos(t)), loc=(0, 0.07 * s, 0), frame=c + i)
            key_bone(arm, "tail", (-10 - 12 * math.sin(t - 0.8), 0, 8 * math.cos(t - 0.6)), frame=c + i)
            key_bone(arm, "arm_R", (10 + 8 * s, 0, -6 * s), frame=c + i)
            key_bone(arm, "arm_L", (10 - 8 * s, 0, 6 * s), frame=c + i)
        c += 10
        clips["run"] = (c, 12)
        for i in range(12):
            t = (i / 12) * math.tau
            s = math.sin(t)
            reset_pose(arm)
            # Sweeping haunted forward glide with billowing cloak tail & reaching claws!
            key_bone(arm, "body", (-18 + 5 * s, 0, 4 * math.cos(t)), loc=(0, 0.09 * s, 0), frame=c + i)
            key_bone(arm, "tail", (-28 - 14 * math.sin(t - 0.9), 0, 10 * math.cos(t - 0.8)), frame=c + i)
            key_bone(arm, "arm_R", (24 + 12 * s, 0, -8), frame=c + i)
            key_bone(arm, "arm_L", (24 - 12 * s, 0, 8), frame=c + i)
        c += 14
    elif mode == "fly":
        for cname, nf, amp, hov in [("idle", 8, 28, 0.08), ("run", 12, 44, 0.14)]:
            clips[cname] = (c, nf)
            for i in range(nf):
                t = (i / nf) * math.tau
                fl = math.sin(t)
                reset_pose(arm)
                key_bone(arm, "body", (-12 + 6 * fl, 0, 0), loc=(0, -hov * math.cos(t), 0), frame=c + i)
                key_bone(arm, "wing_R", (amp * fl, 0, 0), frame=c + i)
                key_bone(arm, "wing_L", (-amp * fl, 0, 0), frame=c + i)
            c += nf + 2
    elif mode == "scuttle":
        clips["idle"] = (c, 8)
        for i in range(8):
            t = (i / 8) * math.tau
            s = math.sin(t)
            reset_pose(arm)
            key_bone(arm, "body", (3 * s, 0, 0), loc=(0, 0.025 * s, 0), frame=c + i)
        c += 10
        clips["run"] = (c, 12)
        for i in range(12):
            t = (i / 12) * math.tau
            s = math.sin(t)
            reset_pose(arm)
            key_bone(arm, "body", (-5 + 3 * math.sin(t * 2), 6 * s, 5 * math.cos(t)), loc=(0, 0.04 * abs(math.sin(t * 2)), 0), frame=c + i)
            key_bone(arm, "legs_FL", (18 * s, 0, 14 * math.cos(t)), frame=c + i)
            key_bone(arm, "legs_BR", (-18 * s, 0, -14 * math.cos(t)), frame=c + i)
            key_bone(arm, "legs_FR", (-18 * s, 0, -14 * math.cos(t)), frame=c + i)
            key_bone(arm, "legs_BL", (18 * s, 0, 14 * math.cos(t)), frame=c + i)
        c += 14
    else:
        # Bosses (192px, BossArm) get 10 idle + 14 run; normal heavy monsters (Obsidian Brute) get 8 idle + 12 run
        heavy = mode == "heavy"
        is_boss = arm.name == "BossArm"
        clips["idle"] = (c, 10 if is_boss else 8)
        ni = clips["idle"][1]
        for i in range(ni):
            t = (i / ni) * math.tau
            br = math.sin(t)
            reset_pose(arm)
            key_bone(arm, "pelvis", (0, 0, 0), loc=(0, 0.02 * br, 0), frame=c + i)
            key_bone(arm, "chest", (-4 - 3.5 * br, 3 * math.cos(t), 0), frame=c + i)
            key_bone(arm, "head", (3 + 2.5 * br, -3 * math.cos(t), 0), frame=c + i)
            key_bone(arm, "arm_R", (-5 - 6 * br, 0, -4 * br), frame=c + i)
            key_bone(arm, "arm_L", (5 + 6 * br, 0, 4 * br), frame=c + i)
        c += ni + 2

        nr = 14 if is_boss else 12
        clips["run"] = (c, nr)
        stride_deg = 28.0 if heavy else 34.0
        arm_deg = 20.0 if heavy else 26.0
        for i in range(nr):
            t = (i / nr) * math.tau
            sR = math.sin(t)
            cR = math.cos(t)
            bounce = -0.045 + 0.075 * abs(cR)
            reset_pose(arm)
            key_bone(arm, "pelvis", (-5, 10 * sR, 4 * sR), loc=(0, bounce, 0), frame=c + i)
            key_bone(arm, "chest", (-12 - 3 * abs(sR), -14 * sR, -4 * sR), frame=c + i)
            key_bone(arm, "head", (10, 8 * sR, 0), frame=c + i)
            key_bone(arm, "leg_R", (stride_deg * sR, 0, 0), frame=c + i)
            key_bone(arm, "leg_L", (-stride_deg * sR, 0, 0), frame=c + i)
            key_bone(arm, "arm_R", (-arm_deg * sR, 0, -6), frame=c + i)
            key_bone(arm, "arm_L", (arm_deg * sR, 0, 6), frame=c + i)
        c += nr + 2

    bpy.context.scene.frame_end = c
    return clips


def main():
    argv = sys.argv
    targets = argv[argv.index("--") + 1 :] if "--" in argv else ["slime", "goblin"]
    out_dir = os.path.join(REPO_ROOT, "src", "assets", "iso", "enemies")
    tmp_dir = os.path.join(REPO_ROOT, "scripts", "render3d", "_tmp_glb")
    qa_samples = []

    for name in targets:
        glb_path = os.path.join(SCRIPT_DIR, "meshes", f"{name}.glb")
        if not os.path.exists(glb_path):
            print(f"[animate_glb] Missing {glb_path}, skipping")
            continue
        mode, yaw_fix, ortho_scale, focus_z, cell_size, y_inflate, min_depth = MONSTER_SPECS.get(
            name, ("biped", -15.0, 2.3, 0.78, 128, 1.1, 0.0)
        )
        t0 = time.time()
        studio.clear_scene()
        studio.setup_studio(render_size=cell_size * 2, ortho_scale=ortho_scale, focus_z=focus_z)
        if name == "slime":
            src_png = os.path.join(REPO_ROOT, "src", "assets", "iso", "enemies", "slime_idle_f0.png")
            mesh_obj = build_painted_slime_dome(src_png)
        else:
            mesh_obj = import_and_normalize_glb(glb_path, yaw_fix, y_inflate=y_inflate, min_depth=min_depth, monster_name=name)
        root, arm = build_auto_skinned_rig(mesh_obj, mode)
        if cell_size >= 192:
            arm.name = "BossArm"
        clips = bake_organic_clips(arm, mode)

        strips = {}
        for clip_name, (f_start, f_count) in clips.items():
            out_path = os.path.join(out_dir, f"{name}_3d_{clip_name}.png")
            print(f"[animate_glb] Rendering {name}_3d_{clip_name} ({f_count}f x 8 dirs @ {cell_size}px)...")
            strips[clip_name] = studio.render_clip_strip(
                root, f_start, f_count, out_path, tmp_dir, final_size=cell_size
            )
        qa_samples.append((name, cell_size, strips["idle"], strips["run"]))
        print(f"[animate_glb] Finished {name} in {time.time() - t0:.1f}s")

    # Build side-by-side QA contact sheet over live Plains grass (8 cols: 4 dirs + 4 run stride frames)
    if qa_samples:
        tile_path = os.path.join(REPO_ROOT, "src", "assets", "iso", "plains", "floor_0.png")
        qa_name = "qa_img23d_batch2.png" if ("boss_zombie" in targets or "knight" in targets or "ghost" in targets or "bone_archer" in targets) else "qa_img23d_monsters.png"
        qa_path = os.path.join(
            os.environ.get(
                "QA_OUT_DIR",
                r"C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch",
            ),
            qa_name,
        )
        cell = 128
        W, H = 8 * cell, len(qa_samples) * cell
        canvas = np.zeros((H, W, 4), dtype=np.uint8)
        canvas[:, :] = np.array([58, 96, 46, 255], dtype=np.uint8)
        if os.path.exists(tile_path):
            tile = studio.load_rgba_uint8(tile_path)
            th, tw, _ = tile.shape
            for ri in range(-2, H // (th // 2) + 3):
                ox = (tw // 2) if (ri % 2 != 0) else 0
                for ci in range(-1, W // tw + 2):
                    studio.alpha_blit(canvas, tile, ci * tw + ox - tw // 2, ri * (th // 2) - th // 2)

        for row_i, (name, cs, idle_s, run_s) in enumerate(qa_samples):
            def grab(strip, d_row, f_col):
                raw = strip[d_row * cs : (d_row + 1) * cs, f_col * cs : (f_col + 1) * cs]
                if cs == cell:
                    return raw
                idx = np.linspace(0, cs - 1, cell).astype(int)
                return raw[np.ix_(idx, idx)]

            for ci, d_row in enumerate([0, 2, 4, 7]):
                studio.alpha_blit(canvas, grab(idle_s, d_row, 0), ci * cell, row_i * cell)
            n_run = run_s.shape[1] // cs
            for ci in range(4):
                studio.alpha_blit(canvas, grab(run_s, 7, (ci * n_run) // 4), (4 + ci) * cell, row_i * cell)

        studio.save_rgba_uint8(canvas, qa_path)
        print(f"[animate_glb] QA contact sheet saved to {qa_path}")


if __name__ == "__main__":
    main()
