"""
RTX 4090 Modular 3D-to-2D Paladin Gear Layer Pipeline (Blender 5.3.1 Holdout Architecture).

Builds:
  - Modular Base Paladin (heroic unhelmeted head + empty weapon hand, exact Chest/Gloves/Boots masks)
  - 7 Distinct 3D Paladin Weapons (Shortsword, Broadsword, Oaken War Mace, Sapphire Runeblade,
    Crimson Flamebrand, Sunforged Warhammer, Astral Greatsword)
  - 6 Distinct 3D Paladin Helmets (Traveler's Leather Hood, Militia Iron Barbute, Sylvan Warden Helm,
    Royal Cobalt Greathelm, Crimson Vanguard Visor, Sunforged Crown)

Each gear piece is rendered with the Paladin body set to Blender Holdout so parts hidden behind
arms/torso/cape are automatically depth-occluded across ALL 8 directions and ALL 7 animations!
All 576 cells (8 dirs x 72 frames) pack cleanly into a single mobile-safe 24x24 (3072x3072) PNG
per item under src/assets/iso/heroes/gear/.

Usage:
  blender --background --python scripts/render3d/render_paladin_modular.py -- --preview-qa
  blender --background --python scripts/render3d/render_paladin_modular.py -- --render-all
"""

import math
import os
import sys
import time
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import iso_studio as studio
import rig_paladin as rp

# Fixed 72-frame animation order matching engine PALADIN_GEAR_CLIP_OFFSET:
CLIP_ORDER = [
    ("idle", 12),
    ("run", 16),
    ("guard", 8),
    ("guard_walk", 12),
    ("attack", 10),
    ("hit", 4),
    ("victory", 10),
]


def make_holdout_material():
    mat = bpy.data.materials.new("HoldoutBody")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    hold = nt.nodes.new("ShaderNodeHoldout")
    nt.links.new(hold.outputs["Holdout"], out.inputs["Surface"])
    return mat


def make_cone(name, r_bot, r_top, depth, loc, mat, rot=(0, 0, 0), segs=12, bevel=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=depth)
    if bevel and min(r_bot, r_top) > 0.014:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r_bot, r_top) * 0.22, segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = rp.link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    obj.data.materials.append(mat)
    rp.set_smooth(obj)
    return obj


def make_blade_mesh(name, loc, pitch, sections, tip_y, mat):
    """Diamond-cross-section sculpted sword blade extending forward-up from loc."""
    bm = bmesh.new()
    rings = []
    for y_off, hw, ht in sections:
        rings.append([
            bm.verts.new((hw, y_off, 0.0)),
            bm.verts.new((0.0, y_off, ht)),
            bm.verts.new((-hw, y_off, 0.0)),
            bm.verts.new((0.0, y_off, -ht)),
        ])
    tip = bm.verts.new((0.0, tip_y, 0.0))
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    bm.faces.new(list(reversed(rings[0])))
    last = rings[-1]
    for k in range(4):
        kn = (k + 1) % 4
        bm.faces.new([last[k], last[kn], tip])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = rp.link_obj(bpy.data.objects.new(name, mesh))
    obj.location = Vector(loc)
    obj.rotation_euler = Euler((pitch, 0.0, 0.0), "XYZ")
    obj.data.materials.append(mat)
    return obj


