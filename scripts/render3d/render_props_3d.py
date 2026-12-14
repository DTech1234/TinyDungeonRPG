"""
RTX 4090 Blender 5.3.1 Pipeline: 3D-to-2D Animated Interactive World Props (Phase C.5d).

Renders vibrant 16-bit cel-shaded 2:1 isometric sprite strips with crisp dark ink outlines for:
  1. chest_3d.png      (10f @ 128px) - Banded oak & gold chest: closed -> lid burst open + treasure spill
  2. trap_3d.png       (12f @ 128px) - 2:1 diamond floor plate: retracted -> telegraph -> snapping steel spikes
  3. fountain_3d.png   (12f @ 128px) - Carved stone tiered basin: seamless cascading waterfalls & glowing ripples
  4. loot_3d_potion.png (12f @ 96px) - 360-deg spinning faceted ruby healing potion flask
  5. loot_3d_weapon.png (12f @ 96px) - 360-deg spinning heroic broadsword with golden crossguard
  6. loot_3d_helm.png   (12f @ 96px) - 360-deg spinning crested knight greathelm
  7. loot_3d_armor.png  (12f @ 96px) - 360-deg spinning gilded breastplate & pauldrons
  8. loot_3d_boots.png  (12f @ 96px) - 360-deg spinning armored sabaton boots

Also composites a full terrain-backed QA contact sheet over live Plains grass!

Usage:
  blender --background --python scripts/render3d/render_props_3d.py -- all
  blender --background --python scripts/render3d/render_props_3d.py -- chest trap fountain
"""

import math
import os
import sys
import time
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import iso_studio as studio


# --- Clean Geometry Helpers ---

def link_obj(name, mesh, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), ink_mat=None, ink_thick=0.016):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    if parent is not None:
        obj.parent = parent
    if mat is not None:
        obj.data.materials.append(mat)
    if ink_mat is not None and ink_thick > 0:
        studio.add_ink_outline(obj, ink_mat, thickness=ink_thick)
    return obj


def make_box(name, size, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.025, ink_mat=None, ink_thick=0.015):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    return link_obj(name, mesh, mat, parent, loc, rot, (1, 1, 1), ink_mat, ink_thick)


def make_cyl(name, r1, r2, depth, segs, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, ink_mat=None, ink_thick=0.014):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = segs >= 12
    return link_obj(name, mesh, mat, parent, loc, rot, (1, 1, 1), ink_mat, ink_thick)


def make_sphere(name, r, segs, rings, mat, parent=None, loc=(0, 0, 0), scale=(1, 1, 1), ink_mat=None, ink_thick=0.014):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    return link_obj(name, mesh, mat, parent, loc, (0, 0, 0), (1, 1, 1), ink_mat, ink_thick)


def make_torus(name, major_r, minor_r, maj_seg, min_seg, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), ink_mat=None, ink_thick=0.012):
    bm = bmesh.new()
    rings = []
    for i in range(maj_seg):
        theta = (i / maj_seg) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_seg):
            phi = (j / min_seg) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            rr = major_r + minor_r * cp
            v = bm.verts.new((rr * ct, rr * st, minor_r * sp))
            ring.append(v)
        rings.append(ring)
    for i in range(maj_seg):
        r0 = rings[i]
        r1 = rings[(i + 1) % maj_seg]
        for j in range(min_seg):
            jn = (j + 1) % min_seg
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    return link_obj(name, mesh, mat, parent, loc, rot, (1, 1, 1), ink_mat, ink_thick)


