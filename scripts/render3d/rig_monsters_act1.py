"""
RTX 4090 3D-to-2D Pre-Render Script: Act 1 Monsters & First Boss (8 Directions x idle + run).

Renders 7 creatures in Vibrant 16-bit Heroic Fantasy cel-shaded + crisp dark-ink style:
  1. slime         (8x8 idle, 8x12 hop-run)      - 128x128
  2. goblin        (8x8 idle, 8x12 run)          - 128x128
  3. goblin_archer (8x8 idle, 8x12 run)          - 128x128
  4. bat           (8x8 idle, 8x12 fly-run)      - 128x128
  5. demon         (8x8 idle, 8x12 run)          - 128x128 (Fiery Imp)
  6. spider        (8x8 idle, 8x12 scuttle-run)  - 128x128 (8-legged articulated!)
  7. boss_demon    (8x10 idle, 8x14 heavy-run)   - 192x192 (Colossal Demon Lord!)

Run headless via Blender:
  blender --background --python scripts/render3d/rig_monsters_act1.py
"""

import math
import os
import sys
import time
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import iso_studio as studio


# --- Shared Rig & Mesh Primitives ---

def link_obj(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def set_smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def attach_to_bone(obj, arm_obj, bone_name: str, ink_mat=None, outline_thick: float = 0.015):
    bpy.context.view_layer.update()
    bone = arm_obj.data.bones[bone_name]
    bone_tail_mat = bone.matrix_local @ Matrix.Translation((0.0, bone.length, 0.0))
    obj.parent = arm_obj
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    obj.matrix_parent_inverse = (arm_obj.matrix_world @ bone_tail_mat).inverted()
    if ink_mat is not None:
        studio.add_ink_outline(obj, ink_mat, thickness=outline_thick)
    return obj


def make_sphere(name, rxyz, loc, mat, rot=(0, 0, 0), segs=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = rxyz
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


def make_box(name, sxyz, loc, mat, rot=(0, 0, 0), bevel_w=0.025, taper_top=1.0, taper_bot=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = sxyz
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


def make_cone(name, r_bot, r_top, depth, loc, mat, rot=(0, 0, 0), segs=12, bevel=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=depth)
    if bevel and min(r_bot, r_top) > 0.015:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r_bot, r_top) * 0.22, segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def new_armature(name):
    root = link_obj(bpy.data.objects.new(f"{name}_Root", None))
    arm_data = bpy.data.armatures.new(f"{name}_Arm")
    arm_obj = link_obj(bpy.data.objects.new(f"{name}_Arm", arm_data))
    arm_obj.parent = root
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    return root, arm_obj, arm_data.edit_bones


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


def finish_armature(arm_obj):
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"


def reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def key_bone(arm_obj, name, rot_deg=(0, 0, 0), loc=None, scale=None, frame=1):
    pb = arm_obj.pose.bones[name]
    pb.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    if loc is not None:
        pb.location = loc
        pb.keyframe_insert(data_path="location", frame=frame)
    if scale is not None:
        pb.scale = scale
        pb.keyframe_insert(data_path="scale", frame=frame)


# ============================================================================
# 1. SLIME (Vibrant emerald jelly blob with squash-stretch hop + glowing eyes)
# ============================================================================
def build_slime():
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.2, focus_z=0.55)
    ink = studio.make_ink_outline_material()
    m_slime = studio.make_toon_material(
        "SlimeGreen", (0.10, 0.44, 0.16), (0.22, 0.74, 0.28), (0.44, 0.94, 0.42),
        spec_rgb=(0.86, 1.00, 0.84), spec_thresh=0.78, roughness=0.18
    )
    m_core = studio.make_toon_material("SlimeCore", (0.06, 0.30, 0.12), (0.12, 0.50, 0.18), (0.18, 0.64, 0.24))
    m_eye = studio.make_toon_material("SlimeEye", (0.04, 0.04, 0.06), (0.08, 0.08, 0.12), (0.14, 0.14, 0.18))
    m_glint = studio.make_toon_material("SlimeGlint", (0.95, 1.0, 0.9), (1.0, 1.0, 0.95), (1.0, 1.0, 1.0))

    root, arm, eb = new_armature("Slime")
    add_aligned_bone(eb, "body", (0, 0, 0.02), (0, 0, 0.82))
    finish_armature(arm)

    # Sculpted domed jelly blob with flat bottom skirt
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)
    for v in bm.verts:
        z = v.co.z
        if z < -0.18:
            # Flatten bottom skirt gently onto ground
            v.co.z = -0.18 + (z + 0.18) * 0.2
            v.co.x *= 1.12
            v.co.y *= 1.12
        # Slight pear dome taper near top
        taper = 1.0 - max(0.0, z) * 0.18
        v.co.x *= 0.62 * taper
        v.co.y *= 0.60 * taper
        v.co.z = (v.co.z + 0.34) * 0.68
    mesh = bpy.data.meshes.new("SlimeBody")
    bm.to_mesh(mesh)
    bm.free()
    body = link_obj(bpy.data.objects.new("SlimeBody", mesh))
    body.data.materials.append(m_slime)
    set_smooth(body)
    attach_to_bone(body, arm, "body", ink, 0.020)

    # Cute side jelly droplets & brow ridges
    for sx in (-1, 1):
        eye = make_sphere(f"Eye_{sx}", (0.085, 0.06, 0.10), (sx * 0.19, -0.52, 0.42), m_eye)
        glint = make_sphere(f"Glint_{sx}", (0.032, 0.028, 0.036), (sx * 0.16, -0.57, 0.46), m_glint)
        drop = make_sphere(f"Drop_{sx}", (0.14, 0.13, 0.11), (sx * 0.52, 0.12, 0.14), m_slime)
        attach_to_bone(eye, arm, "body", None)
        attach_to_bone(glint, arm, "body", None)
        attach_to_bone(drop, arm, "body", ink, 0.014)
    crown = make_sphere("CrownBubble", (0.16, 0.15, 0.12), (-0.12, -0.10, 0.78), m_core)
    attach_to_bone(crown, arm, "body", None)

    clips = {}
    c = 1
    # IDLE (8f): lively jelly jiggle breathing
    clips["idle"] = (c, 8)
    for i in range(8):
        t = (i / 8) * math.tau
        s = math.sin(t)
        reset_pose(arm)
        key_bone(arm, "body", (3.0 * s, 0, 0), loc=(0, 0, 0), scale=(1.0 + 0.09 * s, 1.0 - 0.10 * s, 1.0 + 0.09 * s), frame=c + i)
    c += 10

    # RUN (12f): unmistakable bouncy jelly hop (anticipation squash -> airborne stretch -> apex -> splat!)
    clips["run"] = (c, 12)
    hop_keys = [
        # (lift_y_bone, sxz, sy, lean_x)
        (0.00, 1.22, 0.72, -10),  # 0 deep crouch squash
        (0.06, 1.05, 0.95, -14),  # 1 launch push
        (0.32, 0.80, 1.28, -16),  # 2 rising vertical stretch!
        (0.56, 0.86, 1.18, -8),   # 3 near apex
        (0.66, 0.98, 1.04, 0),    # 4 high apex hang!
        (0.62, 1.04, 0.96, 6),    # 5 begin descend
        (0.46, 0.92, 1.12, 12),   # 6 falling stretch
        (0.20, 0.84, 1.22, 14),   # 7 about to land
        (0.00, 1.28, 0.66, 4),    # 8 heavy jelly splat!
        (0.00, 1.18, 0.78, -2),   # 9 rebound wobble
        (0.00, 0.96, 1.06, -4),   # 10 settle stretch
        (0.00, 1.08, 0.90, -6),   # 11 coil into next hop
    ]
    for i, (lift, sxz, sy, lx) in enumerate(hop_keys):
        reset_pose(arm)
        key_bone(arm, "body", (lx, 0, 0), loc=(0, lift, 0), scale=(sxz, sy, sxz), frame=c + i)
    c += 14
    bpy.context.scene.frame_end = c
    return root, clips, 128