def build_shared_gear_materials():
    return {
        "ink": studio.make_ink_outline_material("GearInk", (0.07, 0.06, 0.10)),
        "steel": studio.make_toon_material("G_Steel", (0.38, 0.42, 0.54), (0.68, 0.72, 0.82), (0.90, 0.93, 0.98), (1, 1, 1), 0.82, 0.25),
        "iron": studio.make_toon_material("G_Iron", (0.28, 0.30, 0.36), (0.50, 0.54, 0.62), (0.72, 0.76, 0.84), (0.92, 0.94, 0.98), 0.84, 0.35),
        "dark_iron": studio.make_toon_material("G_DarkIron", (0.16, 0.16, 0.22), (0.32, 0.32, 0.40), (0.52, 0.52, 0.62), (0.8, 0.82, 0.9), 0.85, 0.32),
        "gold": studio.make_toon_material("G_Gold", (0.66, 0.44, 0.10), (0.92, 0.70, 0.18), (1.0, 0.88, 0.38), (1.0, 0.98, 0.80), 0.84, 0.24),
        "bronze": studio.make_toon_material("G_Bronze", (0.42, 0.26, 0.12), (0.68, 0.46, 0.22), (0.88, 0.68, 0.38), roughness=0.38),
        "leather": studio.make_toon_material("G_Leather", (0.28, 0.16, 0.09), (0.48, 0.29, 0.15), (0.66, 0.43, 0.24), roughness=0.72),
        "oak": studio.make_toon_material("G_Oak", (0.30, 0.19, 0.09), (0.52, 0.34, 0.16), (0.70, 0.49, 0.26), roughness=0.68),
        "sylvan": studio.make_toon_material("G_Sylvan", (0.09, 0.34, 0.16), (0.18, 0.58, 0.28), (0.34, 0.82, 0.44), roughness=0.52),
        "cobalt": studio.make_toon_material("G_Cobalt", (0.08, 0.22, 0.54), (0.16, 0.42, 0.86), (0.28, 0.62, 0.98), roughness=0.52),
        "sapphire": studio.make_toon_material("G_Sapphire", (0.12, 0.42, 0.82), (0.28, 0.72, 0.98), (0.66, 0.92, 1.00), (1, 1, 1), 0.78, 0.18),
        "crimson": studio.make_toon_material("G_Crimson", (0.46, 0.07, 0.10), (0.80, 0.15, 0.18), (0.98, 0.34, 0.30), roughness=0.45),
        "flame": studio.make_toon_material("G_Flame", (0.86, 0.22, 0.06), (1.00, 0.52, 0.12), (1.00, 0.86, 0.34), (1.0, 0.98, 0.78), 0.80, 0.20),
        "astral": studio.make_toon_material("G_Astral", (0.38, 0.16, 0.68), (0.68, 0.38, 0.96), (0.90, 0.72, 1.00), (1, 1, 1), 0.76, 0.18),
        "violet": studio.make_toon_material("G_Violet", (0.26, 0.10, 0.46), (0.48, 0.20, 0.78), (0.72, 0.42, 0.96), roughness=0.50),
        "antler": studio.make_toon_material("G_Antler", (0.46, 0.34, 0.20), (0.72, 0.56, 0.34), (0.92, 0.78, 0.52), roughness=0.58),
        "hair": studio.make_toon_material("G_Hair", (0.26, 0.15, 0.08), (0.46, 0.28, 0.14), (0.66, 0.44, 0.22), roughness=0.62),
        "dark": studio.make_toon_material("G_Dark", (0.08, 0.08, 0.12), (0.16, 0.16, 0.22), (0.24, 0.24, 0.32), roughness=0.65),
    }


def convert_paladin_to_bare_base(arm_obj, gm):
    """
    Removes baked sword & winged helmet from rig_paladin so the Base Paladin has:
    - Heroic unhelmeted face + swept hair (shows when no helmet equipped, or through open visors/hoods!)
    - Empty right fist ready to hold any of the 7 modular 3D weapons!
    """
    to_remove = [
        o for o in bpy.data.objects
        if o.type == "MESH" and (
            o.name.startswith("PaladinSword")
            or o.name.startswith("Helm")
            or o.name == "VisorShadow"
        )
    ]
    for o in to_remove:
        bpy.data.objects.remove(o, do_unlink=True)

    ink = gm["ink"]
    # Add clean heroic knight hair & bold brow/eyes onto the bare head bone
    hair_cap = rp.make_dome("BaseHairCap", (0.21, 0.22, 0.22), (0.0, 0.02, 1.59), gm["hair"], cut_z=-0.05)
    hair_back = rp.make_bevel_box("BaseHairBack", (0.32, 0.16, 0.18), (0.0, 0.11, 1.50), gm["hair"], bevel_w=0.04)
    hair_bang = rp.make_bevel_box("BaseHairBang", (0.26, 0.10, 0.07), (0.0, -0.14, 1.66), gm["hair"], rot=(math.radians(15), 0, 0), bevel_w=0.02)
    eye_R = rp.make_uv_sphere("BaseEyeR", (0.025, 0.02, 0.025), (-0.065, -0.185, 1.545), gm["dark"])
    eye_L = rp.make_uv_sphere("BaseEyeL", (0.025, 0.02, 0.025), (0.065, -0.185, 1.545), gm["dark"])
    for p, has_ink in ((hair_cap, True), (hair_back, True), (hair_bang, False), (eye_R, False), (eye_L, False)):
        rp.attach_to_bone(p, arm_obj, "head", ink if has_ink else None, 0.012)

    return [o for o in bpy.data.objects if o.type == "MESH"]