def make_emissive_mat(name, rgb, strength=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (rgb[0] ** 2.2, rgb[1] ** 2.2, rgb[2] ** 2.2, 1.0)
    emit.inputs["Strength"].default_value = strength
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_palette():
    """Shared vibrant 16-bit fantasy material library matching Paladin & Nano Banana biomes."""
    return {
        "ink": studio.make_ink_outline_material("Ink", (0.07, 0.06, 0.11)),
        "wood": studio.make_toon_material("OakWood", (0.28, 0.14, 0.07), (0.50, 0.27, 0.13), (0.72, 0.43, 0.21)),
        "wood_dark": studio.make_toon_material("DarkOak", (0.16, 0.08, 0.04), (0.30, 0.16, 0.08), (0.45, 0.25, 0.13)),
        "gold": studio.make_toon_material("Gold", (0.54, 0.34, 0.08), (0.88, 0.65, 0.16), (1.0, 0.88, 0.36), (1.0, 0.99, 0.82), 0.80, 0.25),
        "iron": studio.make_toon_material("Iron", (0.16, 0.19, 0.25), (0.32, 0.36, 0.44), (0.54, 0.59, 0.68), (0.85, 0.90, 0.98), 0.86, 0.35),
        "steel": studio.make_toon_material("Steel", (0.34, 0.42, 0.56), (0.64, 0.74, 0.86), (0.88, 0.93, 0.99), (1.0, 1.0, 1.0), 0.78, 0.22),
        "stone": studio.make_toon_material("Stone", (0.26, 0.28, 0.36), (0.48, 0.51, 0.58), (0.72, 0.74, 0.80)),
        "stone_dark": studio.make_toon_material("StoneDark", (0.13, 0.14, 0.20), (0.24, 0.26, 0.33), (0.38, 0.40, 0.48)),
        "stone_warm": studio.make_toon_material("StoneWarm", (0.34, 0.35, 0.40), (0.60, 0.61, 0.63), (0.84, 0.84, 0.82)),
        "moss": studio.make_toon_material("Moss", (0.14, 0.34, 0.16), (0.27, 0.56, 0.26), (0.46, 0.78, 0.36)),
        "water": studio.make_toon_material("Water", (0.08, 0.42, 0.68), (0.22, 0.74, 0.92), (0.62, 0.95, 1.0), (0.95, 1.0, 1.0), 0.82, 0.15),
        "water_foam": make_emissive_mat("WaterFoam", (0.82, 0.98, 1.0), 1.15),
        "ruby": studio.make_toon_material("Ruby", (0.48, 0.06, 0.10), (0.86, 0.14, 0.18), (1.0, 0.42, 0.40), (1.0, 0.90, 0.88), 0.78, 0.18),
        "sapphire": studio.make_toon_material("Sapphire", (0.08, 0.20, 0.56), (0.18, 0.48, 0.94), (0.50, 0.82, 1.0), (0.92, 0.98, 1.0), 0.80, 0.18),
        "emerald": studio.make_toon_material("Emerald", (0.06, 0.36, 0.18), (0.16, 0.72, 0.34), (0.48, 0.96, 0.56), (0.90, 1.0, 0.92), 0.80, 0.18),
        "royal_blue": studio.make_toon_material("RoyalBlue", (0.09, 0.22, 0.50), (0.18, 0.44, 0.84), (0.38, 0.68, 0.98)),
        "leather": studio.make_toon_material("Leather", (0.22, 0.12, 0.07), (0.42, 0.24, 0.13), (0.62, 0.38, 0.22)),
        "cork": studio.make_toon_material("Cork", (0.42, 0.26, 0.14), (0.68, 0.46, 0.26), (0.86, 0.66, 0.42)),
        "crimson_tip": studio.make_toon_material("CrimsonTip", (0.42, 0.06, 0.08), (0.76, 0.12, 0.14), (0.96, 0.28, 0.26), (1.0, 0.72, 0.70), 0.84, 0.28),
        "glow_gold": make_emissive_mat("GlowGold", (1.0, 0.92, 0.52), 1.35),
        "hole_dark": make_emissive_mat("HoleDark", (0.05, 0.05, 0.09), 1.0),
    }


def key_trs(obj, frame, loc=None, rot_deg=None, scale=None):
    if loc is not None:
        obj.location = loc
        obj.keyframe_insert("location", frame=frame)
    if rot_deg is not None:
        obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        obj.keyframe_insert("rotation_euler", frame=frame)
    if scale is not None:
        obj.scale = scale
        obj.keyframe_insert("scale", frame=frame)


# =====================================================================
# 1. TREASURE CHEST (10 frames @ 128px): closed -> lid burst -> open
# =====================================================================
def build_chest():
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.35, focus_z=0.58)
    m = make_palette()

    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)

    body_pivot = bpy.data.objects.new("ChestBody", None)
    bpy.context.scene.collection.objects.link(body_pivot)
    body_pivot.parent = root
    # Classic 3/4 isometric SE facing so front clasp, vaulted lid, and spilling gold read crisply
    body_pivot.rotation_euler = (0.0, 0.0, math.radians(34.0))

    W, D, H = 1.18, 0.76, 0.56
    # Main wooden chest body + recessed dark interior cavity
    make_box("ChestBase", (W, D, H), m["wood"], body_pivot, (0, 0, H * 0.5), bevel=0.03, ink_mat=m["ink"], ink_thick=0.018)
    make_box("ChestRim", (W + 0.06, D + 0.06, 0.08), m["gold"], body_pivot, (0, 0, H - 0.02), bevel=0.015, ink_mat=m["ink"], ink_thick=0.012)
    make_box("ChestFeetRim", (W + 0.05, D + 0.05, 0.09), m["iron"], body_pivot, (0, 0, 0.045), bevel=0.015, ink_mat=m["ink"], ink_thick=0.012)

    # Vertical gold-iron straps on front/back & corner brackets
    for sx in (-0.42, 0.0, 0.42):
        sw = 0.11 if sx != 0 else 0.08
        make_box(f"Strap_{sx}", (sw, D + 0.05, H - 0.04), m["gold"], body_pivot, (sx, 0, H * 0.5), bevel=0.01, ink_mat=m["ink"], ink_thick=0.008)
    for sx in (-W * 0.5, W * 0.5):
        make_torus(f"Handle_{sx}", 0.10, 0.026, 14, 8, m["iron"], body_pivot, (sx + (0.03 if sx > 0 else -0.03), 0, H * 0.52), (0, math.radians(90), 0), ink_mat=m["ink"], ink_thick=0.008)

    # Ornate front gold lockplate
    make_box("LockPlate", (0.24, 0.06, 0.24), m["gold"], body_pivot, (0, -D * 0.5 - 0.025, H - 0.06), bevel=0.015, ink_mat=m["ink"], ink_thick=0.01)
    make_box("Keyhole", (0.05, 0.03, 0.09), m["hole_dark"], body_pivot, (0, -D * 0.5 - 0.055, H - 0.08), bevel=0.0)

    # Treasure hoard inside (coins mound + faceted gems + burst glow core)
    hoard = bpy.data.objects.new("TreasureHoard", None)
    bpy.context.scene.collection.objects.link(hoard)
    hoard.parent = body_pivot
    hoard.location = (0, 0, H * 0.85)
    make_sphere("CoinMound", 0.42, 18, 12, m["gold"], hoard, (0, 0, 0.0), (1.15, 0.68, 0.48), ink_mat=m["ink"], ink_thick=0.01)
    # Individual chunky coins & sparkling ruby/sapphire/emerald gems
    coin_offsets = [(-0.30, -0.10, 0.12), (-0.12, -0.15, 0.18), (0.14, -0.12, 0.17), (0.32, -0.06, 0.13), (0.0, 0.04, 0.22), (-0.22, 0.06, 0.16), (0.22, 0.08, 0.15)]
    for i, (cx, cy, cz) in enumerate(coin_offsets):
        make_cyl(f"Coin_{i}", 0.08, 0.08, 0.035, 10, m["gold"], hoard, (cx, cy, cz), (math.radians(15 * (i % 3 - 1)), math.radians(18 * ((i + 1) % 3 - 1)), 0))
    make_sphere("GemRuby", 0.11, 8, 6, m["ruby"], hoard, (-0.16, -0.06, 0.22), (1.0, 0.9, 1.15), ink_mat=m["ink"], ink_thick=0.008)
    make_sphere("GemSapphire", 0.10, 8, 6, m["sapphire"], hoard, (0.18, -0.04, 0.21), (1.0, 0.9, 1.15), ink_mat=m["ink"], ink_thick=0.008)
    make_sphere("GemEmerald", 0.09, 8, 6, m["emerald"], hoard, (0.02, -0.16, 0.19), (1.0, 0.9, 1.1), ink_mat=m["ink"], ink_thick=0.008)

    # Golden light spill burst orb that blooms when chest opens!
    burst_glow = make_sphere("BurstGlow", 0.28, 14, 10, m["glow_gold"], hoard, (0, -0.02, 0.24), (1.1, 0.75, 0.65))

    # Vaulted arched lid pivoted at back top hinge (y = +D/2, z = H)
    lid_pivot = bpy.data.objects.new("LidPivot", None)
    bpy.context.scene.collection.objects.link(lid_pivot)
    lid_pivot.parent = body_pivot
    lid_pivot.location = (0, D * 0.5, H)

    # Half-cylinder vaulted oak lid + curved gold bands
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=D * 0.5, radius2=D * 0.5, depth=W)
    for v in bm.verts:
        # Rotate cylinder axis from Z to X: (x,y,z) -> (z, x, y)
        nx, ny, nz = v.co.z, v.co.x, v.co.y
        if nz < 0:
            nz = 0.0
        v.co = Vector((nx, ny - D * 0.5, nz))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lid_mesh = bpy.data.meshes.new("VaultedLid")
    bm.to_mesh(lid_mesh)
    bm.free()
    for p in lid_mesh.polygons:
        p.use_smooth = True
    link_obj("VaultedLid", lid_mesh, m["wood"], lid_pivot, ink_mat=m["ink"], ink_thick=0.018)

    # Gold vaulted bands over the lid
    for sx in (-0.42, 0.0, 0.42):
        bw = 0.12 if sx != 0 else 0.09
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=D * 0.535, radius2=D * 0.535, depth=bw)
        for v in bm.verts:
            nx, ny, nz = v.co.z, v.co.x, v.co.y
            if nz < -0.02:
                nz = -0.02
            v.co = Vector((nx + sx, ny - D * 0.5, nz))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh_m = bpy.data.meshes.new(f"LidBand_{sx}")
        bm.to_mesh(bmesh_m)
        bm.free()
        for p in bmesh_m.polygons:
            p.use_smooth = True
        link_obj(f"LidBand_{sx}", bmesh_m, m["gold"], lid_pivot, ink_mat=m["ink"], ink_thick=0.008)

    # Animate 10 frames (frames 1..10): closed -> squash -> lid swings UP & BACK (-X) + glow -> settle open
    keys = [
        # (lid_deg, body_z, sx, sy, sz, hoard_z, glow_s)
        (  0.0, 0.00, 1.00, 1.00, 1.00, 0.26, 0.01),  # f0: Closed resting
        ( -3.0, 0.00, 1.08, 1.07, 0.88, 0.26, 0.01),  # f1: Squash anticipation
        (-36.0, 0.09, 0.94, 0.95, 1.09, 0.44, 0.55),  # f2: Lid pops upward!
        (-78.0, 0.15, 0.97, 0.97, 1.05, 0.52, 0.95),  # f3: Lid flying wide + golden light!
        (-106.0, 0.10, 1.02, 1.01, 0.98, 0.55, 1.05), # f4: Peak treasure gleam
        (-116.0, 0.02, 1.05, 1.04, 0.94, 0.54, 0.72), # f5: Lid overshoot + land squash
        (-104.0, 0.00, 1.02, 1.02, 0.98, 0.52, 0.40), # f6: Spring rebound
        ( -96.0, 0.00, 0.99, 0.99, 1.01, 0.50, 0.18), # f7: Settle
        (-101.0, 0.00, 1.00, 1.00, 1.00, 0.49, 0.06), # f8: Nearly settled
        ( -99.0, 0.00, 1.00, 1.00, 1.00, 0.49, 0.01), # f9: Open resting full of gold
    ]
    for i, (ld, bz, sx, sy, sz, hz, gs) in enumerate(keys, start=1):
        key_trs(body_pivot, i, loc=(0, 0, bz), rot_deg=(0, 0, 34.0), scale=(sx, sy, sz))
        key_trs(lid_pivot, i, rot_deg=(ld, 0, 0))
        key_trs(hoard, i, loc=(0, 0, hz))
        key_trs(burst_glow, i, scale=(gs * 1.15, gs * 0.75, gs * 0.75))

    bpy.context.scene.frame_end = 10
    return root, 10, 128