# ============================================================================
# 2 & 3 & 5. HUMANOID MONSTER FACTORY (Goblin, Goblin Archer, Fiery Imp)
# ============================================================================
def build_small_humanoid(kind: str):
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.25, focus_z=0.78)
    ink = studio.make_ink_outline_material()

    if kind == "demon":
        m_skin = studio.make_toon_material("ImpSkin", (0.50, 0.09, 0.08), (0.82, 0.18, 0.14), (0.98, 0.36, 0.24))
        m_cloth = studio.make_toon_material("ImpArmor", (0.16, 0.12, 0.18), (0.28, 0.22, 0.32), (0.44, 0.36, 0.48))
        m_accent = studio.make_toon_material("ImpHorn", (0.72, 0.56, 0.28), (0.94, 0.78, 0.42), (1.0, 0.94, 0.68))
        m_eye = studio.make_toon_material("ImpEye", (0.95, 0.60, 0.05), (1.0, 0.85, 0.15), (1.0, 0.98, 0.65))
        m_metal = studio.make_toon_material("ImpSteel", (0.32, 0.34, 0.42), (0.58, 0.62, 0.72), (0.86, 0.90, 0.98), spec_rgb=(1, 1, 1), spec_thresh=0.82)
    elif kind == "goblin_archer":
        m_skin = studio.make_toon_material("GobSkin", (0.20, 0.42, 0.12), (0.38, 0.68, 0.22), (0.58, 0.86, 0.34))
        m_cloth = studio.make_toon_material("GobHood", (0.22, 0.32, 0.12), (0.36, 0.50, 0.20), (0.52, 0.68, 0.30))
        m_accent = studio.make_toon_material("GobWood", (0.30, 0.18, 0.08), (0.52, 0.32, 0.14), (0.72, 0.48, 0.24))
        m_eye = studio.make_toon_material("GobEye", (0.85, 0.35, 0.08), (1.0, 0.62, 0.14), (1.0, 0.88, 0.36))
        m_metal = studio.make_toon_material("GobFeather", (0.76, 0.24, 0.16), (0.94, 0.36, 0.22), (1.0, 0.56, 0.38))
    else:  # goblin
        m_skin = studio.make_toon_material("GobSkin", (0.22, 0.44, 0.12), (0.40, 0.72, 0.22), (0.60, 0.88, 0.34))
        m_cloth = studio.make_toon_material("GobLeather", (0.28, 0.16, 0.08), (0.48, 0.28, 0.14), (0.66, 0.42, 0.22))
        m_accent = studio.make_toon_material("GobWood", (0.32, 0.20, 0.10), (0.54, 0.36, 0.18), (0.74, 0.52, 0.28))
        m_eye = studio.make_toon_material("GobEye", (0.88, 0.22, 0.08), (1.0, 0.45, 0.12), (1.0, 0.78, 0.26))
        m_metal = studio.make_toon_material("GobSteel", (0.36, 0.38, 0.44), (0.62, 0.65, 0.72), (0.86, 0.88, 0.94), spec_rgb=(1, 1, 1), spec_thresh=0.84)

    root, arm, eb = new_armature(kind)
    add_aligned_bone(eb, "pelvis", (0, 0, 0.54), (0, 0, 0.68))
    add_aligned_bone(eb, "chest", (0, 0, 0.68), (0, 0, 1.04), "pelvis", True)
    add_aligned_bone(eb, "head", (0, 0, 1.04), (0, 0, 1.44), "chest", True)
    add_aligned_bone(eb, "arm_R", (-0.28, 0, 0.98), (-0.36, -0.06, 0.68), "chest")
    add_aligned_bone(eb, "arm_L", (0.28, 0, 0.98), (0.36, -0.06, 0.68), "chest")
    add_aligned_bone(eb, "thigh_R", (-0.14, 0, 0.54), (-0.15, 0, 0.28), "pelvis")
    add_aligned_bone(eb, "shin_R", (-0.15, 0, 0.28), (-0.15, -0.04, 0.05), "thigh_R", True)
    add_aligned_bone(eb, "thigh_L", (0.14, 0, 0.54), (0.15, 0, 0.28), "pelvis")
    add_aligned_bone(eb, "shin_L", (0.15, 0, 0.28), (0.15, -0.04, 0.05), "thigh_L", True)
    if kind == "demon":
        add_aligned_bone(eb, "tail", (0, 0.18, 0.58), (0, 0.54, 0.74), "pelvis")
    finish_armature(arm)

    # Torso & Pelvis
    attach_to_bone(make_box("Pelvis", (0.36, 0.26, 0.18), (0, 0, 0.58), m_cloth, bevel_w=0.03), arm, "pelvis", ink, 0.015)
    attach_to_bone(make_box("Torso", (0.42, 0.30, 0.38), (0, 0, 0.86), m_cloth, bevel_w=0.05, taper_top=1.12, taper_bot=0.86), arm, "chest", ink, 0.015)
    attach_to_bone(make_box("Belt", (0.42, 0.30, 0.08), (0, 0, 0.64), m_accent, bevel_w=0.015), arm, "pelvis", ink, 0.012)

    # Expressive Head
    head = make_sphere("Head", (0.24, 0.23, 0.22), (0, -0.03, 1.24), m_skin)
    attach_to_bone(head, arm, "head", ink, 0.015)
    for sx in (-1, 1):
        eye = make_sphere(f"Eye_{sx}", (0.055, 0.04, 0.048), (sx * 0.10, -0.22, 1.26), m_eye)
        attach_to_bone(eye, arm, "head", None)
    if kind == "demon":
        # Curved upward demon horns + pointed ears + barbed tail
        for sx in (-1, 1):
            horn = make_cone(f"Horn_{sx}", 0.065, 0.015, 0.32, (sx * 0.16, 0.02, 1.48), m_accent, rot=(math.radians(-18), math.radians(sx * 24), 0))
            attach_to_bone(horn, arm, "head", ink, 0.013)
            wing = make_box(f"ImpWing_{sx}", (0.34, 0.04, 0.26), (sx * 0.26, 0.20, 0.98), m_skin, rot=(math.radians(15), math.radians(-sx * 20), math.radians(sx * 28)), bevel_w=0.01, taper_top=1.2, taper_bot=0.6)
            attach_to_bone(wing, arm, "chest", ink, 0.012)
        tail_s = make_cone("Tail", 0.05, 0.025, 0.42, (0, 0.34, 0.64), m_skin, rot=(math.radians(-65), 0, 0))
        tail_tip = make_cone("TailTip", 0.08, 0.01, 0.16, (0, 0.54, 0.75), m_accent, rot=(math.radians(-55), 0, 0))
        attach_to_bone(tail_s, arm, "tail", ink, 0.012)
        attach_to_bone(tail_tip, arm, "tail", ink, 0.012)
    else:
        # Iconic long pointy goblin ears + hooked goblin nose!
        for sx in (-1, 1):
            ear = make_cone(f"Ear_{sx}", 0.068, 0.012, 0.34, (sx * 0.30, 0.02, 1.24), m_skin, rot=(0, math.radians(-sx * 76), math.radians(sx * 16)))
            attach_to_bone(ear, arm, "head", ink, 0.013)
        nose = make_cone("Nose", 0.055, 0.015, 0.16, (0, -0.26, 1.19), m_skin, rot=(math.radians(102), 0, 0))
        attach_to_bone(nose, arm, "head", ink, 0.012)
        if kind == "goblin_archer":
            # Ranger hood + arrow quiver on back!
            hood = make_sphere("Hood", (0.265, 0.27, 0.25), (0, 0.03, 1.28), m_cloth)
            hood_tail = make_cone("HoodTail", 0.13, 0.02, 0.28, (0, 0.24, 1.26), m_cloth, rot=(math.radians(72), 0, 0))
            attach_to_bone(hood, arm, "head", ink, 0.014)
            attach_to_bone(hood_tail, arm, "head", ink, 0.013)
            quiver = make_cone("Quiver", 0.075, 0.09, 0.36, (0.14, 0.22, 0.90), m_accent, rot=(math.radians(12), math.radians(-18), 0))
            fletch = make_cone("Arrows", 0.07, 0.09, 0.12, (0.19, 0.24, 1.10), m_metal, rot=(math.radians(12), math.radians(-18), 0))
            attach_to_bone(quiver, arm, "chest", ink, 0.012)
            attach_to_bone(fletch, arm, "chest", ink, 0.011)

    # Arms + Weapons
    for side, sx in (("R", -1.0), ("L", 1.0)):
        u = make_cone(f"Arm_{side}", 0.08, 0.09, 0.34, (sx * 0.31, -0.04, 0.84), m_skin, rot=(math.radians(14), math.radians(-sx * 16), 0))
        hand = make_sphere(f"Hand_{side}", (0.085, 0.085, 0.085), (sx * 0.36, -0.10, 0.66), m_skin)
        attach_to_bone(u, arm, f"arm_{side}", ink, 0.013)
        attach_to_bone(hand, arm, f"arm_{side}", ink, 0.012)

    if kind == "goblin_archer":
        # Curved wooden hunting bow held in Left hand (+X) + nocked arrow in Right hand!
        for part_i, (bz, by, br) in enumerate([(0.92, -0.22, -32), (0.68, -0.28, 0), (0.44, -0.22, 32)]):
            limb = make_box(f"Bow_{part_i}", (0.055, 0.06, 0.28), (0.38, by, bz), m_accent, rot=(math.radians(br), 0, 0), bevel_w=0.015)
            attach_to_bone(limb, arm, "arm_L", ink, 0.012)
        arrow = make_cone("ArrowHeld", 0.02, 0.02, 0.56, (-0.34, -0.28, 0.68), m_accent, rot=(math.radians(90), 0, 0), bevel=False)
        arrow_tip = make_cone("ArrowTip", 0.045, 0.008, 0.12, (-0.34, -0.58, 0.68), m_metal, rot=(math.radians(90), 0, 0), bevel=False)
        attach_to_bone(arrow, arm, "arm_R", ink, 0.010)
        attach_to_bone(arrow_tip, arm, "arm_R", ink, 0.010)
    elif kind == "demon":
        # Fiery Imp Trident/Pitchfork in Right hand!
        shaft = make_cone("TridentShaft", 0.032, 0.032, 0.92, (-0.38, -0.30, 0.72), m_cloth, rot=(math.radians(68), 0, 0), bevel=False)
        cross = make_box("TridentBar", (0.24, 0.05, 0.05), (-0.38, -0.72, 0.88), m_metal, rot=(math.radians(-22), 0, 0), bevel_w=0.01)
        for px in (-0.10, 0.0, 0.10):
            prong = make_cone(f"Prong_{px}", 0.032, 0.008, 0.24, (-0.38 + px, -0.82, 0.92), m_metal, rot=(math.radians(68), 0, 0), bevel=False)
            attach_to_bone(prong, arm, "arm_R", ink, 0.011)
        attach_to_bone(shaft, arm, "arm_R", ink, 0.012)
        attach_to_bone(cross, arm, "arm_R", ink, 0.012)
    else:
        # Goblin jagged iron cleaver/club + small wooden buckler!
        hilt = make_cone("CleaverHilt", 0.035, 0.035, 0.24, (-0.36, -0.16, 0.66), m_accent, rot=(math.radians(74), 0, 0))
        blade = make_box("CleaverBlade", (0.05, 0.52, 0.18), (-0.36, -0.46, 0.76), m_metal, rot=(math.radians(18), 0, 0), bevel_w=0.015, taper_top=1.1, taper_bot=0.7)
        buckler = make_cone("GobShield", 0.22, 0.22, 0.06, (0.42, -0.18, 0.70), m_accent, rot=(math.radians(82), 0, math.radians(-25)))
        attach_to_bone(hilt, arm, "arm_R", ink, 0.012)
        attach_to_bone(blade, arm, "arm_R", ink, 0.014)
        attach_to_bone(buckler, arm, "arm_L", ink, 0.014)

    # Legs & Feet
    for side, sx in (("R", -1.0), ("L", 1.0)):
        th = make_cone(f"Thigh_{side}", 0.085, 0.10, 0.28, (sx * 0.145, 0, 0.42), m_skin)
        sh = make_cone(f"Shin_{side}", 0.08, 0.085, 0.26, (sx * 0.15, -0.02, 0.18), m_cloth)
        ft = make_box(f"Foot_{side}", (0.14, 0.24, 0.10), (sx * 0.15, -0.06, 0.055), m_cloth, bevel_w=0.025)
        attach_to_bone(th, arm, f"thigh_{side}", ink, 0.013)
        attach_to_bone(sh, arm, f"shin_{side}", ink, 0.013)
        attach_to_bone(ft, arm, f"shin_{side}", ink, 0.013)

    clips = {}
    c = 1
    # IDLE (8f): crouched alert goblin/imp breathing
    clips["idle"] = (c, 8)
    for i in range(8):
        t = (i / 8) * math.tau
        br = math.sin(t)
        reset_pose(arm)
        key_bone(arm, "pelvis", (-8, 0, 0), loc=(0, -0.03 + 0.02 * br, 0), frame=c + i)
        key_bone(arm, "chest", (-12 - 4 * br, 0, 0), frame=c + i)
        key_bone(arm, "head", (14 + 3 * br, 5 * math.sin(t * 0.5), 0), frame=c + i)
        key_bone(arm, "arm_R", (-10 - 6 * br, 0, -10), frame=c + i)
        key_bone(arm, "arm_L", (18 + 5 * br, 0, 12), frame=c + i)
        key_bone(arm, "thigh_R", (14, 0, -6), frame=c + i)
        key_bone(arm, "shin_R", (-20, 0, 0), frame=c + i)
        key_bone(arm, "thigh_L", (-8, 0, 6), frame=c + i)
        key_bone(arm, "shin_L", (-14, 0, 0), frame=c + i)
        if kind == "demon":
            key_bone(arm, "tail", (10 * br, 16 * math.cos(t), 0), frame=c + i)
    c += 10

    # RUN (12f): snappy, feral crouched sprint!
    clips["run"] = (c, 12)
    for i in range(12):
        t = (i / 12) * math.tau
        sR, cR = math.sin(t), math.cos(t)
        sL, cL = -sR, -cR
        bounce = -0.05 + 0.075 * abs(cR)
        reset_pose(arm)
        key_bone(arm, "pelvis", (-10, 14 * sR, 5 * sR), loc=(0, bounce, 0), frame=c + i)
        key_bone(arm, "chest", (-20 - 4 * abs(sR), -18 * sR, -5 * sR), frame=c + i)
        key_bone(arm, "head", (22, 10 * sR, 0), frame=c + i)
        key_bone(arm, "thigh_R", (48 * sR + 8, 0, 0), frame=c + i)
        key_bone(arm, "shin_R", (-max(8, 60 * max(0, cR) + 16), 0, 0), frame=c + i)
        key_bone(arm, "thigh_L", (48 * sL + 8, 0, 0), frame=c + i)
        key_bone(arm, "shin_L", (-max(8, 60 * max(0, cL) + 16), 0, 0), frame=c + i)
        if kind == "goblin_archer":
            # Holds bow steady in front while sprinting!
            key_bone(arm, "arm_L", (34 + 8 * sR, 0, 16), frame=c + i)
            key_bone(arm, "arm_R", (-24 - 22 * sR, 0, -10), frame=c + i)
        else:
            key_bone(arm, "arm_R", (-42 * sR + 6, 0, -14), frame=c + i)
            key_bone(arm, "arm_L", (36 * sR + 14, 0, 14), frame=c + i)
        if kind == "demon":
            key_bone(arm, "tail", (-12 + 12 * math.sin(t * 2), 20 * sR, 0), frame=c + i)
    c += 14
    bpy.context.scene.frame_end = c
    return root, clips, 128