# ============================================================================
# 7 DISTINCT 3D PALADIN WEAPONS (matching ItemCatalog.ts PALADIN_WEAPONS[0..6])
# ============================================================================
def build_weapon(idx: int, arm_obj, gm):
    """Builds weapon idx (0..6) attached to forearm_R and returns its mesh objects."""
    gx, gy, gz = -0.43, -0.28, 0.87
    pitch = math.radians(24.0)
    cp, sp = math.cos(pitch), math.sin(pitch)
    ink = gm["ink"]
    parts = []

    def along(d, dx=0.0, dz=0.0):
        return (gx + dx, gy - d * cp, gz + d * sp + dz)

    def add(obj, thick=0.015):
        rp.attach_to_bone(obj, arm_obj, "forearm_R", ink if thick > 0 else None, thick)
        parts.append(obj)

    if idx == 0:
        # 0: Squire's Shortsword — compact iron blade, bronze guard (clearly visible past fist)
        add(rp.make_capsule_limb("W0_Grip", 0.036, 0.036, 0.22, along(-0.02), gm["leather"], rot=(math.radians(90) + pitch, 0, 0)), 0.012)
        add(rp.make_uv_sphere("W0_Pom", (0.054, 0.054, 0.054), along(-0.14), gm["bronze"]), 0.012)
        add(rp.make_bevel_box("W0_Guard", (0.25, 0.062, 0.062), along(0.10), gm["bronze"], rot=(pitch, 0, 0), bevel_w=0.014), 0.014)
        add(make_blade_mesh("W0_Blade", along(0.12), pitch, [(0, 0.076, 0.026), (-0.48, 0.066, 0.022), (-0.72, 0.044, 0.016)], -0.90, gm["iron"]), 0.015)

    elif idx == 1:
        # 1: Knight's Broadsword — gleaming silver broadsword + winged gold crossguard
        add(rp.make_capsule_limb("W1_Grip", 0.036, 0.038, 0.22, along(-0.02), gm["leather"], rot=(math.radians(90) + pitch, 0, 0)), 0.012)
        add(rp.make_uv_sphere("W1_Pom", (0.058, 0.058, 0.058), along(-0.15), gm["gold"]), 0.012)
        add(rp.make_bevel_box("W1_Guard", (0.31, 0.072, 0.072), along(0.10), gm["gold"], rot=(pitch, 0, 0), bevel_w=0.015), 0.015)
        add(make_blade_mesh("W1_Blade", along(0.13), pitch, [(0, 0.088, 0.030), (-0.56, 0.078, 0.025), (-0.88, 0.052, 0.018)], -1.06, gm["steel"]), 0.016)

    elif idx == 2:
        # 2: Oaken War Mace — banded oak haft + bold 4-flanged spiked iron & emerald mace head!
        add(rp.make_capsule_limb("W2_Haft", 0.046, 0.040, 0.84, along(0.30), gm["oak"], rot=(math.radians(90) + pitch, 0, 0)), 0.014)
        add(rp.make_uv_sphere("W2_Pom", (0.060, 0.060, 0.060), along(-0.14), gm["iron"]), 0.013)
        add(rp.make_capsule_limb("W2_Collar", 0.070, 0.070, 0.13, along(0.64), gm["iron"], rot=(math.radians(90) + pitch, 0, 0)), 0.014)
        # Chunky heavy mace core + 4 flared iron flanges + glowing emerald topper!
        add(rp.make_uv_sphere("W2_Head", (0.16, 0.19, 0.16), along(0.86), gm["iron"], rot=(pitch, 0, 0)), 0.016)
        for ang_d in (0, 45, 90, 135):
            flange = rp.make_bevel_box(
                f"W2_Flange_{ang_d}", (0.38, 0.27, 0.055), along(0.86), gm["steel"],
                rot=(pitch, math.radians(ang_d), 0), bevel_w=0.012
            )
            add(flange, 0.015)
        add(make_cone("W2_Crown", 0.072, 0.014, 0.18, along(1.08), gm["sylvan"], rot=(math.radians(-90) + pitch, 0, 0)), 0.014)

    elif idx == 3:
        # 3: Sapphire Runeblade — wide azure-crystal runed longsword + glowing sapphire core!
        add(rp.make_capsule_limb("W3_Grip", 0.038, 0.038, 0.24, along(-0.02), gm["cobalt"], rot=(math.radians(90) + pitch, 0, 0)), 0.012)
        add(rp.make_uv_sphere("W3_Pom", (0.062, 0.062, 0.062), along(-0.16), gm["sapphire"]), 0.013)
        add(rp.make_bevel_box("W3_Guard", (0.36, 0.085, 0.085), along(0.10), gm["steel"], rot=(pitch, 0, 0), bevel_w=0.018), 0.015)
        add(rp.make_uv_sphere("W3_Gem", (0.075, 0.075, 0.075), along(0.11), gm["sapphire"]), 0.0)
        add(make_blade_mesh("W3_Blade", along(0.14), pitch, [(0, 0.105, 0.034), (-0.62, 0.095, 0.030), (-0.96, 0.062, 0.020)], -1.16, gm["steel"]), 0.016)
        add(make_blade_mesh("W3_Core", along(0.18), pitch, [(0, 0.048, 0.042), (-0.54, 0.042, 0.038), (-0.80, 0.022, 0.028)], -0.92, gm["sapphire"]), 0.0)

    elif idx == 4:
        # 4: Crimson Flamebrand — wavy jagged fiery blade + dark horned crossguard!
        add(rp.make_capsule_limb("W4_Grip", 0.038, 0.038, 0.24, along(-0.02), gm["dark_iron"], rot=(math.radians(90) + pitch, 0, 0)), 0.012)
        add(rp.make_uv_sphere("W4_Pom", (0.065, 0.065, 0.065), along(-0.16), gm["flame"]), 0.013)
        add(rp.make_bevel_box("W4_Guard", (0.38, 0.09, 0.09), along(0.10), gm["dark_iron"], rot=(pitch, 0, 0), bevel_w=0.018), 0.015)
        # Flamberge serrated flame blade (alternating wide/narrow fiery waves!)
        flame_sec = [
            (0.00, 0.105, 0.034), (-0.18, 0.072, 0.030), (-0.36, 0.125, 0.034),
            (-0.54, 0.078, 0.028), (-0.72, 0.118, 0.030), (-0.90, 0.062, 0.022),
        ]
        add(make_blade_mesh("W4_Blade", along(0.14), pitch, flame_sec, -1.18, gm["crimson"]), 0.016)
        add(make_blade_mesh("W4_FireCore", along(0.18), pitch, [(0, 0.052, 0.042), (-0.55, 0.044, 0.038), (-0.82, 0.024, 0.028)], -0.96, gm["flame"]), 0.0)

    elif idx == 5:
        # 5: Sunforged Warhammer — massive golden paladin warhammer with anvil faces & sunburst!
        add(rp.make_capsule_limb("W5_Haft", 0.046, 0.042, 0.88, along(0.30), gm["gold"], rot=(math.radians(90) + pitch, 0, 0)), 0.014)
        add(rp.make_uv_sphere("W5_Pom", (0.068, 0.068, 0.068), along(-0.16), gm["gold"]), 0.013)
        # Massive horizontal hammer head (extends boldly along X across the haft!)
        add(rp.make_bevel_box("W5_Head", (0.56, 0.25, 0.25), along(0.76), gm["gold"], rot=(pitch, 0, 0), bevel_w=0.035), 0.018)
        # Steel striking anvil faces on both sides + radiant sunburst crest on top!
        add(rp.make_bevel_box("W5_FaceL", (0.09, 0.29, 0.29), along(0.76, dx=0.27), gm["steel"], rot=(pitch, 0, 0), bevel_w=0.025), 0.015)
        add(rp.make_bevel_box("W5_FaceR", (0.09, 0.29, 0.29), along(0.76, dx=-0.27), gm["steel"], rot=(pitch, 0, 0), bevel_w=0.025), 0.015)
        add(make_cone("W5_Spike", 0.075, 0.014, 0.20, along(0.98), gm["gold"], rot=(math.radians(-90) + pitch, 0, 0)), 0.014)

    else:
        # 6: Astral Greatsword — colossal cosmic violet-and-silver winged greatsword!
        add(rp.make_capsule_limb("W6_Grip", 0.040, 0.040, 0.28, along(-0.04), gm["violet"], rot=(math.radians(90) + pitch, 0, 0)), 0.013)
        add(rp.make_uv_sphere("W6_Pom", (0.072, 0.072, 0.072), along(-0.19), gm["astral"]), 0.014)
        # Wide winged cosmic crossguard + central starlight crystal
        add(rp.make_bevel_box("W6_GuardC", (0.44, 0.095, 0.095), along(0.11), gm["gold"], rot=(pitch, 0, 0), bevel_w=0.02), 0.016)
        add(rp.make_uv_sphere("W6_CoreGem", (0.085, 0.085, 0.085), along(0.12), gm["astral"]), 0.0)
        # Massive broad tapered greatsword blade + glowing astral ridge!
        add(make_blade_mesh("W6_Blade", along(0.15), pitch, [(0, 0.135, 0.038), (-0.72, 0.118, 0.034), (-1.12, 0.076, 0.024)], -1.36, gm["steel"]), 0.017)
        add(make_blade_mesh("W6_AstralRunes", along(0.19), pitch, [(0, 0.068, 0.046), (-0.68, 0.058, 0.042), (-1.00, 0.032, 0.030)], -1.14, gm["astral"]), 0.0)

    return parts