# =====================================================================
# 2. SNAPPING SPIKE TRAP (12 frames @ 128px): 2:1 diamond floor plate
# =====================================================================
def build_trap():
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.30, focus_z=0.30)
    m = make_palette()

    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)

    # Rotate 45 deg so square floor plate aligns EXACTLY as a 2:1 isometric diamond!
    plate = bpy.data.objects.new("TrapPlate", None)
    bpy.context.scene.collection.objects.link(plate)
    plate.parent = root
    plate.rotation_euler = (0.0, 0.0, math.radians(45.0))

    # Beveled recessed stone slab + iron frame + corner rivets
    make_box("SlabOuter", (1.28, 1.28, 0.11), m["stone_dark"], plate, (0, 0, 0.055), bevel=0.025, ink_mat=m["ink"], ink_thick=0.016)
    make_box("SlabInner", (1.10, 1.10, 0.12), m["stone"], plate, (0, 0, 0.062), bevel=0.015, ink_mat=m["ink"], ink_thick=0.008)
    for rx in (-0.54, 0.54):
        for ry in (-0.54, 0.54):
            make_cyl(f"Rivet_{rx}_{ry}", 0.055, 0.055, 0.06, 8, m["gold"], plate, (rx, ry, 0.125))

    # 3x3 grid of sockets + animated steel spikes anchored flush inside the stone slab (never pokes underneath!)
    spikes_pivot = bpy.data.objects.new("SpikesPivot", None)
    bpy.context.scene.collection.objects.link(spikes_pivot)
    spikes_pivot.parent = plate
    spikes_pivot.location = (0, 0, 0.115)

    grid = (-0.34, 0.0, 0.34)
    for ix, sx in enumerate(grid):
        for iy, sy in enumerate(grid):
            # Dark socket hole + iron collar ring
            make_cyl(f"Hole_{ix}_{iy}", 0.115, 0.115, 0.02, 12, m["hole_dark"], plate, (sx, sy, 0.122))
            make_torus(f"Collar_{ix}_{iy}", 0.115, 0.024, 12, 6, m["iron"], plate, (sx, sy, 0.128))
            # Tall 4-sided faceted steel spear spike + crimson battle tip (base at z=0 in spikes_pivot space)
            make_cyl(f"SpikeBase_{ix}_{iy}", 0.095, 0.032, 0.54, 4, m["steel"], spikes_pivot, (sx, sy, 0.27), (0, 0, math.radians(45)), ink_mat=m["ink"], ink_thick=0.012)
            make_cyl(f"SpikeTip_{ix}_{iy}", 0.036, 0.004, 0.24, 4, m["crimson_tip"], spikes_pivot, (sx, sy, 0.64), (0, 0, math.radians(45)), ink_mat=m["ink"], ink_thick=0.008)

    # 12-frame mechanical cycle via clean Z-extension from inside sockets (zero underside poke!):
    # f0..f2 safe retracted, f3..f5 telegraph peek+rattle, f6..f9 armed snapped up, f10..f11 retract
    sz_keys = [
        0.04,  # f0: Safe flush
        0.04,  # f1: Safe flush
        0.06,  # f2: Safe barely stirring
        0.28,  # f3: Telegraph tips peeking!
        0.38,  # f4: Telegraph rattle higher!
        0.30,  # f5: Telegraph recoil before snap!
        1.08,  # f6: SNAP UP overshoot!
        0.98,  # f7: Armed full height
        1.00,  # f8: Armed gleam
        0.96,  # f9: Armed hold
        0.52,  # f10: Retracting fast
        0.16,  # f11: Nearly tucked
    ]
    for i, sz in enumerate(sz_keys, start=1):
        key_trs(spikes_pivot, i, loc=(0, 0, 0.115), scale=(1.0, 1.0, sz))

    bpy.context.scene.frame_end = 12
    return root, 12, 128