# ============================================================================
# 4. GIANT BAT (Dramatic wide crimson wings + full 12-frame flapping cycle!)
# ============================================================================
def build_bat():
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.55, focus_z=0.95)
    ink = studio.make_ink_outline_material()
    m_fur = studio.make_toon_material("BatFur", (0.20, 0.12, 0.28), (0.36, 0.22, 0.48), (0.54, 0.36, 0.68))
    m_wing = studio.make_toon_material("BatWing", (0.42, 0.10, 0.16), (0.72, 0.18, 0.26), (0.94, 0.34, 0.38))
    m_eye = studio.make_toon_material("BatEye", (0.95, 0.72, 0.10), (1.0, 0.90, 0.24), (1.0, 1.0, 0.75))
    m_fang = studio.make_toon_material("BatFang", (0.85, 0.85, 0.90), (0.98, 0.98, 1.0), (1.0, 1.0, 1.0))

    root, arm, eb = new_armature("Bat")
    add_aligned_bone(eb, "body", (0, 0, 0.88), (0, 0, 1.24))
    add_aligned_bone(eb, "wing_R1", (-0.16, 0.02, 1.06), (-0.64, 0.02, 1.12), "body")
    add_aligned_bone(eb, "wing_R2", (-0.64, 0.02, 1.12), (-1.12, 0.02, 1.02), "wing_R1", True)
    add_aligned_bone(eb, "wing_L1", (0.16, 0.02, 1.06), (0.64, 0.02, 1.12), "body")
    add_aligned_bone(eb, "wing_L2", (0.64, 0.02, 1.12), (1.12, 0.02, 1.02), "wing_L1", True)
    finish_armature(arm)

    attach_to_bone(make_sphere("BatBody", (0.24, 0.26, 0.28), (0, 0, 1.02), m_fur), arm, "body", ink, 0.016)
    for sx in (-1, 1):
        attach_to_bone(make_cone(f"Ear_{sx}", 0.08, 0.015, 0.26, (sx * 0.15, -0.02, 1.32), m_fur, rot=(0, math.radians(-sx * 18), 0)), arm, "body", ink, 0.014)
        attach_to_bone(make_sphere(f"Eye_{sx}", (0.055, 0.04, 0.055), (sx * 0.10, -0.22, 1.08), m_eye), arm, "body", None)
        attach_to_bone(make_cone(f"Fang_{sx}", 0.026, 0.005, 0.10, (sx * 0.06, -0.24, 0.94), m_fang, rot=(math.radians(170), 0, 0), bevel=False), arm, "body", None)
        # Inner & outer sculpted bat wing membranes
        w1 = make_box(f"WingIn_{sx}", (0.50, 0.045, 0.42), (sx * 0.42, 0.04, 1.04), m_wing, bevel_w=0.012, taper_top=1.1, taper_bot=0.75)
        w1_bone = make_cone(f"WingBone_{sx}", 0.036, 0.028, 0.52, (sx * 0.42, 0.02, 1.22), m_fur, rot=(0, math.radians(sx * 82), 0))
        w2 = make_box(f"WingOut_{sx}", (0.54, 0.04, 0.36), (sx * 0.88, 0.04, 1.04), m_wing, bevel_w=0.012, taper_top=0.85, taper_bot=0.55)
        attach_to_bone(w1, arm, f"wing_{'R' if sx < 0 else 'L'}1", ink, 0.014)
        attach_to_bone(w1_bone, arm, f"wing_{'R' if sx < 0 else 'L'}1", ink, 0.012)
        attach_to_bone(w2, arm, f"wing_{'R' if sx < 0 else 'L'}2", ink, 0.014)

    clips = {}
    c = 1
    for clip_name, n_frames, flap_amp, hover_amp, pitch in [("idle", 8, 34, 0.09, -8), ("run", 12, 52, 0.15, -24)]:
        clips[clip_name] = (c, n_frames)
        for i in range(n_frames):
            t = (i / n_frames) * math.tau
            fl = math.sin(t)
            fl2 = math.sin(t - 0.85)
            # Body rises on downstroke!
            hover = -hover_amp * math.cos(t)
            reset_pose(arm)
            key_bone(arm, "body", (pitch + 6 * fl, 0, 0), loc=(0, hover, 0), frame=c + i)
            # Wing bones point along +/-X, aligned +Z = -Y forward -> local X rotates up/down flap!
            key_bone(arm, "wing_R1", (flap_amp * fl, 0, -10 * math.cos(t)), frame=c + i)
            key_bone(arm, "wing_R2", (flap_amp * 0.65 * fl2, 0, 0), frame=c + i)
            key_bone(arm, "wing_L1", (-flap_amp * fl, 0, 10 * math.cos(t)), frame=c + i)
            key_bone(arm, "wing_L2", (-flap_amp * 0.65 * fl2, 0, 0), frame=c + i)
        c += n_frames + 2
    bpy.context.scene.frame_end = c
    return root, clips, 128