# ============================================================================
# 6 DISTINCT 3D PALADIN HELMETS (matching ItemCatalog.ts ARMOR_CATALOG.helmet[0..5])
# ============================================================================
def build_helmet(idx: int, arm_obj, gm):
    """Builds helmet idx (0..5) attached to head bone and returns its mesh objects."""
    ink = gm["ink"]
    parts = []

    def add(obj, thick=0.014):
        rp.attach_to_bone(obj, arm_obj, "head", ink if thick > 0 else None, thick)
        parts.append(obj)

    if idx == 0:
        # 0: Traveler's Leather Hood — warm brown adventurer hood framing face + pointed hood tail!
        add(rp.make_dome("H0_HoodTop", (0.265, 0.285, 0.295), (0.0, 0.03, 1.56), gm["leather"], cut_z=-0.18), 0.015)
        add(rp.make_bevel_box("H0_Back", (0.42, 0.24, 0.28), (0.0, 0.12, 1.48), gm["leather"], bevel_w=0.05), 0.015)
        add(rp.make_bevel_box("H0_SideR", (0.09, 0.22, 0.28), (-0.21, -0.02, 1.50), gm["leather"], bevel_w=0.03), 0.014)
        add(rp.make_bevel_box("H0_SideL", (0.09, 0.22, 0.28), (0.21, -0.02, 1.50), gm["leather"], bevel_w=0.03), 0.014)
        add(make_cone("H0_Tail", 0.16, 0.03, 0.34, (0.0, 0.30, 1.58), gm["leather"], rot=(math.radians(68), 0, 0)), 0.014)
        add(rp.make_bevel_box("H0_Trim", (0.40, 0.10, 0.07), (0.0, -0.15, 1.66), gm["bronze"], bevel_w=0.02), 0.012)

    elif idx == 1:
        # 1: Militia Iron Barbute — classic sturdy iron T-visor helmet (no wings/plume)
        add(rp.make_dome("H1_Dome", (0.265, 0.275, 0.285), (0.0, 0.01, 1.57), gm["iron"], cut_z=-0.08), 0.015)
        add(rp.make_bevel_box("H1_Back", (0.40, 0.24, 0.26), (0.0, 0.10, 1.48), gm["iron"], bevel_w=0.04), 0.014)
        add(rp.make_bevel_box("H1_CheekR", (0.12, 0.22, 0.24), (-0.17, -0.04, 1.48), gm["iron"], bevel_w=0.025), 0.014)
        add(rp.make_bevel_box("H1_CheekL", (0.12, 0.22, 0.24), (0.17, -0.04, 1.48), gm["iron"], bevel_w=0.025), 0.014)
        add(rp.make_bevel_box("H1_Brow", (0.40, 0.30, 0.08), (0.0, -0.04, 1.62), gm["steel"], bevel_w=0.018), 0.014)
        add(rp.make_bevel_box("H1_Ridge", (0.06, 0.34, 0.08), (0.0, 0.02, 1.83), gm["steel"], bevel_w=0.015), 0.013)

    elif idx == 2:
        # 2: Sylvan Warden Helm — forest-green & bronze helm with swept stag antlers!
        add(rp.make_dome("H2_Dome", (0.265, 0.275, 0.285), (0.0, 0.01, 1.57), gm["sylvan"], cut_z=-0.08), 0.015)
        add(rp.make_bevel_box("H2_Back", (0.39, 0.23, 0.25), (0.0, 0.10, 1.49), gm["sylvan"], bevel_w=0.04), 0.014)
        add(rp.make_bevel_box("H2_CheekR", (0.10, 0.20, 0.22), (-0.18, -0.02, 1.49), gm["bronze"], bevel_w=0.022), 0.013)
        add(rp.make_bevel_box("H2_CheekL", (0.10, 0.20, 0.22), (0.18, -0.02, 1.49), gm["bronze"], bevel_w=0.022), 0.013)
        add(rp.make_bevel_box("H2_Brow", (0.39, 0.28, 0.075), (0.0, -0.05, 1.62), gm["gold"], bevel_w=0.018), 0.014)
        # Iconic Sylvan Stag Antlers!
        for sx in (-1, 1):
            add(make_cone(f"H2_AntA_{sx}", 0.045, 0.028, 0.30, (sx * 0.26, 0.02, 1.78), gm["antler"], rot=(math.radians(-12), math.radians(-sx * 36), 0)), 0.013)
            add(make_cone(f"H2_AntB_{sx}", 0.032, 0.012, 0.26, (sx * 0.38, 0.06, 1.98), gm["antler"], rot=(math.radians(-18), math.radians(-sx * 14), 0)), 0.012)
            add(make_cone(f"H2_AntTine_{sx}", 0.024, 0.008, 0.18, (sx * 0.28, -0.06, 1.94), gm["antler"], rot=(math.radians(32), math.radians(-sx * 18), 0)), 0.011)

    elif idx == 3:
        # 3: Royal Cobalt Greathelm — iconic winged silver-and-gold Paladin helm + blue plume!
        add(rp.make_dome("H3_Dome", (0.265, 0.275, 0.285), (0.0, 0.01, 1.57), gm["steel"], cut_z=-0.06), 0.015)
        add(rp.make_bevel_box("H3_Back", (0.39, 0.23, 0.25), (0.0, 0.10, 1.49), gm["steel"], bevel_w=0.04), 0.014)
        add(rp.make_bevel_box("H3_CheekR", (0.10, 0.21, 0.23), (-0.18, -0.02, 1.49), gm["steel"], bevel_w=0.025), 0.014)
        add(rp.make_bevel_box("H3_CheekL", (0.10, 0.21, 0.23), (0.18, -0.02, 1.49), gm["steel"], bevel_w=0.025), 0.014)
        add(rp.make_bevel_box("H3_Brow", (0.40, 0.29, 0.075), (0.0, -0.04, 1.62), gm["gold"], bevel_w=0.018), 0.014)
        add(rp.make_bevel_box("H3_Nose", (0.055, 0.07, 0.17), (0.0, -0.22, 1.535), gm["gold"], bevel_w=0.012), 0.0)
        add(rp.make_bevel_box("H3_Crest", (0.085, 0.38, 0.18), (0.0, 0.05, 1.85), gm["cobalt"], rot=(math.radians(-16), 0, 0), bevel_w=0.028, taper_top=0.72, taper_bot=1.15), 0.014)
        for sx in (-1, 1):
            add(rp.make_bevel_box(f"H3_Wing_{sx}", (0.048, 0.28, 0.20), (sx * 0.28, 0.08, 1.70), gm["gold"], rot=(math.radians(28), math.radians(sx * 18), math.radians(sx * 22)), bevel_w=0.012, taper_top=0.65, taper_bot=1.15), 0.013)

    elif idx == 4:
        # 4: Crimson Vanguard Visor — dark-iron & crimson closed battle visor + swept crimson horns!
        add(rp.make_dome("H4_Dome", (0.27, 0.28, 0.29), (0.0, 0.01, 1.57), gm["dark_iron"], cut_z=-0.10), 0.015)
        add(rp.make_bevel_box("H4_Back", (0.40, 0.24, 0.26), (0.0, 0.10, 1.48), gm["dark_iron"], bevel_w=0.04), 0.014)
        add(rp.make_bevel_box("H4_Visor", (0.36, 0.20, 0.22), (0.0, -0.14, 1.51), gm["crimson"], bevel_w=0.035, taper_bot=0.85), 0.014)
        add(rp.make_bevel_box("H4_Slit", (0.28, 0.06, 0.055), (0.0, -0.23, 1.56), gm["dark"], bevel_w=0.01), 0.0)
        add(rp.make_bevel_box("H4_Crest", (0.08, 0.36, 0.16), (0.0, 0.05, 1.85), gm["crimson"], rot=(math.radians(-14), 0, 0), bevel_w=0.022), 0.014)
        for sx in (-1, 1):
            add(make_cone(f"H4_Horn_{sx}", 0.068, 0.014, 0.34, (sx * 0.27, 0.02, 1.76), gm["gold"], rot=(math.radians(-16), math.radians(-sx * 38), 0)), 0.014)

    else:
        # 5: Sunforged Crown — radiant gilded paladin crown-helm + tall golden sunburst spikes + violet plume!
        add(rp.make_dome("H5_Dome", (0.265, 0.275, 0.285), (0.0, 0.01, 1.57), gm["gold"], cut_z=-0.06), 0.015)
        add(rp.make_bevel_box("H5_Back", (0.39, 0.23, 0.25), (0.0, 0.10, 1.49), gm["gold"], bevel_w=0.04), 0.014)
        add(rp.make_bevel_box("H5_Band", (0.44, 0.36, 0.095), (0.0, -0.02, 1.64), gm["gold"], bevel_w=0.02), 0.014)
        # 5 radiant golden crown spikes around the brow!
        for ang_d, h_sp in [(-68, 0.22), (-34, 0.26), (0, 0.32), (34, 0.26), (68, 0.22)]:
            ang = math.radians(ang_d)
            sx = math.sin(ang) * 0.21
            sy = -math.cos(ang) * 0.20
            add(make_cone(f"H5_Spike_{ang_d}", 0.048, 0.010, h_sp, (sx, sy, 1.78 + h_sp * 0.25), gm["gold"], rot=(math.radians(12), math.radians(-ang_d * 0.22), 0)), 0.013)
        add(rp.make_bevel_box("H5_Plume", (0.10, 0.40, 0.20), (0.0, 0.08, 1.88), gm["violet"], rot=(math.radians(-18), 0, 0), bevel_w=0.03), 0.014)

    return parts