# =====================================================================
# 3. SHIMMERING HEALING FOUNTAIN (12f @ 128px): seamless water loop
# =====================================================================
def build_fountain():
    studio.clear_scene()
    studio.setup_studio(render_size=256, ortho_scale=2.55, focus_z=0.72)
    m = make_palette()

    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)

    base = bpy.data.objects.new("FountainBase", None)
    bpy.context.scene.collection.objects.link(base)
    base.parent = root
    base.rotation_euler = (0.0, 0.0, math.radians(22.5))

    # Stepped octagonal carved fantasy stone basin + gold inlay + moss accents
    make_cyl("Plinth", 0.94, 0.88, 0.16, 8, m["stone_dark"], base, (0, 0, 0.08), ink_mat=m["ink"], ink_thick=0.016)
    make_cyl("BasinOuter", 0.84, 0.88, 0.34, 8, m["stone_warm"], base, (0, 0, 0.30), ink_mat=m["ink"], ink_thick=0.016)
    make_torus("BasinRim", 0.82, 0.095, 8, 8, m["stone_warm"], base, (0, 0, 0.48), ink_mat=m["ink"], ink_thick=0.014)
    make_torus("GoldTrim", 0.85, 0.032, 8, 6, m["gold"], base, (0, 0, 0.36))

    # Glowing crystal-aqua water pool inside the basin
    make_cyl("WaterPool", 0.76, 0.76, 0.06, 16, m["water"], base, (0, 0, 0.44))

    # Moss clusters hugging the stone base
    for ang_deg, rr in ((20, 0.86), (135, 0.84), (245, 0.85)):
        a = math.radians(ang_deg)
        make_sphere(f"Moss_{ang_deg}", 0.16, 10, 8, m["moss"], base, (math.cos(a) * rr, math.sin(a) * rr, 0.18), (1.2, 0.9, 0.55), ink_mat=m["ink"], ink_thick=0.01)

    # Central sculpted pedestal + upper bowl + glowing aqua healing crystal orb!
    make_cyl("Pillar", 0.24, 0.18, 0.62, 8, m["stone_warm"], base, (0, 0, 0.72), ink_mat=m["ink"], ink_thick=0.014)
    make_cyl("UpperBowl", 0.20, 0.44, 0.22, 8, m["stone_warm"], base, (0, 0, 1.04), ink_mat=m["ink"], ink_thick=0.014)
    make_cyl("UpperWater", 0.38, 0.38, 0.05, 14, m["water"], base, (0, 0, 1.13))
    make_cyl("SpoutCap", 0.14, 0.10, 0.18, 8, m["gold"], base, (0, 0, 1.24), ink_mat=m["ink"], ink_thick=0.01)
    orb = make_sphere("HealOrb", 0.18, 12, 10, m["water"], base, (0, 0, 1.48), (0.95, 0.95, 1.25), ink_mat=m["ink"], ink_thick=0.012)

    # 2 animated concentric expanding water ripples on the lower pool
    ripples = [
        make_torus(f"Ripple_{k}", 0.35, 0.025, 20, 6, m["water_foam"], base, (0, 0, 0.48))
        for k in range(2)
    ]

    # 4 arched waterfalls pouring out of UpperBowl (4 streams x 5 flowing droplets each!)
    stream_drops = []
    for s_idx in range(4):
        ang = math.radians(s_idx * 90.0 + 22.5)
        ca, sa = math.cos(ang), math.sin(ang)
        for d_idx in range(5):
            drop = make_sphere(f"Drop_{s_idx}_{d_idx}", 0.068, 8, 6, m["water"] if d_idx % 2 == 0 else m["water_foam"], base, (0, 0, 0.8), (0.85, 0.85, 1.35))
            stream_drops.append((drop, ca, sa, d_idx / 5.0))

    # 4 rising luminous healing mist sparkles around the orb
    motes = []
    for k in range(4):
        ang = math.radians(k * 90.0 + 45.0)
        mote = make_sphere(f"Mote_{k}", 0.048, 8, 6, m["water_foam"], base, (0, 0, 1.0))
        motes.append((mote, ang, k / 4.0))

    # Seamless 12-frame loop!
    nf = 12
    for i in range(nf):
        f = i + 1
        u = i / nf  # 0 .. 11/12
        # Floating orb gentle hover + spin
        key_trs(orb, f, loc=(0, 0, 1.48 + 0.06 * math.sin(u * math.tau)), rot_deg=(0, 0, u * 360.0))

        # Expanding concentric water ripples
        for k, rip in enumerate(ripples):
            phase = (u + k * 0.5) % 1.0
            sc = 0.45 + phase * 1.45
            thick = max(0.2, 1.0 - abs(phase - 0.5) * 1.8)
            key_trs(rip, f, loc=(0, 0, 0.475), scale=(sc, sc, thick))

        # Flowing parabolic waterfall arcs
        for drop, ca, sa, offset in stream_drops:
            p = (u + offset) % 1.0
            r = 0.34 + p * 0.30
            z = 1.12 - (p * p) * 0.65
            sz = 0.75 + 0.45 * math.sin(p * math.pi)
            key_trs(drop, f, loc=(ca * r, sa * r, z), scale=(0.85 * sz, 0.85 * sz, 1.35 * sz))

        # Rising healing mist sparkles
        for mote, ang, offset in motes:
            p = (u + offset) % 1.0
            rr = 0.52 - 0.14 * p
            a = ang + p * 0.9
            z = 0.54 + p * 1.08
            sc = max(0.05, math.sin(p * math.pi))
            key_trs(mote, f, loc=(math.cos(a) * rr, math.sin(a) * rr, z), scale=(sc, sc, sc))

    bpy.context.scene.frame_end = nf
    return root, nf, 128