# ============================================================================
# 6. FOREST SPIDER (8 truly articulated scuttling legs + striped abdomen!)
# ============================================================================
def build_spider():
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.45, focus_z=0.52)
    ink = studio.make_ink_outline_material()
    m_shell = studio.make_toon_material("SpdShell", (0.14, 0.12, 0.24), (0.28, 0.22, 0.44), (0.46, 0.38, 0.64), spec_rgb=(0.75, 0.72, 0.92), spec_thresh=0.84)
    m_stripe = studio.make_toon_material("SpdStripe", (0.18, 0.52, 0.16), (0.36, 0.84, 0.28), (0.62, 0.98, 0.46))
    m_leg = studio.make_toon_material("SpdLeg", (0.12, 0.10, 0.18), (0.24, 0.20, 0.34), (0.38, 0.34, 0.50))
    m_eye = studio.make_toon_material("SpdEye", (0.85, 0.15, 0.15), (1.0, 0.32, 0.22), (1.0, 0.72, 0.52))

    root, arm, eb = new_armature("Spider")
    add_aligned_bone(eb, "body", (0, 0, 0.40), (0, 0, 0.76))
    # 8 legs (4 left, 4 right) fanned around the cephalothorax
    leg_angles_deg = [-50, -18, 16, 48]  # front to rear
    for side, sx in (("R", -1.0), ("L", 1.0)):
        for idx, ang_d in enumerate(leg_angles_deg):
            ang = math.radians(ang_d)
            hx, hy, hz = sx * 0.24, -0.10 + idx * 0.10, 0.44
            kx = hx + sx * 0.38 * math.cos(ang)
            ky = hy + 0.38 * math.sin(ang)
            kz = 0.66
            fx = hx + sx * 0.74 * math.cos(ang)
            fy = hy + 0.74 * math.sin(ang)
            fz = 0.04
            add_aligned_bone(eb, f"leg_{side}{idx}_u", (hx, hy, hz), (kx, ky, kz), "body")
            add_aligned_bone(eb, f"leg_{side}{idx}_l", (kx, ky, kz), (fx, fy, fz), f"leg_{side}{idx}_u", True)
    finish_armature(arm)

    # Cephalothorax + plump striped abdomen + 4 glowing red eyes + mandibles
    attach_to_bone(make_sphere("Thorax", (0.28, 0.28, 0.22), (0, -0.16, 0.44), m_shell), arm, "body", ink, 0.016)
    attach_to_bone(make_sphere("Abdomen", (0.38, 0.46, 0.34), (0, 0.34, 0.54), m_shell), arm, "body", ink, 0.018)
    attach_to_bone(make_box("Stripe1", (0.42, 0.12, 0.12), (0, 0.28, 0.80), m_stripe, bevel_w=0.03), arm, "body", None)
    attach_to_bone(make_box("Stripe2", (0.34, 0.10, 0.10), (0, 0.48, 0.76), m_stripe, bevel_w=0.03), arm, "body", None)
    for sx in (-1, 1):
        attach_to_bone(make_sphere(f"EyeBig_{sx}", (0.055, 0.045, 0.055), (sx * 0.10, -0.41, 0.49), m_eye), arm, "body", None)
        attach_to_bone(make_sphere(f"EyeSm_{sx}", (0.035, 0.035, 0.035), (sx * 0.18, -0.37, 0.47), m_eye), arm, "body", None)
        attach_to_bone(make_cone(f"Fang_{sx}", 0.05, 0.014, 0.20, (sx * 0.09, -0.42, 0.34), m_stripe, rot=(math.radians(150), 0, math.radians(-sx * 14))), arm, "body", ink, 0.012)

    # Leg meshes placed cleanly between bone head and tail
    for side, sx in (("R", -1.0), ("L", 1.0)):
        for idx in range(4):
            for seg_name, r1, r2 in ((f"leg_{side}{idx}_u", 0.055, 0.048), (f"leg_{side}{idx}_l", 0.045, 0.022)):
                b = arm.data.bones[seg_name]
                mid = (b.head_local + b.tail_local) * 0.5
                vec = b.tail_local - b.head_local
                rot_q = Vector((0, 0, 1)).rotation_difference(vec.normalized())
                seg = make_cone(f"Mesh_{seg_name}", r1, r2, vec.length * 1.05, mid, m_leg, rot=rot_q.to_euler("XYZ"), segs=8)
                attach_to_bone(seg, arm, seg_name, ink, 0.012)

    clips = {}
    c = 1
    # IDLE (8f): tense arachnid bob + leg twitch
    clips["idle"] = (c, 8)
    for i in range(8):
        t = (i / 8) * math.tau
        s = math.sin(t)
        reset_pose(arm)
        key_bone(arm, "body", (4 * s, 0, 0), loc=(0, 0.03 * s, 0), frame=c + i)
        for side in ("R", "L"):
            for idx in range(4):
                key_bone(arm, f"leg_{side}{idx}_u", (5 * s, 0, 0), frame=c + i)
    c += 10

    # RUN (12f): alternating arachnid tripod scuttle!
    clips["run"] = (c, 12)
    for i in range(12):
        t = (i / 12) * math.tau
        reset_pose(arm)
        key_bone(arm, "body", (-6 + 4 * math.sin(t * 2), 6 * math.sin(t), 4 * math.cos(t)), loc=(0, 0.04 * abs(math.sin(t * 2)), 0), frame=c + i)
        for side, sx in (("R", -1.0), ("L", 1.0)):
            for idx in range(4):
                # Alternating phase (R0,L1,R2,L3 together; L0,R1,L2,R3 opposite!)
                phase = t + ((idx + (0 if side == "R" else 1)) % 2) * math.pi
                lift = 22.0 * max(0.0, math.sin(phase))
                sweep = 24.0 * math.cos(phase)
                key_bone(arm, f"leg_{side}{idx}_u", (sx * lift, 0, sweep), frame=c + i)
                key_bone(arm, f"leg_{side}{idx}_l", (-sx * lift * 0.6, 0, 0), frame=c + i)
    c += 14
    bpy.context.scene.frame_end = c
    return root, clips, 128


