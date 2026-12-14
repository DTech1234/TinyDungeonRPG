"""
RTX 4090 3D-to-2D Pre-Render Script: Stylized Heroic Paladin (8 Directions x 7 Animations).

Run headless via Blender:
  blender --background --python scripts/render3d/rig_paladin.py

Outputs compact 8-row PNG sprite strips (128x128 per frame, rows = S, SW, W, NW, N, NE, E, SE)
under src/assets/iso/heroes/:
  - paladin_3d_idle.png       (8 x 12)
  - paladin_3d_run.png        (8 x 16)
  - paladin_3d_guard.png      (8 x 8)
  - paladin_3d_guard_walk.png (8 x 12)
  - paladin_3d_attack.png     (8 x 10)
  - paladin_3d_hit.png        (8 x 4)
  - paladin_3d_victory.png    (8 x 10)
Plus a terrain-composited QA contact sheet for visual verification!
"""

import math
import os
import sys
import time
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import iso_studio as studio


# --- Geometry & Rig Helpers (exact bone-space anchoring, zero detachment!) ---

def link_obj(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def set_smooth(mesh_obj):
    for poly in mesh_obj.data.polygons:
        poly.use_smooth = True


def attach_to_bone(obj, arm_obj, bone_name: str, ink_mat=None, outline_thick: float = 0.014):
    """
    Parents `obj` rigidly to `bone_name` while preserving its EXACT rest-pose world transform.
    Uses Blender's exact matrix_parent_inverse (tail of bone in armature space) so parts never
    rotate or detach when parented to angled bones!
    """
    bpy.context.view_layer.update()
    bone = arm_obj.data.bones[bone_name]
    # Blender's BONE parent origin is at the bone's TAIL in bone-local orientation:
    bone_tail_mat = bone.matrix_local @ Matrix.Translation((0.0, bone.length, 0.0))
    obj.parent = arm_obj
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    obj.matrix_parent_inverse = (arm_obj.matrix_world @ bone_tail_mat).inverted()
    if ink_mat is not None:
        studio.add_ink_outline(obj, ink_mat, thickness=outline_thick)
    return obj


def make_bevel_box(name, size_xyz, loc, mat, rot=(0, 0, 0), bevel_w=0.025, taper_top=1.0, taper_bot=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size_xyz
    for v in bm.verts:
        t = taper_top if v.co.z > 0 else taper_bot
        v.co.x *= sx * t
        v.co.y *= sy * t
        v.co.z *= sz
    if bevel_w > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel_w, segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def make_capsule_limb(name, r_top, r_bot, length, loc, mat, rot=(0, 0, 0), segs=14):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r_bot,
        radius2=r_top,
        depth=length,
    )
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r_top, r_bot) * 0.25, segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def make_uv_sphere(name, radius_xyz, loc, mat, rot=(0, 0, 0), segs=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = radius_xyz
    for v in bm.verts:
        v.co.x *= rx
        v.co.y *= ry
        v.co.z *= rz
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def make_dome(name, radius_xyz, loc, mat, rot=(0, 0, 0), segs=16, rings=10, cut_z=-0.2):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = radius_xyz
    for v in bm.verts:
        if v.co.z < cut_z:
            v.co.z = cut_z
        v.co.x *= rx
        v.co.y *= ry
        v.co.z *= rz
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def make_skinned_cape(arm_obj, mat_blue, mat_gold, ink_mat):
    """
    Builds a single, unbroken, smoothly curved royal-blue cloak with a golden bottom trim,
    vertex-weighted across chest -> cape_1 -> cape_2 -> cape_3 so it flows as one continuous
    fabric sheet with zero detached slats!
    """
    # Rows from shoulders (Z=1.32) down to calves (Z=0.22), arching gracefully behind the back (+Y)
    rows_spec = [
        # (z, y_center, half_w, curve_back, weights)
        (1.31, 0.16, 0.28, 0.06, {"chest": 1.0}),
        (1.16, 0.22, 0.31, 0.08, {"chest": 0.45, "cape_1": 0.55}),
        (0.98, 0.27, 0.34, 0.09, {"cape_1": 0.85, "cape_2": 0.15}),
        (0.79, 0.31, 0.37, 0.10, {"cape_1": 0.20, "cape_2": 0.80}),
        (0.58, 0.35, 0.40, 0.11, {"cape_2": 0.30, "cape_3": 0.70}),
        (0.36, 0.39, 0.43, 0.11, {"cape_3": 1.0}),
        (0.24, 0.41, 0.44, 0.11, {"cape_3": 1.0}),  # golden hem band
    ]
    n_cols = 7
    thick = 0.036

    bm = bmesh.new()
    front_grid = []
    back_grid = []
    vert_weights = []

    for r_idx, (z, yc, hw, curve, wmap) in enumerate(rows_spec):
        f_row = []
        b_row = []
        for c_idx in range(n_cols):
            u = (c_idx / (n_cols - 1)) * 2.0 - 1.0  # -1..+1
            x = u * hw
            # Subtle wave folds along width
            fold = 0.018 * math.cos(u * math.pi * 2.0) * (r_idx / (len(rows_spec) - 1))
            y = yc + (1.0 - u * u) * curve + fold
            vf = bm.verts.new((x, y - thick * 0.5, z))
            vb = bm.verts.new((x, y + thick * 0.5, z))
            f_row.append(vf)
            b_row.append(vb)
            vert_weights.append((vf, wmap))
            vert_weights.append((vb, wmap))
        front_grid.append(f_row)
        back_grid.append(b_row)

    n_rows = len(rows_spec)
    for r in range(n_rows - 1):
        mat_idx = 1 if r == n_rows - 2 else 0  # bottom band is gold hem!
        for c in range(n_cols - 1):
            f1 = bm.faces.new([front_grid[r][c], front_grid[r + 1][c], front_grid[r + 1][c + 1], front_grid[r][c + 1]])
            f2 = bm.faces.new([back_grid[r][c], back_grid[r][c + 1], back_grid[r + 1][c + 1], back_grid[r + 1][c]])
            f1.material_index = mat_idx
            f2.material_index = mat_idx

    # Stitch outer borders (top, bottom, left, right)
    for c in range(n_cols - 1):
        ft = bm.faces.new([front_grid[0][c], front_grid[0][c + 1], back_grid[0][c + 1], back_grid[0][c]])
        ft.material_index = 0
        fb = bm.faces.new([front_grid[-1][c], back_grid[-1][c], back_grid[-1][c + 1], front_grid[-1][c + 1]])
        fb.material_index = 1
    for r in range(n_rows - 1):
        mi = 1 if r == n_rows - 2 else 0
        fl = bm.faces.new([front_grid[r][0], back_grid[r][0], back_grid[r + 1][0], front_grid[r + 1][0]])
        fr = bm.faces.new([front_grid[r][-1], front_grid[r + 1][-1], back_grid[r + 1][-1], back_grid[r][-1]])
        fl.material_index = mi
        fr.material_index = mi

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.verts.index_update()
    idx_weights = [(v.index, wm) for v, wm in vert_weights]

    mesh = bpy.data.meshes.new("PaladinCape")
    bm.to_mesh(mesh)
    bm.free()

    obj = link_obj(bpy.data.objects.new("PaladinCape", mesh))
    obj.data.materials.append(mat_blue)
    obj.data.materials.append(mat_gold)
    set_smooth(obj)

    # Create vertex groups matching armature bones
    for bname in ("chest", "cape_1", "cape_2", "cape_3"):
        obj.vertex_groups.new(name=bname)
    for v_idx, wmap in idx_weights:
        for bname, w in wmap.items():
            obj.vertex_groups[bname].add([v_idx], w, "REPLACE")

    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", type="ARMATURE")
    mod.object = arm_obj
    studio.add_ink_outline(obj, ink_mat, thickness=0.012)
    return obj


def make_kite_shield(name, loc, mat_blue, mat_gold, arm_obj, bone_name, ink_mat):
    """Chunky heroic heater/kite shield mounted cleanly on the left forearm facing outward/forward."""
    pts = [
        (0.00, 0.38),
        (0.27, 0.34),
        (0.29, 0.08),
        (0.20, -0.20),
        (0.00, -0.40),
        (-0.20, -0.20),
        (-0.29, 0.08),
        (-0.27, 0.34),
    ]

    def build_plate(plate_name, scale_xy, depth_y, y_off, mat):
        bm = bmesh.new()
        front_verts = []
        back_verts = []
        for px, pz in pts:
            curve = (px * scale_xy) ** 2 * 0.42
            front_verts.append(bm.verts.new((px * scale_xy, y_off - depth_y * 0.5 + curve, pz * scale_xy)))
            back_verts.append(bm.verts.new((px * scale_xy, y_off + depth_y * 0.5 + curve, pz * scale_xy)))
        bm.faces.new(front_verts)
        bm.faces.new(list(reversed(back_verts)))
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([front_verts[i], back_verts[i], back_verts[j], front_verts[j]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new(plate_name)
        bm.to_mesh(mesh)
        bm.free()
        obj = link_obj(bpy.data.objects.new(plate_name, mesh))
        obj.location = Vector(loc)
        # Angle shield gracefully forward-outward on left arm
        obj.rotation_euler = Euler((0.0, 0.0, math.radians(-26.0)), "XYZ")
        obj.data.materials.append(mat)
        set_smooth(obj)
        return obj

    rim = build_plate(f"{name}_Rim", 1.08, 0.085, 0.01, mat_gold)
    face = build_plate(f"{name}_Face", 0.87, 0.095, -0.01, mat_blue)
    attach_to_bone(rim, arm_obj, bone_name, ink_mat, outline_thick=0.015)
    attach_to_bone(face, arm_obj, bone_name, None)

    # Raised golden cross emblem aligned with shield orientation
    ang = math.radians(-26.0)
    ca, sa = math.cos(ang), math.sin(ang)
    def off(lx, ly, lz):
        return (loc[0] + lx * ca - ly * sa, loc[1] + lx * sa + ly * ca, loc[2] + lz)

    v_bar = make_bevel_box(f"{name}_CrossV", (0.072, 0.042, 0.44), off(0, -0.06, 0.01), mat_gold, rot=(0, 0, ang), bevel_w=0.01)
    h_bar = make_bevel_box(f"{name}_CrossH", (0.30, 0.042, 0.072), off(0, -0.06, 0.10), mat_gold, rot=(0, 0, ang), bevel_w=0.01)
    gem = make_uv_sphere(f"{name}_Boss", (0.07, 0.045, 0.07), off(0, -0.075, 0.10), mat_gold, rot=(0, 0, ang))
    attach_to_bone(v_bar, arm_obj, bone_name, None)
    attach_to_bone(h_bar, arm_obj, bone_name, None)
    attach_to_bone(gem, arm_obj, bone_name, None)


def make_hero_sword(name, loc, mat_blade, mat_gold, mat_leather, arm_obj, bone_name, ink_mat):
    """Chunky heroic broadsword angled boldly forward & slightly upward from the right fist."""
    gx, gy, gz = loc
    # Pitch sword slightly upward (~24 deg) so silhouette reads heroically in all 8 directions!
    pitch = math.radians(24.0)
    cp, sp = math.cos(pitch), math.sin(pitch)
    def along(d):
        # d > 0 goes forward-up along blade (-Y, +Z); d < 0 goes back toward pommel (+Y, -Z)
        return (gx, gy - d * cp, gz + d * sp)

    grip = make_capsule_limb(f"{name}_Grip", 0.036, 0.038, 0.22, along(-0.02), mat_leather, rot=(math.radians(90) + pitch, 0, 0))
    pommel = make_uv_sphere(f"{name}_Pommel", (0.058, 0.058, 0.058), along(-0.15), mat_gold)
    guard = make_bevel_box(f"{name}_Guard", (0.30, 0.072, 0.072), along(0.10), mat_gold, rot=(pitch, 0, 0), bevel_w=0.015)

    # Tapered Diamond-Cross-Section Heroic Blade extending along -Y (rotated by pitch)
    bm = bmesh.new()
    sections = [
        (0.00, 0.088, 0.030),
        (-0.56, 0.078, 0.025),
        (-0.88, 0.052, 0.018),
    ]
    rings = []
    for y_off, half_w, half_t in sections:
        ring = [
            bm.verts.new((half_w, y_off, 0.0)),
            bm.verts.new((0.0, y_off, half_t)),
            bm.verts.new((-half_w, y_off, 0.0)),
            bm.verts.new((0.0, y_off, -half_t)),
        ]
        rings.append(ring)
    tip = bm.verts.new((0.0, -1.06, 0.0))

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    bm.faces.new(list(reversed(rings[0])))
    last = rings[-1]
    for k in range(4):
        kn = (k + 1) % 4
        bm.faces.new([last[k], last[kn], tip])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh_mesh = bpy.data.meshes.new(f"{name}_Blade")
    bm.to_mesh(bmesh_mesh)
    bm.free()
    blade = link_obj(bpy.data.objects.new(f"{name}_Blade", bmesh_mesh))
    blade.location = Vector(along(0.13))
    blade.rotation_euler = Euler((pitch, 0.0, 0.0), "XYZ")
    blade.data.materials.append(mat_blade)

    attach_to_bone(grip, arm_obj, bone_name, ink_mat, 0.012)
    attach_to_bone(pommel, arm_obj, bone_name, ink_mat, 0.012)
    attach_to_bone(guard, arm_obj, bone_name, ink_mat, 0.014)
    attach_to_bone(blade, arm_obj, bone_name, ink_mat, 0.015)


# --- Paladin Armature & Sculpted Body ---

def build_paladin_rig():
    mats = {
        "steel": studio.make_toon_material(
            "PaladinSteel",
            shadow_rgb=(0.38, 0.42, 0.54),
            mid_rgb=(0.66, 0.70, 0.79),
            light_rgb=(0.88, 0.91, 0.96),
            spec_rgb=(0.99, 0.99, 1.00),
            spec_thresh=0.84,
            roughness=0.28,
        ),
        "blade": studio.make_toon_material(
            "PaladinBlade",
            shadow_rgb=(0.60, 0.66, 0.76),
            mid_rgb=(0.82, 0.87, 0.93),
            light_rgb=(0.95, 0.97, 1.00),
            spec_rgb=(1.00, 1.00, 1.00),
            spec_thresh=0.76,
            roughness=0.20,
        ),
        "blue": studio.make_toon_material(
            "PaladinRoyalBlue",
            shadow_rgb=(0.08, 0.22, 0.54),
            mid_rgb=(0.15, 0.39, 0.82),
            light_rgb=(0.25, 0.57, 0.97),
            roughness=0.60,
        ),
        "gold": studio.make_toon_material(
            "PaladinGold",
            shadow_rgb=(0.66, 0.45, 0.12),
            mid_rgb=(0.89, 0.68, 0.20),
            light_rgb=(0.99, 0.86, 0.38),
            spec_rgb=(1.00, 0.97, 0.78),
            spec_thresh=0.85,
            roughness=0.26,
        ),
        "leather": studio.make_toon_material(
            "PaladinLeather",
            shadow_rgb=(0.24, 0.14, 0.09),
            mid_rgb=(0.40, 0.24, 0.14),
            light_rgb=(0.54, 0.34, 0.20),
            roughness=0.72,
        ),
        "skin": studio.make_toon_material(
            "PaladinSkin",
            shadow_rgb=(0.74, 0.49, 0.37),
            mid_rgb=(0.90, 0.67, 0.52),
            light_rgb=(0.97, 0.80, 0.66),
            roughness=0.58,
        ),
        "dark": studio.make_toon_material(
            "PaladinDark",
            shadow_rgb=(0.12, 0.13, 0.18),
            mid_rgb=(0.22, 0.24, 0.31),
            light_rgb=(0.32, 0.35, 0.43),
            roughness=0.65,
        ),
        "ink": studio.make_ink_outline_material("InkOutline", (0.07, 0.06, 0.10)),
    }

    root_empty = link_obj(bpy.data.objects.new("PaladinTurntable", None))

    arm_data = bpy.data.armatures.new("PaladinArmature")
    arm_obj = link_obj(bpy.data.objects.new("PaladinArmature", arm_data))
    arm_obj.parent = root_empty
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        # Align EVERY bone's local +Z toward world -Y (forward!) where possible so local +X
        # is consistently left/right pitch across pelvis, chest, head, cape, arms, and legs!
        d = (b.tail - b.head).normalized()
        if abs(d.dot(Vector((0.0, -1.0, 0.0)))) < 0.95:
            b.align_roll(Vector((0.0, -1.0, 0.0)))
        else:
            b.align_roll(Vector((0.0, 0.0, 1.0)))
        if parent is not None:
            b.parent = eb[parent]
            b.use_connect = connected
        return b

    # Spine & Pelvis (pointing +Z -> local +Z = -Y forward, local +X = +X character left!)
    add_bone("pelvis", (0.0, 0.0, 0.72), (0.0, 0.0, 0.88))
    add_bone("chest", (0.0, 0.0, 0.88), (0.0, 0.0, 1.34), "pelvis", connected=True)
    add_bone("head", (0.0, 0.0, 1.34), (0.0, 0.0, 1.78), "chest", connected=True)

    # 3-segment Cape (pointing -Z/+Y -> local +Z = -Y forward, local +X = -X)
    add_bone("cape_1", (0.0, 0.22, 1.24), (0.0, 0.29, 0.92), "chest")
    add_bone("cape_2", (0.0, 0.29, 0.92), (0.0, 0.35, 0.58), "cape_1", connected=True)
    add_bone("cape_3", (0.0, 0.35, 0.58), (0.0, 0.41, 0.24), "cape_2", connected=True)

    # Front Tabard Flap
    add_bone("tabard_f", (0.0, -0.17, 0.78), (0.0, -0.20, 0.42), "pelvis")

    # Right Arm (Character's Right = -X when facing -Y! Holds Broadsword!)
    add_bone("upper_arm_R", (-0.35, 0.0, 1.25), (-0.43, 0.0, 0.95), "chest")
    add_bone("forearm_R", (-0.43, 0.0, 0.95), (-0.43, -0.26, 0.86), "upper_arm_R", connected=True)

    # Left Arm (Character's Left = +X when facing -Y! Holds Kite Shield!)
    add_bone("upper_arm_L", (0.35, 0.0, 1.25), (0.43, 0.0, 0.95), "chest")
    add_bone("forearm_L", (0.43, 0.0, 0.95), (0.43, -0.26, 0.88), "upper_arm_L", connected=True)

    # Legs (pointing downward -Z -> local +Z = -Y forward, local +X = -X!)
    # Note: because +Y is down and +Z is forward (-Y world), local +X = cross(Y_down, Z_fwd) = (-X world)!
    # So rotating thigh by +X_deg swings the shin FORWARD (-Y world)!
    # And rotating shin by -X_deg bends the knee BACKWARD (+Y world, anatomically natural)!
    add_bone("thigh_R", (-0.16, 0.0, 0.72), (-0.17, 0.0, 0.39), "pelvis")
    add_bone("shin_R", (-0.17, 0.0, 0.39), (-0.17, 0.0, 0.11), "thigh_R", connected=True)
    add_bone("foot_R", (-0.17, 0.0, 0.11), (-0.17, -0.18, 0.04), "shin_R", connected=True)

    add_bone("thigh_L", (0.16, 0.0, 0.72), (0.17, 0.0, 0.39), "pelvis")
    add_bone("shin_L", (0.17, 0.0, 0.39), (0.17, 0.0, 0.11), "thigh_L", connected=True)
    add_bone("foot_L", (0.17, 0.0, 0.11), (0.17, -0.18, 0.04), "shin_L", connected=True)

    bpy.ops.object.mode_set(mode="OBJECT")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    ink = mats["ink"]

    # --- 1. Pelvis, Belt, Tassets & Front Tabard ---
    waist = make_bevel_box("Waist", (0.45, 0.31, 0.22), (0.0, 0.0, 0.79), mats["steel"], bevel_w=0.03)
    belt = make_bevel_box("Belt", (0.50, 0.35, 0.10), (0.0, 0.0, 0.80), mats["leather"], bevel_w=0.02)
    buckle = make_bevel_box("Buckle", (0.15, 0.08, 0.13), (0.0, -0.17, 0.80), mats["gold"], bevel_w=0.015)
    tasset_R = make_bevel_box("Tasset_R", (0.16, 0.25, 0.24), (-0.24, -0.02, 0.66), mats["steel"], rot=(0, math.radians(-12), 0), bevel_w=0.02)
    tasset_L = make_bevel_box("Tasset_L", (0.16, 0.25, 0.24), (0.24, -0.02, 0.66), mats["steel"], rot=(0, math.radians(12), 0), bevel_w=0.02)
    for part in (waist, belt, buckle, tasset_R, tasset_L):
        attach_to_bone(part, arm_obj, "pelvis", ink, 0.013)

    tabard_f = make_bevel_box("TabardFront", (0.25, 0.055, 0.36), (0.0, -0.19, 0.59), mats["blue"], rot=(math.radians(-6), 0, 0), bevel_w=0.012, taper_top=0.86, taper_bot=1.14)
    tabard_trim = make_bevel_box("TabardTrim", (0.26, 0.06, 0.06), (0.0, -0.20, 0.43), mats["gold"], rot=(math.radians(-6), 0, 0), bevel_w=0.01)
    attach_to_bone(tabard_f, arm_obj, "tabard_f", ink, 0.011)
    attach_to_bone(tabard_trim, arm_obj, "tabard_f", None)

    # --- 2. Sculpted Breastplate, Royal Surcoat & Golden Emblem ---
    breastplate = make_bevel_box("Breastplate", (0.54, 0.36, 0.46), (0.0, 0.0, 1.11), mats["steel"], bevel_w=0.06, taper_top=1.14, taper_bot=0.84)
    chest_tabard = make_bevel_box("ChestTabard", (0.25, 0.39, 0.41), (0.0, -0.01, 1.08), mats["blue"], bevel_w=0.025, taper_top=1.08, taper_bot=0.90)
    chest_emblem = make_bevel_box("ChestEmblem", (0.09, 0.05, 0.21), (0.0, -0.20, 1.13), mats["gold"], bevel_w=0.012)
    chest_emblem_h = make_bevel_box("ChestEmblemH", (0.19, 0.05, 0.065), (0.0, -0.20, 1.16), mats["gold"], bevel_w=0.012)
    gorget = make_capsule_limb("Gorget", 0.22, 0.26, 0.11, (0.0, 0.0, 1.33), mats["gold"])
    attach_to_bone(breastplate, arm_obj, "chest", ink, 0.015)
    attach_to_bone(chest_tabard, arm_obj, "chest", None)
    attach_to_bone(chest_emblem, arm_obj, "chest", None)
    attach_to_bone(chest_emblem_h, arm_obj, "chest", None)
    attach_to_bone(gorget, arm_obj, "chest", ink, 0.011)

    # --- 3. Continuous Smoothly Skinned Royal Cape ---
    make_skinned_cape(arm_obj, mats["blue"], mats["gold"], ink)

    # --- 4. Iconic Winged Paladin Helmet + Crisp Knight Visor & Plume ---
    face = make_uv_sphere("Face", (0.185, 0.185, 0.195), (0.0, -0.03, 1.54), mats["skin"])
    helm_dome = make_dome("HelmDome", (0.255, 0.265, 0.275), (0.0, 0.01, 1.57), mats["steel"], cut_z=-0.06)
    helm_back = make_bevel_box("HelmBack", (0.38, 0.22, 0.24), (0.0, 0.10, 1.49), mats["steel"], bevel_w=0.04)
    helm_cheek_R = make_bevel_box("HelmCheekR", (0.10, 0.21, 0.23), (-0.175, -0.02, 1.49), mats["steel"], bevel_w=0.025)
    helm_cheek_L = make_bevel_box("HelmCheekL", (0.10, 0.21, 0.23), (0.175, -0.02, 1.49), mats["steel"], bevel_w=0.025)
    helm_brow = make_bevel_box("HelmBrow", (0.38, 0.29, 0.075), (0.0, -0.04, 1.62), mats["gold"], bevel_w=0.018)
    helm_nose = make_bevel_box("HelmNose", (0.055, 0.07, 0.17), (0.0, -0.215, 1.535), mats["gold"], bevel_w=0.012)
    helm_chin = make_bevel_box("HelmChin", (0.22, 0.12, 0.08), (0.0, -0.145, 1.41), mats["steel"], bevel_w=0.02)
    helm_crest = make_bevel_box("HelmCrest", (0.08, 0.36, 0.17), (0.0, 0.05, 1.84), mats["blue"], rot=(math.radians(-16), 0, 0), bevel_w=0.028, taper_top=0.72, taper_bot=1.15)
    wing_R = make_bevel_box("HelmWingR", (0.045, 0.26, 0.19), (-0.27, 0.08, 1.69), mats["gold"], rot=(math.radians(28), math.radians(-18), math.radians(-22)), bevel_w=0.012, taper_top=0.65, taper_bot=1.15)
    wing_L = make_bevel_box("HelmWingL", (0.045, 0.26, 0.19), (0.27, 0.08, 1.69), mats["gold"], rot=(math.radians(28), math.radians(18), math.radians(22)), bevel_w=0.012, taper_top=0.65, taper_bot=1.15)
    # Dark knight visor shadow strip + fierce eyes
    visor_band = make_bevel_box("VisorShadow", (0.24, 0.06, 0.065), (0.0, -0.185, 1.555), mats["dark"], bevel_w=0.01)

    for part, has_ink in (
        (face, False),
        (helm_dome, True),
        (helm_back, True),
        (helm_cheek_R, True),
        (helm_cheek_L, True),
        (helm_brow, True),
        (helm_nose, False),
        (helm_chin, True),
        (helm_crest, True),
        (wing_R, True),
        (wing_L, True),
        (visor_band, False),
    ):
        attach_to_bone(part, arm_obj, "head", ink if has_ink else None, 0.013)

    # --- 5. Broad Layered Pauldrons, Arms, Gauntlets, Broadsword & Kite Shield ---
    for side, sx in (("R", -1.0), ("L", 1.0)):
        pauldron = make_dome(f"Pauldron_{side}", (0.22, 0.22, 0.20), (sx * 0.38, 0.0, 1.25), mats["steel"], rot=(0, math.radians(-sx * 22), 0), cut_z=-0.35)
        p_trim = make_dome(f"PauldronTrim_{side}", (0.235, 0.235, 0.065), (sx * 0.40, 0.0, 1.17), mats["gold"], rot=(0, math.radians(-sx * 22), 0), cut_z=-0.3)
        u_arm = make_capsule_limb(f"UpperArm_{side}", 0.115, 0.10, 0.32, (sx * 0.40, 0.0, 1.10), mats["blue"], rot=(0, math.radians(-sx * 14), 0))
        attach_to_bone(pauldron, arm_obj, f"upper_arm_{side}", ink, 0.014)
        attach_to_bone(p_trim, arm_obj, f"upper_arm_{side}", None)
        attach_to_bone(u_arm, arm_obj, f"upper_arm_{side}", ink, 0.012)

        f_arm = make_capsule_limb(f"Forearm_{side}", 0.10, 0.12, 0.29, (sx * 0.43, -0.13, 0.905), mats["steel"], rot=(math.radians(70), 0, 0))
        fist = make_uv_sphere(f"Fist_{side}", (0.098, 0.098, 0.098), (sx * 0.43, -0.27, 0.865), mats["steel"])
        attach_to_bone(f_arm, arm_obj, f"forearm_{side}", ink, 0.013)
        attach_to_bone(fist, arm_obj, f"forearm_{side}", ink, 0.012)

    make_hero_sword("PaladinSword", (-0.43, -0.28, 0.87), mats["blade"], mats["gold"], mats["leather"], arm_obj, "forearm_R", ink)
    make_kite_shield("PaladinShield", (0.50, -0.32, 0.94), mats["blue"], mats["gold"], arm_obj, "forearm_L", ink)

    # --- 6. Articulated Legs, Knee Cops, Flared Greaves & Knight Boots ---
    for side, sx in (("R", -1.0), ("L", 1.0)):
        thigh = make_capsule_limb(f"Thigh_{side}", 0.13, 0.11, 0.36, (sx * 0.165, 0.0, 0.56), mats["dark"])
        knee = make_uv_sphere(f"Knee_{side}", (0.115, 0.115, 0.105), (sx * 0.17, -0.035, 0.39), mats["steel"])
        attach_to_bone(thigh, arm_obj, f"thigh_{side}", ink, 0.012)
        attach_to_bone(knee, arm_obj, f"thigh_{side}", ink, 0.012)

        greave = make_capsule_limb(f"Greave_{side}", 0.12, 0.105, 0.31, (sx * 0.17, 0.0, 0.245), mats["steel"])
        greave_rim = make_capsule_limb(f"GreaveRim_{side}", 0.128, 0.128, 0.05, (sx * 0.17, 0.0, 0.36), mats["gold"])
        attach_to_bone(greave, arm_obj, f"shin_{side}", ink, 0.013)
        attach_to_bone(greave_rim, arm_obj, f"shin_{side}", None)

        boot = make_bevel_box(f"Boot_{side}", (0.18, 0.31, 0.14), (sx * 0.17, -0.065, 0.072), mats["steel"], bevel_w=0.035, taper_top=0.88, taper_bot=1.06)
        attach_to_bone(boot, arm_obj, f"foot_{side}", ink, 0.013)

    return root_empty, arm_obj


# --- Procedural Fluid Keyframe Animations ---
# Local bone axes (aligned with +Z = forward -Y world!):
# - Upward bones (pelvis, chest, head): +X = lean BACK (+Y), -X = lean FORWARD (-Y); +Y = yaw counter-clockwise
# - Downward bones (thigh, shin, upper_arm, cape, tabard): +X = swing FORWARD (-Y), -X = swing BACKWARD (+Y)!
#   Therefore: thigh +X swings leg forward; shin -X bends knee naturally backward!
#   Cape -X lifts cape gracefully backward (+Y) in the wind!

def reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)


def set_bone(arm_obj, name: str, rot_deg=(0.0, 0.0, 0.0), loc=None, frame: int = 1):
    pb = arm_obj.pose.bones[name]
    pb.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    if loc is not None:
        pb.location = loc
        pb.keyframe_insert(data_path="location", frame=frame)


def bake_all_animations(arm_obj):
    clips = {}
    cursor = 1

    # 1. IDLE (12 frames, cyclic): heroic breathing stance, shield poised, cape gently swaying
    n = 12
    clips["idle"] = (cursor, n)
    for i in range(n):
        f = cursor + i
        t = (i / n) * math.tau
        br = math.sin(t)
        w1 = math.sin(t - 0.8)
        w2 = math.sin(t - 1.6)
        reset_pose(arm_obj)
        set_bone(arm_obj, "pelvis", (0.0, 4.0, 0.0), loc=(0.0, 0.02 * br, 0.0), frame=f)
        set_bone(arm_obj, "chest", (-3.0 - 2.5 * br, -6.0, 0.0), frame=f)
        set_bone(arm_obj, "head", (2.0 + 1.8 * br, 5.0, 0.0), frame=f)
        set_bone(arm_obj, "upper_arm_R", (-10.0 - 4.0 * br, 0.0, -8.0), frame=f)
        set_bone(arm_obj, "forearm_R", (6.0 + 4.0 * br, 0.0, 10.0), frame=f)
        set_bone(arm_obj, "upper_arm_L", (14.0 + 3.0 * br, 0.0, 8.0), frame=f)
        set_bone(arm_obj, "forearm_L", (8.0, 0.0, -20.0), frame=f)
        set_bone(arm_obj, "thigh_R", (6.0, 0.0, -4.0), frame=f)
        set_bone(arm_obj, "shin_R", (-8.0, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "thigh_L", (-6.0, 0.0, 4.0), frame=f)
        set_bone(arm_obj, "shin_L", (-6.0, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_1", (-5.0 - 4.0 * br, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_2", (-6.0 - 6.0 * w1, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_3", (-6.0 - 8.0 * w2, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "tabard_f", (4.0 + 2.0 * br, 0.0, 0.0), frame=f)
    cursor += n + 2

    # 2. RUN (16 frames, cyclic): smooth, athletic, unmistakable 16-frame heroic run!
    n = 16
    clips["run"] = (cursor, n)
    for i in range(n):
        f = cursor + i
        t = (i / n) * math.tau
        # Right leg swings forward (+X) on sin(t) > 0, Left leg 180 deg opposite
        sR = math.sin(t)
        cR = math.cos(t)
        sL = -sR
        cL = -cR

        # Smooth double-frequency vertical stride bob (lowest at foot plant, highest at passing)
        # Note: pelvis bone points +Z, so bone-local +Y is world +Z (up)!
        bounce = -0.055 + 0.08 * abs(math.cos(t))
        hip_yaw = 14.0 * sR
        chest_yaw = -20.0 * sR
        chest_lean = -15.0 - 3.0 * abs(sR)  # negative X leans chest forward (-Y)!

        # Natural leg swing & knee bend: thigh +X = forward, shin -X = bend knee backward!
        thigh_R = 46.0 * sR + 6.0
        knee_R = -max(6.0, 62.0 * max(0.0, cR) + 18.0 * max(0.0, -sR))
        foot_R = 14.0 * sR

        thigh_L = 46.0 * sL + 6.0
        knee_L = -max(6.0, 62.0 * max(0.0, cL) + 18.0 * max(0.0, -sL))
        foot_L = 14.0 * sL

        # Counter-swinging arms (sword arm swings forward when LEFT leg leads!)
        arm_R = -38.0 * sR - 6.0
        fore_R = 14.0 + 18.0 * max(0.0, -sR)
        arm_L = 24.0 * sR + 14.0
        fore_L = 12.0 + 10.0 * max(0.0, sR)

        # Flowing cape lifts backward (-X) in a trailing sinusoidal wave
        cape1 = -22.0 - 8.0 * math.sin(t * 2.0)
        cape2 = -16.0 - 11.0 * math.sin(t * 2.0 - 1.1)
        cape3 = -12.0 - 14.0 * math.sin(t * 2.0 - 2.2)

        reset_pose(arm_obj)
        set_bone(arm_obj, "pelvis", (-4.0, hip_yaw, 3.0 * sR), loc=(0.0, bounce, 0.0), frame=f)
        set_bone(arm_obj, "chest", (chest_lean, chest_yaw, -3.5 * sR), frame=f)
        set_bone(arm_obj, "head", (11.0, -0.55 * chest_yaw, 0.0), frame=f)
        set_bone(arm_obj, "thigh_R", (thigh_R, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "shin_R", (knee_R, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "foot_R", (foot_R, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "thigh_L", (thigh_L, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "shin_L", (knee_L, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "foot_L", (foot_L, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "upper_arm_R", (arm_R, 0.0, -10.0), frame=f)
        set_bone(arm_obj, "forearm_R", (fore_R, 0.0, 8.0), frame=f)
        set_bone(arm_obj, "upper_arm_L", (arm_L, 0.0, 10.0), frame=f)
        set_bone(arm_obj, "forearm_L", (fore_L, 0.0, -26.0), frame=f)
        set_bone(arm_obj, "cape_1", (cape1, 0.0, -5.0 * sR), frame=f)
        set_bone(arm_obj, "cape_2", (cape2, 0.0, -7.0 * math.sin(t - 0.6)), frame=f)
        set_bone(arm_obj, "cape_3", (cape3, 0.0, -9.0 * math.sin(t - 1.2)), frame=f)
        set_bone(arm_obj, "tabard_f", (16.0 + 12.0 * abs(sR), 0.0, 0.0), frame=f)
    cursor += n + 2

    # 3. GUARD IDLE (8 frames, cyclic): Shield Wall raised squarely across front, braced stance
    n = 8
    clips["guard"] = (cursor, n)
    for i in range(n):
        f = cursor + i
        t = (i / n) * math.tau
        br = math.sin(t)
        reset_pose(arm_obj)
        set_bone(arm_obj, "pelvis", (-5.0, 16.0, 0.0), loc=(0.0, -0.07 + 0.015 * br, 0.0), frame=f)
        set_bone(arm_obj, "chest", (-10.0 - 2.0 * br, 16.0, 0.0), frame=f)
        set_bone(arm_obj, "head", (8.0, -26.0, 0.0), frame=f)
        # Left arm raises kite shield directly in front of torso!
        set_bone(arm_obj, "upper_arm_L", (34.0, 0.0, 26.0), frame=f)
        set_bone(arm_obj, "forearm_L", (16.0, 0.0, -48.0), frame=f)
        # Right arm holds sword ready & poised behind shield
        set_bone(arm_obj, "upper_arm_R", (-18.0 - 3.0 * br, 0.0, -16.0), frame=f)
        set_bone(arm_obj, "forearm_R", (22.0, 0.0, 16.0), frame=f)
        set_bone(arm_obj, "thigh_R", (22.0, 0.0, -6.0), frame=f)
        set_bone(arm_obj, "shin_R", (-26.0, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "thigh_L", (-14.0, 0.0, 6.0), frame=f)
        set_bone(arm_obj, "shin_L", (-18.0, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_1", (-10.0 - 4.0 * br, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_2", (-8.0 - 5.0 * math.sin(t - 0.9), 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_3", (-6.0 - 6.0 * math.sin(t - 1.8), 0.0, 0.0), frame=f)
    cursor += n + 2

    # 4. GUARD WALK (12 frames, cyclic): Heavy advancing shield-wall march with strong boot steps!
    n = 12
    clips["guard_walk"] = (cursor, n)
    for i in range(n):
        f = cursor + i
        t = (i / n) * math.tau
        sR = math.sin(t)
        cR = math.cos(t)
        sL = -sR
        cL = -cR
        bounce = -0.075 + 0.055 * abs(math.cos(t))
        thigh_R = 34.0 * sR + 10.0
        knee_R = -max(14.0, 48.0 * max(0.0, cR) + 16.0)
        thigh_L = 34.0 * sL + 10.0
        knee_L = -max(14.0, 48.0 * max(0.0, cL) + 16.0)
        reset_pose(arm_obj)
        set_bone(arm_obj, "pelvis", (-6.0, 14.0 + 6.0 * sR, 4.0 * sR), loc=(0.0, bounce, 0.0), frame=f)
        set_bone(arm_obj, "chest", (-12.0, 16.0 - 4.0 * sR, -3.0 * sR), frame=f)
        set_bone(arm_obj, "head", (10.0, -24.0, 0.0), frame=f)
        set_bone(arm_obj, "upper_arm_L", (36.0 + 4.0 * sR, 0.0, 28.0), frame=f)
        set_bone(arm_obj, "forearm_L", (16.0, 0.0, -50.0), frame=f)
        set_bone(arm_obj, "upper_arm_R", (-18.0 - 12.0 * sR, 0.0, -14.0), frame=f)
        set_bone(arm_obj, "forearm_R", (22.0, 0.0, 14.0), frame=f)
        set_bone(arm_obj, "thigh_R", (thigh_R, 0.0, -4.0), frame=f)
        set_bone(arm_obj, "shin_R", (knee_R, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "foot_R", (10.0 * sR, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "thigh_L", (thigh_L, 0.0, 4.0), frame=f)
        set_bone(arm_obj, "shin_L", (knee_L, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "foot_L", (10.0 * sL, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_1", (-16.0 - 5.0 * abs(sR), 0.0, -4.0 * sR), frame=f)
        set_bone(arm_obj, "cape_2", (-12.0 - 7.0 * math.sin(t * 2.0 - 1.0), 0.0, -6.0 * sR), frame=f)
        set_bone(arm_obj, "cape_3", (-10.0 - 9.0 * math.sin(t * 2.0 - 2.0), 0.0, -8.0 * sR), frame=f)
        set_bone(arm_obj, "tabard_f", (12.0 + 8.0 * abs(sR), 0.0, 0.0), frame=f)
    cursor += n + 2

    # 5. ATTACK (10 frames): coil wind-up (0-2) -> explosive wide cleave slash (3-5) -> recovery (6-9)
    n = 10
    clips["attack"] = (cursor, n)
    atk_keys = [
        # (chest_yaw, chest_lean, armR_x, armR_z, foreR_x, foreR_z, armL_z, pelvis_y, cape_x)
        (-28.0,  -4.0,  70.0, -34.0,  26.0,  18.0,  16.0, -0.02, -12.0),  # 0 wind-up start
        (-46.0,   4.0, 112.0, -46.0,  22.0,  24.0,  22.0, -0.04, -10.0),  # 1 peak coil overhead-right
        (-42.0,  -2.0, 102.0, -40.0,  18.0,  20.0,  20.0, -0.05, -16.0),  # 2 anticipation hold
        ( -2.0, -16.0,  34.0,  12.0,  10.0,  -6.0,  10.0, -0.07, -26.0),  # 3 fast slash mid-arc
        ( 44.0, -22.0, -30.0,  58.0,   6.0, -28.0,  -6.0, -0.08, -32.0),  # 4 full impact cleave!
        ( 54.0, -20.0, -44.0,  64.0,  10.0, -34.0, -10.0, -0.07, -30.0),  # 5 follow-through max
        ( 42.0, -16.0, -36.0,  50.0,  14.0, -22.0,  -4.0, -0.05, -24.0),  # 6 settle
        ( 24.0, -11.0, -24.0,  28.0,  14.0,  -6.0,   4.0, -0.03, -16.0),  # 7 recover
        (  8.0,  -6.0, -15.0,   6.0,  10.0,   5.0,   7.0, -0.01, -10.0),  # 8 recover
        ( -4.0,  -3.0, -10.0,  -6.0,   7.0,   9.0,   8.0,  0.00,  -6.0),  # 9 back to idle
    ]
    for i, (cy, cl, arx, arz, frx, frz, alz, py, cx) in enumerate(atk_keys):
        f = cursor + i
        reset_pose(arm_obj)
        fwd_shift = 0.08 if 3 <= i <= 6 else 0.0  # bone local +Z is world -Y (forward!)
        set_bone(arm_obj, "pelvis", (-4.0, cy * 0.45, 0.0), loc=(0.0, py, fwd_shift), frame=f)
        set_bone(arm_obj, "chest", (cl, cy, 0.0), frame=f)
        set_bone(arm_obj, "head", (-cl * 0.55, -cy * 0.65, 0.0), frame=f)
        set_bone(arm_obj, "upper_arm_R", (arx, 0.0, arz), frame=f)
        set_bone(arm_obj, "forearm_R", (frx, 0.0, frz), frame=f)
        set_bone(arm_obj, "upper_arm_L", (16.0, 0.0, alz), frame=f)
        set_bone(arm_obj, "forearm_L", (12.0, 0.0, -28.0), frame=f)
        set_bone(arm_obj, "thigh_R", (26.0 if i >= 3 else -10.0, 0.0, -6.0), frame=f)
        set_bone(arm_obj, "shin_R", (-28.0 if i >= 3 else -10.0, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "thigh_L", (-20.0 if i >= 3 else 12.0, 0.0, 6.0), frame=f)
        set_bone(arm_obj, "shin_L", (-14.0, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_1", (cx, 0.0, -cy * 0.2), frame=f)
        set_bone(arm_obj, "cape_2", (cx * 0.8, 0.0, -cy * 0.3), frame=f)
        set_bone(arm_obj, "cape_3", (cx * 0.6, 0.0, -cy * 0.4), frame=f)
    cursor += n + 2

    # 6. HIT (4 frames): knockback recoil
    n = 4
    clips["hit"] = (cursor, n)
    for i, k in enumerate([0.65, 1.0, 0.55, 0.15]):
        f = cursor + i
        reset_pose(arm_obj)
        set_bone(arm_obj, "pelvis", (12.0 * k, 0.0, 0.0), loc=(0.0, -0.04 * k, -0.09 * k), frame=f)
        set_bone(arm_obj, "chest", (22.0 * k, -14.0 * k, 0.0), frame=f)
        set_bone(arm_obj, "head", (14.0 * k, 10.0 * k, 0.0), frame=f)
        set_bone(arm_obj, "upper_arm_R", (-24.0 * k, 0.0, -24.0 * k), frame=f)
        set_bone(arm_obj, "forearm_R", (18.0 * k, 0.0, 12.0), frame=f)
        set_bone(arm_obj, "upper_arm_L", (28.0 * k, 0.0, 20.0 * k), frame=f)
        set_bone(arm_obj, "forearm_L", (16.0, 0.0, -40.0), frame=f)
        set_bone(arm_obj, "cape_1", (6.0 * k, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_2", (-10.0 * k, 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_3", (-16.0 * k, 0.0, 0.0), frame=f)
    cursor += n + 2

    # 7. VICTORY (10 frames): sword raised triumphantly skyward + billowing cape
    n = 10
    clips["victory"] = (cursor, n)
    for i in range(n):
        f = cursor + i
        t = (i / n) * math.tau
        rk = min(1.0, i / 3.0)
        reset_pose(arm_obj)
        set_bone(arm_obj, "pelvis", (4.0 * rk, -6.0 * rk, 0.0), loc=(0.0, 0.025 * math.sin(t), 0.0), frame=f)
        set_bone(arm_obj, "chest", (7.0 * rk, -10.0 * rk, 0.0), frame=f)
        set_bone(arm_obj, "head", (8.0 * rk, 8.0 * rk, 0.0), frame=f)
        set_bone(arm_obj, "upper_arm_R", (135.0 * rk + 4.0 * math.sin(t), 0.0, -14.0 * rk), frame=f)
        set_bone(arm_obj, "forearm_R", (10.0 * rk, 0.0, 8.0), frame=f)
        set_bone(arm_obj, "upper_arm_L", (12.0, 0.0, 12.0), frame=f)
        set_bone(arm_obj, "forearm_L", (10.0, 0.0, -22.0), frame=f)
        set_bone(arm_obj, "cape_1", (-14.0 - 5.0 * math.sin(t), 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_2", (-12.0 - 8.0 * math.sin(t - 1.0), 0.0, 0.0), frame=f)
        set_bone(arm_obj, "cape_3", (-10.0 - 11.0 * math.sin(t - 2.0), 0.0, 0.0), frame=f)
    cursor += n + 2

    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = cursor
    return clips


def apply_slot_id_materials():
    """
    Swaps every Paladin mesh to its exact flat unlit Slot-ID Emission color and disables
    ink outline modifiers so Blender renders a 100% pixel-exact 5-slot customization mask:
      - Helmet metal  (255,   0,   0) | Helmet trim (255, 128,   0)
      - Chest metal   (  0, 255,   0) | Chest cloth (  0,   0, 255) | Chest trim (128, 255, 0)
      - Gloves/gauntlets (0, 255, 255) — completely independent!
      - Boots/greaves    (255, 255, 0) — completely independent!
      - Weapon blade     (255, 0, 255) — completely independent!
      - Untouched        (32, 32, 32)  — face skin, leather belt/grip, dark leggings
    """
    sm = {
        "helm_metal": studio.make_flat_slot_material("SlotHelmMetal", (255, 0, 0)),
        "helm_trim": studio.make_flat_slot_material("SlotHelmTrim", (255, 128, 0)),
        "chest_metal": studio.make_flat_slot_material("SlotChestMetal", (0, 255, 0)),
        "chest_cloth": studio.make_flat_slot_material("SlotChestCloth", (0, 0, 255)),
        "chest_trim": studio.make_flat_slot_material("SlotChestTrim", (128, 255, 0)),
        "gloves": studio.make_flat_slot_material("SlotGloves", (0, 255, 255)),
        "boots": studio.make_flat_slot_material("SlotBoots", (255, 255, 0)),
        "weapon": studio.make_flat_slot_material("SlotWeapon", (255, 0, 255)),
        "untouched": studio.make_flat_slot_material("SlotUntouched", (32, 32, 32)),
    }

    def slot_for_name(n: str):
        if n in ("HelmDome", "HelmBack", "HelmCheekR", "HelmCheekL", "HelmChin"):
            return sm["helm_metal"]
        if n in ("HelmBrow", "HelmNose", "HelmWingR", "HelmWingL", "HelmCrest"):
            return sm["helm_trim"]
        if n in ("Breastplate", "Waist", "Tasset_R", "Tasset_L", "Pauldron_R", "Pauldron_L"):
            return sm["chest_metal"]
        if n in ("ChestTabard", "TabardFront", "UpperArm_R", "UpperArm_L", "PaladinShield_Face"):
            return sm["chest_cloth"]
        if n in (
            "Gorget", "Buckle", "ChestEmblem", "ChestEmblemH", "TabardTrim",
            "PauldronTrim_R", "PauldronTrim_L",
            "PaladinShield_Rim", "PaladinShield_CrossV", "PaladinShield_CrossH", "PaladinShield_Boss",
        ):
            return sm["chest_trim"]
        if n in ("Forearm_R", "Forearm_L", "Fist_R", "Fist_L"):
            return sm["gloves"]
        if n in ("Knee_R", "Knee_L", "Greave_R", "Greave_L", "GreaveRim_R", "GreaveRim_L", "Boot_R", "Boot_L"):
            return sm["boots"]
        if n in ("PaladinSword_Blade", "PaladinSword_Guard", "PaladinSword_Pommel"):
            return sm["weapon"]
        return sm["untouched"]

    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        # Disable inverted-hull ink solidify so mask covers exact interior pixels
        for mod in obj.modifiers:
            if mod.type == "SOLIDIFY":
                mod.show_render = False
        if obj.name == "PaladinCape":
            # Cape slot 0 = cloth, slot 1 = gold hem trim
            obj.data.materials[0] = sm["chest_cloth"]
            if len(obj.data.materials) > 1:
                obj.data.materials[1] = sm["chest_trim"]
        else:
            mat = slot_for_name(obj.name)
            for idx in range(len(obj.data.materials)):
                obj.data.materials[idx] = mat


def main():
    t0 = time.time()
    masks_only = "--masks-only" in sys.argv
    studio.clear_scene()
    # Slightly tighter ortho_scale (2.48) so the Paladin stands tall & crisp with feet near bottom
    studio.setup_studio(render_size=256, ortho_scale=2.48, focus_z=0.98)
    root_empty, arm_obj = build_paladin_rig()
    clips = bake_all_animations(arm_obj)

    out_dir = os.path.join(REPO_ROOT, "src", "assets", "iso", "heroes")
    tmp_dir = os.path.join(REPO_ROOT, "scripts", "render3d", "_tmp")
    os.makedirs(out_dir, exist_ok=True)

    strips = {}
    if not masks_only:
        for clip_name, (f_start, f_count) in clips.items():
            c0 = time.time()
            out_path = os.path.join(out_dir, f"paladin_3d_{clip_name}.png")
            print(f"[render3d] Rendering paladin_3d_{clip_name} ({f_count} frames x 8 dirs)...")
            strips[clip_name] = studio.render_clip_strip(
                root_empty, f_start, f_count, out_path, tmp_dir, final_size=128
            )
            print(f"[render3d] Saved {out_path} in {time.time() - c0:.1f}s")

        terrain_tile = os.path.join(REPO_ROOT, "src", "assets", "iso", "plains", "floor_0.png")
        qa_path = os.path.join(
            os.environ.get(
                "QA_OUT_DIR",
                r"C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch",
            ),
            "qa_paladin_3d_8dir.png",
        )
        studio.build_terrain_qa_sheet(strips, terrain_tile, qa_path, cell_size=128)
        print(f"[render3d] QA sheet written to {qa_path}")

    # Render exact 5-slot equipment ID masks (Helmet, Chest, Gloves, Boots, Weapon)
    apply_slot_id_materials()
    for clip_name, (f_start, f_count) in clips.items():
        c0 = time.time()
        mask_path = os.path.join(out_dir, f"paladin_3d_{clip_name}_mask.png")
        print(f"[render3d] Rendering mask paladin_3d_{clip_name}_mask ({f_count}f x 8 dirs)...")
        studio.render_mask_strip(root_empty, f_start, f_count, mask_path, tmp_dir, final_size=128)
        print(f"[render3d] Saved {mask_path} in {time.time() - c0:.1f}s")

    print(f"[render3d] Total RTX 4090 render time: {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