# =====================================================================
# 4-8. SPINNING 3D GROUND LOOT TURNTABLES (12f x 360 deg @ 96px)
# =====================================================================
def animate_turntable_bob(spin_obj, nf=12, base_z=0.58, tilt_deg=0.0):
    for i in range(nf):
        f = i + 1
        u = i / nf
        bob = 0.075 * math.sin(u * math.tau)
        key_trs(spin_obj, f, loc=(0, 0, base_z + bob), rot_deg=(tilt_deg, 0.0, u * 360.0))
    bpy.context.scene.frame_end = nf


def build_loot_potion():
    studio.clear_scene()
    studio.setup_studio(render_size=192, ortho_scale=1.75, focus_z=0.58)
    m = make_palette()
    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)
    spin = bpy.data.objects.new("SpinLoot", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = root

    # Plump faceted ruby crystal flask + golden collar + cork stopper
    make_sphere("FlaskBody", 0.36, 10, 8, m["ruby"], spin, (0, 0, -0.05), (1.0, 0.86, 0.98), ink_mat=m["ink"], ink_thick=0.022)
    make_torus("FlaskBelt", 0.34, 0.036, 12, 6, m["gold"], spin, (0, 0, -0.04), ink_mat=m["ink"], ink_thick=0.01)
    make_cyl("FlaskNeck", 0.13, 0.15, 0.22, 10, m["steel"], spin, (0, 0, 0.32), ink_mat=m["ink"], ink_thick=0.016)
    make_torus("FlaskLip", 0.155, 0.036, 12, 6, m["gold"], spin, (0, 0, 0.42), ink_mat=m["ink"], ink_thick=0.01)
    make_cyl("Cork", 0.11, 0.13, 0.16, 10, m["cork"], spin, (0, 0, 0.52), ink_mat=m["ink"], ink_thick=0.014)

    animate_turntable_bob(spin, nf=12, base_z=0.56, tilt_deg=12.0)
    return root, 12, 96


def build_loot_weapon():
    studio.clear_scene()
    studio.setup_studio(render_size=192, ortho_scale=1.52, focus_z=0.68)
    m = make_palette()
    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)
    spin = bpy.data.objects.new("SpinLoot", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = root

    tilt = bpy.data.objects.new("SwordTilt", None)
    bpy.context.scene.collection.objects.link(tilt)
    tilt.parent = spin
    tilt.rotation_euler = (0.0, math.radians(-24.0), 0.0)

    # Chamfered broadsword blade + fuller + golden crossguard + leather hilt + ruby pommel
    bm = bmesh.new()
    # Diamond-profile tapered sword blade (length 0.96)
    v_b = [bm.verts.new((-0.11, 0, -0.10)), bm.verts.new((0, -0.042, -0.10)), bm.verts.new((0.11, 0, -0.10)), bm.verts.new((0, 0.042, -0.10))]
    v_m = [bm.verts.new((-0.095, 0, 0.56)), bm.verts.new((0, -0.036, 0.56)), bm.verts.new((0.095, 0, 0.56)), bm.verts.new((0, 0.036, 0.56))]
    v_tip = bm.verts.new((0, 0, 0.80))
    for i in range(4):
        inext = (i + 1) % 4
        bm.faces.new((v_b[i], v_b[inext], v_m[inext], v_m[i]))
        bm.faces.new((v_m[i], v_m[inext], v_tip))
    bm.faces.new(tuple(reversed(v_b)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    blade_m = bpy.data.meshes.new("SwordBlade")
    bm.to_mesh(blade_m)
    bm.free()
    link_obj("SwordBlade", blade_m, m["steel"], tilt, ink_mat=m["ink"], ink_thick=0.018)

    make_box("Crossguard", (0.48, 0.11, 0.10), m["gold"], tilt, (0, 0, -0.13), bevel=0.02, ink_mat=m["ink"], ink_thick=0.016)
    make_sphere("GuardGem", 0.068, 8, 6, m["sapphire"], tilt, (0, 0, -0.13), (1.0, 1.25, 1.0))
    make_cyl("Grip", 0.052, 0.058, 0.28, 10, m["leather"], tilt, (0, 0, -0.30), ink_mat=m["ink"], ink_thick=0.012)
    make_sphere("Pommel", 0.095, 10, 8, m["gold"], tilt, (0, 0, -0.47), (1.1, 0.9, 1.0), ink_mat=m["ink"], ink_thick=0.014)

    animate_turntable_bob(spin, nf=12, base_z=0.58, tilt_deg=8.0)
    return root, 12, 96


def build_loot_helm():
    studio.clear_scene()
    studio.setup_studio(render_size=192, ortho_scale=1.78, focus_z=0.56)
    m = make_palette()
    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)
    spin = bpy.data.objects.new("SpinLoot", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = root

    # Crested knight greathelm with gold T-visor trim & royal plume
    make_cyl("HelmBody", 0.34, 0.31, 0.46, 14, m["steel"], spin, (0, 0, 0.0), ink_mat=m["ink"], ink_thick=0.02)
    make_sphere("HelmDome", 0.315, 14, 10, m["steel"], spin, (0, 0, 0.22), (1.0, 1.0, 0.72), ink_mat=m["ink"], ink_thick=0.018)
    make_torus("HelmCrown", 0.33, 0.042, 14, 6, m["gold"], spin, (0, 0, 0.16), ink_mat=m["ink"], ink_thick=0.01)
    make_box("VisorSlit", (0.36, 0.12, 0.07), m["hole_dark"], spin, (0, -0.29, 0.06), bevel=0.0)
    make_box("VisorCrossV", (0.075, 0.08, 0.32), m["gold"], spin, (0, -0.32, -0.02), bevel=0.012, ink_mat=m["ink"], ink_thick=0.008)
    make_box("VisorCrossH", (0.42, 0.08, 0.065), m["gold"], spin, (0, -0.31, 0.06), bevel=0.01, ink_mat=m["ink"], ink_thick=0.008)
    # Flowing heroic crimson plume arching over top
    make_sphere("PlumeA", 0.14, 10, 8, m["ruby"], spin, (0, 0.04, 0.49), (0.65, 1.65, 0.85), ink_mat=m["ink"], ink_thick=0.014)
    make_sphere("PlumeB", 0.12, 10, 8, m["ruby"], spin, (0, 0.26, 0.40), (0.55, 1.25, 0.95), ink_mat=m["ink"], ink_thick=0.012)

    animate_turntable_bob(spin, nf=12, base_z=0.54, tilt_deg=10.0)
    return root, 12, 96


def build_loot_armor():
    studio.clear_scene()
    studio.setup_studio(render_size=192, ortho_scale=1.82, focus_z=0.58)
    m = make_palette()
    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)
    spin = bpy.data.objects.new("SpinLoot", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = root

    # Sculpted steel cuirass + golden chest emblem + twin pauldrons + cobalt tabard
    make_cyl("Cuirass", 0.28, 0.36, 0.56, 12, m["steel"], spin, (0, 0, 0.04), (0, 0, 0), ink_mat=m["ink"], ink_thick=0.02)
    make_box("Belt", (0.62, 0.48, 0.11), m["leather"], spin, (0, 0, -0.20), bevel=0.02, ink_mat=m["ink"], ink_thick=0.012)
    make_box("Buckle", (0.16, 0.10, 0.13), m["gold"], spin, (0, -0.24, -0.20), bevel=0.015)
    make_box("Tabard", (0.28, 0.42, 0.30), m["royal_blue"], spin, (0, 0, -0.34), bevel=0.02, ink_mat=m["ink"], ink_thick=0.014)
    make_sphere("ChestCrest", 0.12, 10, 8, m["gold"], spin, (0, -0.30, 0.10), (1.0, 0.45, 1.15), ink_mat=m["ink"], ink_thick=0.008)
    # Chunky twin pauldrons with gold rim
    for sx in (-0.38, 0.38):
        make_sphere(f"Pauldron_{sx}", 0.20, 12, 8, m["steel"], spin, (sx, 0, 0.22), (1.05, 0.95, 0.85), ink_mat=m["ink"], ink_thick=0.016)
        make_torus(f"PauldronRim_{sx}", 0.19, 0.032, 12, 6, m["gold"], spin, (sx, 0, 0.15), (0, math.radians(22 if sx > 0 else -22), 0))

    animate_turntable_bob(spin, nf=12, base_z=0.58, tilt_deg=10.0)
    return root, 12, 96


def build_loot_boots():
    studio.clear_scene()
    studio.setup_studio(render_size=192, ortho_scale=1.78, focus_z=0.56)
    m = make_palette()
    root = bpy.data.objects.new("PropRoot", None)
    bpy.context.scene.collection.objects.link(root)
    spin = bpy.data.objects.new("SpinLoot", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = root

    # Staggered pair of armored fantasy sabaton boots with gold knee cuffs
    for idx, (bx, by, bz) in enumerate([(-0.18, -0.05, 0.0), (0.18, 0.06, 0.05)]):
        make_cyl(f"Greave_{idx}", 0.13, 0.16, 0.44, 10, m["steel"], spin, (bx, by, bz + 0.12), ink_mat=m["ink"], ink_thick=0.018)
        make_torus(f"Cuff_{idx}", 0.165, 0.036, 12, 6, m["gold"], spin, (bx, by, bz + 0.30), ink_mat=m["ink"], ink_thick=0.01)
        make_box(f"Foot_{idx}", (0.24, 0.42, 0.18), m["steel"], spin, (bx, by - 0.11, bz - 0.12), bevel=0.035, ink_mat=m["ink"], ink_thick=0.018)
        make_box(f"Sole_{idx}", (0.26, 0.44, 0.06), m["leather"], spin, (bx, by - 0.11, bz - 0.20), bevel=0.015)

    animate_turntable_bob(spin, nf=12, base_z=0.52, tilt_deg=10.0)
    return root, 12, 96


PROP_BUILDERS = {
    "chest":       ("chest_3d",       build_chest),
    "trap":        ("trap_3d",        build_trap),
    "fountain":    ("fountain_3d",    build_fountain),
    "loot_potion": ("loot_3d_potion", build_loot_potion),
    "loot_weapon": ("loot_3d_weapon", build_loot_weapon),
    "loot_helm":   ("loot_3d_helm",   build_loot_helm),
    "loot_armor":  ("loot_3d_armor",  build_loot_armor),
    "loot_boots":  ("loot_3d_boots",  build_loot_boots),
}


def main():
    argv = sys.argv
    raw_targets = argv[argv.index("--") + 1 :] if "--" in argv else ["all"]
    targets = list(PROP_BUILDERS.keys()) if ("all" in raw_targets or not raw_targets) else raw_targets

    out_dir = os.path.join(REPO_ROOT, "src", "assets", "iso", "props")
    tmp_dir = os.path.join(REPO_ROOT, "scripts", "render3d", "_tmp_props")
    qa_rows = []

    for key in targets:
        if key not in PROP_BUILDERS:
            print(f"[props_3d] Unknown prop '{key}', skipping")
            continue
        file_stem, builder = PROP_BUILDERS[key]
        t0 = time.time()
        root, nf, cell = builder()
        out_path = os.path.join(out_dir, f"{file_stem}.png")
        print(f"[props_3d] Rendering {file_stem} ({nf}f @ {cell}px)...")
        strip = studio.render_clip_strip(
            root, 1, nf, out_path, tmp_dir, directions=[("ISO", 0.0)], final_size=cell
        )
        qa_rows.append((key, nf, cell, strip))
        print(f"[props_3d] Finished {file_stem} in {time.time() - t0:.1f}s")

    # Build terrain-composited QA contact sheet over live Plains grass (6 evenly spaced frames per prop!)
    if qa_rows:
        tile_path = os.path.join(REPO_ROOT, "src", "assets", "iso", "plains", "floor_0.png")
        qa_path = os.path.join(
            os.environ.get(
                "QA_OUT_DIR",
                r"C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17",
            ),
            "qa_props_3d.png",
        )
        cols = 6
        cell = 128
        W, H = cols * cell, len(qa_rows) * cell
        canvas = np.zeros((H, W, 4), dtype=np.uint8)
        canvas[:, :] = np.array([58, 96, 46, 255], dtype=np.uint8)
        if os.path.exists(tile_path):
            tile = studio.load_rgba_uint8(tile_path)
            th, tw, _ = tile.shape
            for ri in range(-2, H // (th // 2) + 3):
                ox = (tw // 2) if (ri % 2 != 0) else 0
                for ci in range(-1, W // tw + 2):
                    studio.alpha_blit(canvas, tile, ci * tw + ox - tw // 2, ri * (th // 2) - th // 2)

        for r_idx, (_key, nf, cs, strip) in enumerate(qa_rows):
            sample_frames = [int(round(ci * (nf - 1) / (cols - 1))) for ci in range(cols)]
            for c_idx, f_i in enumerate(sample_frames):
                raw = strip[0:cs, f_i * cs : (f_i + 1) * cs]
                ox = c_idx * cell + (cell - cs) // 2
                oy = r_idx * cell + (cell - cs) // 2
                studio.alpha_blit(canvas, raw, ox, oy)

        studio.save_rgba_uint8(canvas, qa_path)
        print(f"[props_3d] QA contact sheet saved to {qa_path}")


if __name__ == "__main__":
    main()