# ============================================================================
# 7. DEMON LORD BOSS (Colossal horned demon overlord + wings + molten greatsword!)
# ============================================================================
def build_boss_demon():
    studio.clear_scene()
    # Render at 384->192 for extra crisp colossal boss detail!
    studio.setup_studio(render_size=384, ortho_scale=3.45, focus_z=1.22)
    ink = studio.make_ink_outline_material(rgb=(0.06, 0.04, 0.08))
    m_skin = studio.make_toon_material("BossSkin", (0.42, 0.06, 0.08), (0.76, 0.14, 0.14), (0.96, 0.30, 0.22))
    m_armor = studio.make_toon_material("BossArmor", (0.14, 0.12, 0.20), (0.26, 0.22, 0.34), (0.44, 0.38, 0.52), spec_rgb=(0.74, 0.68, 0.88), spec_thresh=0.84)
    m_fire = studio.make_toon_material("BossFire", (0.90, 0.30, 0.04), (1.00, 0.62, 0.10), (1.00, 0.92, 0.42))
    m_horn = studio.make_toon_material("BossHorn", (0.36, 0.28, 0.20), (0.62, 0.50, 0.36), (0.86, 0.74, 0.54))
    m_wing = studio.make_toon_material("BossWing", (0.28, 0.06, 0.10), (0.50, 0.10, 0.14), (0.70, 0.18, 0.20))

    root, arm, eb = new_armature("BossDemon")
    add_aligned_bone(eb, "pelvis", (0, 0, 0.88), (0, 0, 1.12))
    add_aligned_bone(eb, "chest", (0, 0, 1.12), (0, 0, 1.78), "pelvis", True)
    add_aligned_bone(eb, "head", (0, 0, 1.78), (0, 0, 2.26), "chest", True)
    add_aligned_bone(eb, "arm_R", (-0.56, 0, 1.66), (-0.70, -0.10, 1.16), "chest")
    add_aligned_bone(eb, "fore_R", (-0.70, -0.10, 1.16), (-0.70, -0.44, 1.04), "arm_R", True)
    add_aligned_bone(eb, "arm_L", (0.56, 0, 1.66), (0.70, -0.10, 1.16), "chest")
    add_aligned_bone(eb, "fore_L", (0.70, -0.10, 1.16), (0.70, -0.44, 1.04), "arm_L", True)
    add_aligned_bone(eb, "wing_R", (-0.30, 0.30, 1.62), (-1.05, 0.52, 1.98), "chest")
    add_aligned_bone(eb, "wing_L", (0.30, 0.30, 1.62), (1.05, 0.52, 1.98), "chest")
    add_aligned_bone(eb, "thigh_R", (-0.24, 0, 0.88), (-0.26, 0, 0.46), "pelvis")
    add_aligned_bone(eb, "shin_R", (-0.26, 0, 0.46), (-0.26, -0.04, 0.08), "thigh_R", True)
    add_aligned_bone(eb, "thigh_L", (0.24, 0, 0.88), (0.26, 0, 0.46), "pelvis")
    add_aligned_bone(eb, "shin_L", (0.26, 0, 0.46), (0.26, -0.04, 0.08), "thigh_L", True)
    finish_armature(arm)

    # Massive muscular horned Demon Lord body + obsidian armor + molten chest runes
    attach_to_bone(make_box("Waist", (0.64, 0.44, 0.30), (0, 0, 0.96), m_armor, bevel_w=0.04), arm, "pelvis", ink, 0.020)
    attach_to_bone(make_box("Loincloth", (0.36, 0.08, 0.48), (0, -0.25, 0.72), m_armor, bevel_w=0.02, taper_bot=0.72), arm, "pelvis", ink, 0.016)
    attach_to_bone(make_box("Torso", (0.86, 0.54, 0.68), (0, 0, 1.44), m_skin, bevel_w=0.08, taper_top=1.22, taper_bot=0.78), arm, "chest", ink, 0.022)
    attach_to_bone(make_box("ChestPlate", (0.72, 0.58, 0.36), (0, -0.02, 1.50), m_armor, bevel_w=0.04, taper_top=1.15, taper_bot=0.85), arm, "chest", ink, 0.018)
    attach_to_bone(make_box("MoltenRune", (0.20, 0.08, 0.24), (0, -0.32, 1.50), m_fire, bevel_w=0.02), arm, "chest", None)

    # Demon Head + Huge Curved Horns + Glowing Fiery Eyes
    attach_to_bone(make_sphere("Head", (0.30, 0.29, 0.30), (0, -0.06, 2.00), m_skin), arm, "head", ink, 0.020)
    attach_to_bone(make_box("Jaw", (0.34, 0.26, 0.16), (0, -0.14, 1.84), m_armor, bevel_w=0.03), arm, "head", ink, 0.016)
    for sx in (-1, 1):
        attach_to_bone(make_sphere(f"Eye_{sx}", (0.065, 0.05, 0.055), (sx * 0.11, -0.30, 2.04), m_fire), arm, "head", None)
        h1 = make_cone(f"HornA_{sx}", 0.11, 0.075, 0.44, (sx * 0.28, 0.02, 2.22), m_horn, rot=(math.radians(-16), math.radians(-sx * 46), 0))
        h2 = make_cone(f"HornB_{sx}", 0.075, 0.018, 0.46, (sx * 0.46, -0.06, 2.48), m_horn, rot=(math.radians(20), math.radians(sx * 12), 0))
        attach_to_bone(h1, arm, "head", ink, 0.018)
        attach_to_bone(h2, arm, "head", ink, 0.016)

        # Massive spiked pauldrons & arms
        pauld = make_sphere(f"Pauldron_{sx}", (0.30, 0.28, 0.26), (sx * 0.56, 0, 1.66), m_armor)
        spike = make_cone(f"Spike_{sx}", 0.07, 0.014, 0.30, (sx * 0.68, 0, 1.88), m_horn, rot=(0, math.radians(-sx * 28), 0))
        u_arm = make_cone(f"UArm_{sx}", 0.16, 0.18, 0.48, (sx * 0.63, -0.05, 1.40), m_skin, rot=(math.radians(10), math.radians(-sx * 16), 0))
        attach_to_bone(pauld, arm, f"arm_{'R' if sx < 0 else 'L'}", ink, 0.020)
        attach_to_bone(spike, arm, f"arm_{'R' if sx < 0 else 'L'}", ink, 0.016)
        attach_to_bone(u_arm, arm, f"arm_{'R' if sx < 0 else 'L'}", ink, 0.018)

        f_arm = make_cone(f"FArm_{sx}", 0.15, 0.18, 0.42, (sx * 0.70, -0.26, 1.10), m_armor, rot=(math.radians(72), 0, 0))
        fist = make_sphere(f"Fist_{sx}", (0.16, 0.16, 0.16), (sx * 0.70, -0.46, 1.04), m_skin)
        attach_to_bone(f_arm, arm, f"fore_{'R' if sx < 0 else 'L'}", ink, 0.018)
        attach_to_bone(fist, arm, f"fore_{'R' if sx < 0 else 'L'}", ink, 0.016)

        # Great Demon Wings!
        wing_mem = make_box(f"Wing_{sx}", (0.86, 0.06, 0.72), (sx * 0.68, 0.42, 1.78), m_wing, rot=(math.radians(16), math.radians(-sx * 18), math.radians(sx * 24)), bevel_w=0.02, taper_top=1.25, taper_bot=0.62)
        attach_to_bone(wing_mem, arm, f"wing_{'R' if sx < 0 else 'L'}", ink, 0.018)

        # Heavy armored legs & cloven boots
        th = make_cone(f"Thigh_{sx}", 0.17, 0.20, 0.46, (sx * 0.25, 0, 0.68), m_skin)
        sh = make_cone(f"Shin_{sx}", 0.16, 0.18, 0.42, (sx * 0.26, -0.02, 0.28), m_armor)
        ft = make_box(f"Boot_{sx}", (0.28, 0.44, 0.18), (sx * 0.26, -0.09, 0.09), m_armor, bevel_w=0.04)
        attach_to_bone(th, arm, f"thigh_{'R' if sx < 0 else 'L'}", ink, 0.018)
        attach_to_bone(sh, arm, f"shin_{'R' if sx < 0 else 'L'}", ink, 0.018)
        attach_to_bone(ft, arm, f"shin_{'R' if sx < 0 else 'L'}", ink, 0.018)

    # Colossal Molten Hellblade in Right Hand!
    attach_to_bone(make_cone("HellGrip", 0.055, 0.055, 0.36, (-0.70, -0.44, 1.04), m_armor, rot=(math.radians(74), 0, 0)), arm, "fore_R", ink, 0.016)
    attach_to_bone(make_box("HellGuard", (0.48, 0.12, 0.12), (-0.70, -0.66, 1.12), m_armor, rot=(math.radians(16), 0, 0), bevel_w=0.02), arm, "fore_R", ink, 0.018)
    attach_to_bone(make_box("HellBlade", (0.24, 1.48, 0.07), (-0.70, -1.40, 1.34), m_armor, rot=(math.radians(16), 0, 0), bevel_w=0.02, taper_top=0.65), arm, "fore_R", ink, 0.020)
    attach_to_bone(make_box("HellCore", (0.11, 1.24, 0.09), (-0.70, -1.36, 1.33), m_fire, rot=(math.radians(16), 0, 0), bevel_w=0.015), arm, "fore_R", None)

    clips = {}
    c = 1
    # IDLE (10f): ominous heavy breathing + wing mantle flex
    clips["idle"] = (c, 10)
    for i in range(10):
        t = (i / 10) * math.tau
        br = math.sin(t)
        reset_pose(arm)
        key_bone(arm, "pelvis", (-4, 0, 0), loc=(0, 0.03 * br, 0), frame=c + i)
        key_bone(arm, "chest", (-8 - 4 * br, -6, 0), frame=c + i)
        key_bone(arm, "head", (8 + 3 * br, 6, 0), frame=c + i)
        key_bone(arm, "arm_R", (-14 - 5 * br, 0, -14), frame=c + i)
        key_bone(arm, "fore_R", (10, 0, 10), frame=c + i)
        key_bone(arm, "arm_L", (14 + 5 * br, 0, 14), frame=c + i)
        key_bone(arm, "fore_L", (12, 0, -16), frame=c + i)
        key_bone(arm, "wing_R", (10 * br, 0, -8 * br), frame=c + i)
        key_bone(arm, "wing_L", (-10 * br, 0, 8 * br), frame=c + i)
    c += 12

    # RUN (14f): earth-shaking heavy titan stride!
    clips["run"] = (c, 14)
    for i in range(14):
        t = (i / 14) * math.tau
        sR, cR = math.sin(t), math.cos(t)
        sL, cL = -sR, -cR
        bounce = -0.07 + 0.095 * abs(cR)
        reset_pose(arm)
        key_bone(arm, "pelvis", (-6, 14 * sR, 5 * sR), loc=(0, bounce, 0), frame=c + i)
        key_bone(arm, "chest", (-16 - 4 * abs(sR), -18 * sR, -5 * sR), frame=c + i)
        key_bone(arm, "head", (14, 10 * sR, 0), frame=c + i)
        key_bone(arm, "thigh_R", (38 * sR + 6, 0, 0), frame=c + i)
        key_bone(arm, "shin_R", (-max(8, 48 * max(0, cR) + 14), 0, 0), frame=c + i)
        key_bone(arm, "thigh_L", (38 * sL + 6, 0, 0), frame=c + i)
        key_bone(arm, "shin_L", (-max(8, 48 * max(0, cL) + 14), 0, 0), frame=c + i)
        key_bone(arm, "arm_R", (-30 * sR - 10, 0, -14), frame=c + i)
        key_bone(arm, "fore_R", (12 + 12 * max(0, -sR), 0, 10), frame=c + i)
        key_bone(arm, "arm_L", (32 * sR + 10, 0, 14), frame=c + i)
        key_bone(arm, "fore_L", (16 + 12 * max(0, sR), 0, -16), frame=c + i)
        key_bone(arm, "wing_R", (18 * math.sin(t * 2), 0, -12 * sR), frame=c + i)
        key_bone(arm, "wing_L", (-18 * math.sin(t * 2), 0, 12 * sR), frame=c + i)
    c += 16
    bpy.context.scene.frame_end = c
    return root, clips, 192