def set_holdout_mode(body_objs, holdout_mat, saved_mats):
    """Switches base body meshes to Holdout (cuts exact 3D occlusion out of gear overlay layers!)."""
    for o in body_objs:
        saved_mats[o.name] = list(o.data.materials)
        for mod in o.modifiers:
            if mod.type == "SOLIDIFY":
                mod.show_render = False
        for i in range(len(o.data.materials)):
            o.data.materials[i] = holdout_mat


def restore_body_mats(body_objs, saved_mats):
    for o in body_objs:
        if o.name in saved_mats:
            for i, m in enumerate(saved_mats[o.name]):
                o.data.materials[i] = m
        for mod in o.modifiers:
            if mod.type == "SOLIDIFY":
                mod.show_render = True


def render_gear_24x24_atlas(root_obj, clips, out_path: str, tmp_dir: str):
    """
    Renders all 576 frames (8 dirs x 72 frames across all 7 clips) into a single exact
    24x24 (3072x3072) PNG atlas! Uses Holdout depth clipping (no 2D outer ink dilation so
    occluded edges against the arm/neck stay razor-clean with zero dark seam!).
    """
    scene = bpy.context.scene
    old_samples = getattr(scene.eevee, "taa_render_samples", 16) if hasattr(scene, "eevee") else 16
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 8

    os.makedirs(tmp_dir, exist_ok=True)
    tmp_png = os.path.join(tmp_dir, "_gear_frame.png")
    cell = 128
    atlas = np.zeros((24 * cell, 24 * cell, 4), dtype=np.uint8)

    # Pre-build linear 72-frame timeline index list
    frame_seq = []
    for cname, expected_n in CLIP_ORDER:
        f_start, f_count = clips[cname]
        assert f_count == expected_n
        for ci in range(f_count):
            frame_seq.append(f_start + ci)

    for d_idx, (_dname, deg) in enumerate(studio.DIRECTIONS_8):
        root_obj.rotation_euler[2] = math.radians(deg)
        for f_lin, frame_num in enumerate(frame_seq):
            scene.frame_set(frame_num)
            scene.render.filepath = tmp_png
            bpy.ops.render.render(write_still=True)
            raw = studio.load_rgba_uint8(tmp_png)
            img128 = studio.downsample_and_ink(raw, add_outer_ink=False)
            idx = d_idx * 72 + f_lin
            row = idx // 24
            col = idx % 24
            atlas[row * cell : (row + 1) * cell, col * cell : (col + 1) * cell] = img128

    root_obj.rotation_euler[2] = 0.0
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = old_samples
    studio.save_rgba_uint8(atlas, out_path)