# ============================================================================
# Batch Runner & Act 1 Terrain-Composited QA Sheet
# ============================================================================
def main():
    t0 = time.time()
    out_dir = os.path.join(REPO_ROOT, "src", "assets", "iso", "enemies")
    tmp_dir = os.path.join(REPO_ROOT, "scripts", "render3d", "_tmp_monsters")
    os.makedirs(out_dir, exist_ok=True)

    builders = [
        ("slime", build_slime),
        ("goblin", lambda: build_small_humanoid("goblin")),
        ("goblin_archer", lambda: build_small_humanoid("goblin_archer")),
        ("bat", build_bat),
        ("demon", lambda: build_small_humanoid("demon")),
        ("spider", build_spider),
        ("boss_demon", build_boss_demon),
    ]

    qa_samples = []  # (name, cell_size, idle_strip, run_strip)

    for name, build_fn in builders:
        m0 = time.time()
        root, clips, cell_size = build_fn()
        strips = {}
        for clip_name, (f_start, f_count) in clips.items():
            out_path = os.path.join(out_dir, f"{name}_3d_{clip_name}.png")
            print(f"[render3d] Rendering {name}_3d_{clip_name} ({f_count}f x 8 dirs @ {cell_size}px)...")
            strips[clip_name] = studio.render_clip_strip(
                root, f_start, f_count, out_path, tmp_dir, final_size=cell_size
            )
        qa_samples.append((name, cell_size, strips["idle"], strips["run"]))
        print(f"[render3d] Finished {name} in {time.time() - m0:.1f}s")

    # Build a comprehensive Act 1 QA contact sheet over live Plains grass!
    # 7 rows (one per creature), 8 cols (S, W, N, SE idle + 4 key SE run frames) at 128px each
    tile_path = os.path.join(REPO_ROOT, "src", "assets", "iso", "plains", "floor_0.png")
    qa_path = os.path.join(
        os.environ.get(
            "QA_OUT_DIR",
            r"C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch",
        ),
        "qa_monsters_act1_3d.png",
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
        # Downscale 192->128 visually for QA grid if boss
        def grab(strip, d_row, f_col):
            raw = strip[d_row * cs : (d_row + 1) * cs, f_col * cs : (f_col + 1) * cs]
            if cs == cell:
                return raw
            # Nearest-ish clean strided sample for 192->128 preview
            idx = np.linspace(0, cs - 1, cell).astype(int)
            return raw[np.ix_(idx, idx)]

        # Cols 0..3: S(0), W(2), N(4), SE(7) idle poses
        for ci, d_row in enumerate([0, 2, 4, 7]):
            studio.alpha_blit(canvas, grab(idle_s, d_row, 0), ci * cell, row_i * cell)
        # Cols 4..7: 4 spread-out frames of SE(7) run cycle
        n_run = run_s.shape[1] // cs
        for ci in range(4):
            f_col = (ci * n_run) // 4
            studio.alpha_blit(canvas, grab(run_s, 7, f_col), (4 + ci) * cell, row_i * cell)

    studio.save_rgba_uint8(canvas, qa_path)
    print(f"[render3d] Act 1 Monsters QA sheet written to {qa_path}")
    print(f"[render3d] Total Act 1 batch render time: {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