def render_preview_qa(root_obj, arm_obj, body_objs, clips, gm, holdout_mat):
    """
    Fast ~12s visual QA sheet over live Plains grass showing:
    - Row 0: Bare Unhelmeted Base Paladin + 7 Distinct 3D Weapons composited with Holdout in SE view!
    - Row 1: All 6 Distinct 3D Helmets composited onto Base Paladin in SE view + W & N back views!
    """
    scene = bpy.context.scene
    tmp_dir = os.path.join(REPO_ROOT, "scripts", "render3d", "_tmp_gear")
    os.makedirs(tmp_dir, exist_ok=True)
    tmp_png = os.path.join(tmp_dir, "_qa_frame.png")
    idle_f = clips["idle"][0]

    def snap(deg: float, outer_ink: bool):
        root_obj.rotation_euler[2] = math.radians(deg)
        scene.frame_set(idle_f)
        scene.render.filepath = tmp_png
        bpy.ops.render.render(write_still=True)
        return studio.downsample_and_ink(studio.load_rgba_uint8(tmp_png), add_outer_ink=outer_ink)

    # Render base Paladin in SE (45 deg), S (0 deg), W (-90 deg), N (180 deg)
    base_se = snap(45.0, True)
    base_s = snap(0.0, True)
    base_n = snap(180.0, True)

    saved = {}
    set_holdout_mode(body_objs, holdout_mat, saved)

    wep_se = []
    for wi in range(7):
        parts = build_weapon(wi, arm_obj, gm)
        wep_se.append(snap(45.0, False))
        for p in parts:
            bpy.data.objects.remove(p, do_unlink=True)

    helm_se = []
    helm_s = []
    helm_n = []
    for hi in range(6):
        parts = build_helmet(hi, arm_obj, gm)
        helm_se.append(snap(45.0, False))
        if hi in (0, 2, 5):
            helm_s.append((hi, snap(0.0, False)))
            helm_n.append((hi, snap(180.0, False)))
        for p in parts:
            bpy.data.objects.remove(p, do_unlink=True)

    restore_body_mats(body_objs, saved)
    root_obj.rotation_euler[2] = 0.0

    # Assemble 8 x 3 QA sheet over live Plains grass
    cell = 128
    W, H = 8 * cell, 3 * cell
    canvas = np.zeros((H, W, 4), dtype=np.uint8)
    canvas[:, :] = np.array([58, 96, 46, 255], dtype=np.uint8)
    tile_path = os.path.join(REPO_ROOT, "src", "assets", "iso", "plains", "floor_0.png")
    if os.path.exists(tile_path):
        tile = studio.load_rgba_uint8(tile_path)
        th, tw, _ = tile.shape
        for ri in range(-2, H // (th // 2) + 3):
            ox = (tw // 2) if (ri % 2 != 0) else 0
            for ci in range(-1, W // tw + 2):
                studio.alpha_blit(canvas, tile, ci * tw + ox - tw // 2, ri * (th // 2) - th // 2)

    # Row 0: Bare Base Paladin + Weapons 0..6 composited over Base SE!
    studio.alpha_blit(canvas, base_se, 0, 0)
    for wi in range(7):
        studio.alpha_blit(canvas, base_se, (wi + 1) * cell, 0)
        studio.alpha_blit(canvas, wep_se[wi], (wi + 1) * cell, 0)

    # Row 1: Helmets 0..5 composited over Base SE + Weapon 5 Warhammer + Helmet 5 Crown combo + Bare S!
    for hi in range(6):
        studio.alpha_blit(canvas, base_se, hi * cell, cell)
        studio.alpha_blit(canvas, helm_se[hi], hi * cell, cell)
    # Col 6: Full Combo (Warhammer + Sunforged Crown!)
    studio.alpha_blit(canvas, base_se, 6 * cell, cell)
    studio.alpha_blit(canvas, wep_se[5], 6 * cell, cell)
    studio.alpha_blit(canvas, helm_se[5], 6 * cell, cell)
    # Col 7: Full Combo (Astral Greatsword + Sylvan Antler Helm!)
    studio.alpha_blit(canvas, base_se, 7 * cell, cell)
    studio.alpha_blit(canvas, wep_se[6], 7 * cell, cell)
    studio.alpha_blit(canvas, helm_se[2], 7 * cell, cell)

    # Row 2: Front (S) & Back (N) Holdout check for Bare, Hood(0), Sylvan(2), Crown(5)
    studio.alpha_blit(canvas, base_s, 0, 2 * cell)
    studio.alpha_blit(canvas, base_n, cell, 2 * cell)
    for k, (hi, img_s) in enumerate(helm_s):
        studio.alpha_blit(canvas, base_s, (2 + k * 2) * cell, 2 * cell)
        studio.alpha_blit(canvas, img_s, (2 + k * 2) * cell, 2 * cell)
        studio.alpha_blit(canvas, base_n, (3 + k * 2) * cell, 2 * cell)
        studio.alpha_blit(canvas, helm_n[k][1], (3 + k * 2) * cell, 2 * cell)

    qa_path = os.path.join(
        os.environ.get(
            "QA_OUT_DIR",
            r"C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch",
        ),
        "qa_paladin_modular_gear.png",
    )
    studio.save_rgba_uint8(canvas, qa_path)
    print(f"[modular] Preview QA sheet written to {qa_path}")


def main():
    t0 = time.time()
    preview_only = "--preview-qa" in sys.argv
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.56, focus_z=1.00)
    root_empty, arm_obj = rp.build_paladin_rig()
    gm = build_shared_gear_materials()
    body_objs = convert_paladin_to_bare_base(arm_obj, gm)
    clips = rp.bake_all_animations(arm_obj)
    holdout_mat = make_holdout_material()

    render_preview_qa(root_empty, arm_obj, body_objs, clips, gm, holdout_mat)
    if preview_only:
        print(f"[modular] Preview done in {time.time() - t0:.1f}s")
        return

    hero_dir = os.path.join(REPO_ROOT, "src", "assets", "iso", "heroes")
    gear_dir = os.path.join(hero_dir, "gear")
    tmp_dir = os.path.join(REPO_ROOT, "scripts", "render3d", "_tmp_gear")
    os.makedirs(gear_dir, exist_ok=True)

    # 1. Re-render Base Unhelmeted Empty-Hand Paladin color strips (7 clips)
    for cname, _n in CLIP_ORDER:
        f_start, f_count = clips[cname]
        c0 = time.time()
        out_path = os.path.join(hero_dir, f"paladin_3d_{cname}.png")
        print(f"[modular] Base Paladin paladin_3d_{cname}...")
        studio.render_clip_strip(root_empty, f_start, f_count, out_path, tmp_dir, final_size=128)
        print(f"[modular] Saved {out_path} in {time.time() - c0:.1f}s")

    # 2. Re-render exact 5-slot Base Masks (Chest, Gloves, Boots — Helmet/Weapon now 3D Holdout layers!)
    saved_base = {}
    for o in body_objs:
        saved_base[o.name] = list(o.data.materials)
    rp.apply_slot_id_materials()
    for cname, _n in CLIP_ORDER:
        f_start, f_count = clips[cname]
        mask_path = os.path.join(hero_dir, f"paladin_3d_{cname}_mask.png")
        studio.render_mask_strip(root_empty, f_start, f_count, mask_path, tmp_dir, final_size=128)
    restore_body_mats(body_objs, saved_base)

    # 3. Switch Base Body to Blender Holdout and render all 7 Weapons + 6 Helmets as 24x24 atlases!
    saved_hold = {}
    set_holdout_mode(body_objs, holdout_mat, saved_hold)

    for wi in range(7):
        w0 = time.time()
        parts = build_weapon(wi, arm_obj, gm)
        out_path = os.path.join(gear_dir, f"paladin_wep_{wi}.png")
        print(f"[modular] Rendering 24x24 Holdout atlas paladin_wep_{wi}...")
        render_gear_24x24_atlas(root_empty, clips, out_path, tmp_dir)
        for p in parts:
            bpy.data.objects.remove(p, do_unlink=True)
        print(f"[modular] Saved {out_path} in {time.time() - w0:.1f}s")

    for hi in range(6):
        h0 = time.time()
        parts = build_helmet(hi, arm_obj, gm)
        out_path = os.path.join(gear_dir, f"paladin_helm_{hi}.png")
        print(f"[modular] Rendering 24x24 Holdout atlas paladin_helm_{hi}...")
        render_gear_24x24_atlas(root_empty, clips, out_path, tmp_dir)
        for p in parts:
            bpy.data.objects.remove(p, do_unlink=True)
        print(f"[modular] Saved {out_path} in {time.time() - h0:.1f}s")

    print(f"[modular] ALL 13 modular 3D gear atlases + base Paladin rendered in {time.time() - t0:.1f}s!")


if __name__ == "__main__":
    main()
