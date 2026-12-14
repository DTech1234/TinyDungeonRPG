"""
Shared 2:1 Isometric 3D-to-2D Sprite Pre-Render Studio for Blender (4.x / 5.x) on RTX 4090.

Provides:
- True 2:1 orthographic isometric camera (elevation = 30 deg -> sin(30) = 0.5).
- Warm sunlit heroic-fantasy key light + cool sky fill + subtle rim light.
- Stylized Vibrant 16-bit cel-shaded toon shader (ShaderToRGB -> 3-band stepped ColorRamp).
- Inverted-hull crisp dark-ink silhouette outline modifier helper.
- 8-direction turntable renderer -> 2x supersampled downsample -> crisp alpha + 1px ink rim
  packed into compact 8-row PNG sprite strips (rows = S, SW, W, NW, N, NE, E, SE).
- Terrain-composited QA contact sheet builder over actual src/assets/iso/plains/floor_0.png.
"""

import math
import os
import bpy
import numpy as np
from mathutils import Vector

# Standard 8 screen-space directions (row 0..7):
# Character is modeled facing -Y (straight toward camera = S).
# Positive Z rotation turns character's front toward +X (SE -> E -> NE -> N).
DIRECTIONS_8 = [
    ("S", 0.0),
    ("SW", -45.0),
    ("W", -90.0),
    ("NW", -135.0),
    ("N", 180.0),
    ("NE", 135.0),
    ("E", 90.0),
    ("SE", 45.0),
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pick_eevee_engine() -> str:
    """Blender 4.2-4.5 uses BLENDER_EEVEE_NEXT; Blender 5.x restored BLENDER_EEVEE."""
    scene = bpy.context.scene
    enum_items = {item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items}
    for candidate in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        if candidate in enum_items:
            return candidate
    return "CYCLES"


def setup_studio(
    render_size: int = 256,
    ortho_scale: float = 2.65,
    focus_z: float = 0.92,
):
    """Configures EEVEE GPU rendering, transparent film, 2:1 ortho camera, and vibrant lighting."""
    scene = bpy.context.scene
    scene.render.engine = pick_eevee_engine()
    scene.render.resolution_x = render_size
    scene.render.resolution_y = render_size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    # Vibrant Standard color management (avoid muddy Filmic/AgX desaturation for 16-bit fantasy)
    try:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.08
        scene.view_settings.gamma = 1.0
    except Exception:
        pass

    # Fast crisp EEVEE settings (16 samples is plenty for cel-shaded 256->128)
    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 16
        if hasattr(scene.eevee, "use_shadows"):
            scene.eevee.use_shadows = True

    # Soft cool ambient world light so shadows stay colorful instead of pitch black
    world = bpy.data.worlds.new("IsoWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.34, 0.42, 0.62, 1.0)
        bg.inputs[1].default_value = 0.48

    # True 2:1 isometric orthographic camera: pitch 30 deg above horizontal (rotation_x = 60 deg)
    cam_data = bpy.data.cameras.new("IsoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("IsoCam", cam_data)
    scene.collection.objects.link(cam_obj)

    dist = 12.0
    elev = math.radians(30.0)
    cam_obj.location = (0.0, -dist * math.cos(elev), focus_z + dist * math.sin(elev))
    cam_obj.rotation_euler = (math.radians(60.0), 0.0, 0.0)
    scene.camera = cam_obj

    # 1. Warm Heroic Sunlight from top-left (matches our 2D Nano Banana Plains/Village light)
    sun_data = bpy.data.lights.new("KeySun", type="SUN")
    sun_data.energy = 3.4
    sun_data.color = (1.0, 0.96, 0.86)
    if hasattr(sun_data, "angle"):
        sun_data.angle = math.radians(12.0)
    sun_obj = bpy.data.objects.new("KeySun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(48.0), math.radians(-18.0), math.radians(-38.0))

    # 2. Cool Sky Fill from right/front so dark armor sides read with crisp blue-slate tint
    fill_data = bpy.data.lights.new("FillSun", type="SUN")
    fill_data.energy = 0.85
    fill_data.color = (0.72, 0.84, 1.0)
    fill_obj = bpy.data.objects.new("FillSun", fill_data)
    scene.collection.objects.link(fill_obj)
    fill_obj.rotation_euler = (math.radians(65.0), math.radians(12.0), math.radians(125.0))

    # 3. Crisp Warm Rim Light from rear-top so silhouettes pop even facing North
    rim_data = bpy.data.lights.new("RimSun", type="SUN")
    rim_data.energy = 1.15
    rim_data.color = (1.0, 0.93, 0.78)
    rim_obj = bpy.data.objects.new("RimSun", rim_data)
    scene.collection.objects.link(rim_obj)
    rim_obj.rotation_euler = (math.radians(36.0), math.radians(0.0), math.radians(160.0))

    return cam_obj


def make_toon_material(
    name: str,
    shadow_rgb: tuple,
    mid_rgb: tuple,
    light_rgb: tuple,
    spec_rgb: tuple = None,
    spec_thresh: float = 0.86,
    roughness: float = 0.45,
):
    """
    Creates a Vibrant 16-bit stepped cel-shaded material using EEVEE's ShaderToRGB.
    Colors are authored in sRGB (0..1) and converted to linear internally so hues match
    IsoPaladinGear.ts pixel rules cleanly.
    """
    def s2l(c):
        return tuple((v ** 2.2) for v in c) + (1.0,)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    diff = nt.nodes.new("ShaderNodeBsdfPrincipled")
    diff.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    diff.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in diff.inputs:
        diff.inputs["Specular IOR Level"].default_value = 0.65 if spec_rgb else 0.15

    s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    rgb2bw = nt.nodes.new("ShaderNodeRGBToBW")

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "CONSTANT"
    # 3 crisp cel bands (+ optional 4th specular gleam band for armor/blade)
    cr.elements[0].position = 0.0
    cr.elements[0].color = s2l(shadow_rgb)
    cr.elements[1].position = 0.24
    cr.elements[1].color = s2l(mid_rgb)
    e_hi = cr.elements.new(0.56)
    e_hi.color = s2l(light_rgb)
    if spec_rgb is not None:
        e_sp = cr.elements.new(spec_thresh)
        e_sp.color = s2l(spec_rgb)

    nt.links.new(diff.outputs["BSDF"], s2rgb.inputs["Shader"])
    nt.links.new(s2rgb.outputs["Color"], rgb2bw.inputs["Color"])
    nt.links.new(rgb2bw.outputs["Val"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_ink_outline_material(name: str = "InkOutline", rgb: tuple = (0.07, 0.06, 0.10)):
    """Dark warm-charcoal ink material with backface culling for inverted-hull outlines."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (rgb[0] ** 2.2, rgb[1] ** 2.2, rgb[2] ** 2.2, 1.0)
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    mat.use_backface_culling = True
    return mat


def make_flat_slot_material(name: str, rgb255: tuple):
    """Unlit pure-RGB emission material for exact per-pixel equipment Slot-ID masks."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    r, g, b = rgb255
    # Under Standard view transform, linear = srgb^2.2 so output PNG matches exact rgb255!
    emit.inputs["Color"].default_value = ((r / 255.0) ** 2.2, (g / 255.0) ** 2.2, (b / 255.0) ** 2.2, 1.0)
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def render_mask_strip(
    root_obj,
    frame_start: int,
    frame_count: int,
    out_path: str,
    tmp_dir: str,
    directions=DIRECTIONS_8,
    final_size: int = 128,
) -> np.ndarray:
    """
    Fast 1-sample flat Slot-ID mask pass rendered natively at final_size x final_size
    (nearest-pixel exact IDs, zero outline dilation, tiny indexed PNG footprint).
    """
    scene = bpy.context.scene
    old_x, old_y = scene.render.resolution_x, scene.render.resolution_y
    old_samples = getattr(scene.eevee, "taa_render_samples", 16) if hasattr(scene, "eevee") else 16
    old_filter = scene.render.filter_size
    scene.render.resolution_x = final_size
    scene.render.resolution_y = final_size
    scene.render.filter_size = 0.01  # razor-sharp pixel IDs with zero neighbor blending!
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 1

    os.makedirs(tmp_dir, exist_ok=True)
    tmp_png = os.path.join(tmp_dir, "_mask_frame.png")
    rows = len(directions)
    strip = np.zeros((rows * final_size, frame_count * final_size, 4), dtype=np.uint8)

    for r_idx, (_dir_name, deg) in enumerate(directions):
        root_obj.rotation_euler[2] = math.radians(deg)
        for c_idx in range(frame_count):
            scene.frame_set(frame_start + c_idx)
            scene.render.filepath = tmp_png
            bpy.ops.render.render(write_still=True)
            cell = load_rgba_uint8(tmp_png)
            cell[cell[:, :, 3] < 128] = 0
            cell[cell[:, :, 3] >= 128, 3] = 255
            y0 = r_idx * final_size
            x0 = c_idx * final_size
            strip[y0 : y0 + final_size, x0 : x0 + final_size] = cell

    root_obj.rotation_euler[2] = 0.0
    scene.render.resolution_x = old_x
    scene.render.resolution_y = old_y
    scene.render.filter_size = old_filter
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = old_samples
    save_rgba_uint8(strip, out_path)
    return strip


def add_ink_outline(obj, ink_mat, thickness: float = 0.018):
    """Adds an inverted-hull Solidify modifier so internal armor creases & silhouette get crisp ink."""
    if len(obj.data.materials) == 0:
        return
    obj.data.materials.append(ink_mat)
    mat_idx = len(obj.data.materials) - 1
    mod = obj.modifiers.new("InkHull", type="SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_flip_normals = True
    mod.use_rim = False
    mod.material_offset = mat_idx
    mod.material_offset_rim = mat_idx


def load_rgba_uint8(filepath: str) -> np.ndarray:
    """Loads a PNG via Blender's image API into a top-down (H, W, 4) uint8 numpy array."""
    img = bpy.data.images.load(filepath, check_existing=False)
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    arr = buf.reshape((h, w, 4))
    # Blender stores bottom-to-top; flip vertically to standard top-down screen coords
    arr = np.flipud(arr)
    return np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)


def save_rgba_uint8(arr: np.ndarray, filepath: str):
    """Saves a top-down (H, W, 4) uint8 numpy array to a PNG via Blender's image API."""
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    h, w, _ = arr.shape
    flipped = np.flipud(arr).astype(np.float32) / 255.0
    img = bpy.data.images.new("OutImg", width=w, height=h, alpha=True)
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def downsample_and_ink(rgba_2x: np.ndarray, add_outer_ink: bool = True) -> np.ndarray:
    """
    Downsamples a 2x supersampled (256x256) RGBA render to 128x128 using premultiplied-alpha
    box filtering, snaps outer alpha cleanly (zero soft halo), and stamps a crisp 1px dark
    warm-ink silhouette outline matching our 16-bit painted world.
    """
    h2, w2, _ = rgba_2x.shape
    h, w = h2 // 2, w2 // 2
    f = rgba_2x.astype(np.float32) / 255.0
    rgb = f[:, :, :3]
    a = f[:, :, 3:4]
    pm = rgb * a

    pm_ds = pm.reshape(h, 2, w, 2, 3).mean(axis=(1, 3))
    a_ds = a.reshape(h, 2, w, 2, 1).mean(axis=(1, 3))

    out_rgb = np.where(a_ds > 0.01, pm_ds / np.maximum(a_ds, 1e-5), 0.0)
    # Crisp 16-bit silhouette edge
    solid = a_ds[:, :, 0] >= 0.42
    out_a = np.where(solid, 1.0, 0.0)

    if add_outer_ink:
        # 4-connected exterior dilation for razor-crisp 1px ink border
        up = np.zeros_like(solid); up[1:, :] = solid[:-1, :]
        dn = np.zeros_like(solid); dn[:-1, :] = solid[1:, :]
        lt = np.zeros_like(solid); lt[:, 1:] = solid[:, :-1]
        rt = np.zeros_like(solid); rt[:, :-1] = solid[:, 1:]
        ring = (~solid) & (up | dn | lt | rt)
        out_rgb[ring] = np.array([22.0 / 255.0, 18.0 / 255.0, 32.0 / 255.0], dtype=np.float32)
        out_a[ring] = 1.0

    # Zero transparent RGB so PNG compresses tightly
    out_rgb[out_a < 0.5] = 0.0
    res = np.concatenate([out_rgb, out_a[:, :, None]], axis=2)
    return np.clip(np.round(res * 255.0), 0, 255).astype(np.uint8)


def render_clip_strip(
    root_obj,
    frame_start: int,
    frame_count: int,
    out_path: str,
    tmp_dir: str,
    directions=DIRECTIONS_8,
    final_size: int = 128,
) -> np.ndarray:
    """
    Renders every (direction, frame) pair on the RTX 4090 and packs them into an
    8-row x N-col PNG sprite strip at final_size x final_size per cell.
    """
    scene = bpy.context.scene
    os.makedirs(tmp_dir, exist_ok=True)
    tmp_png = os.path.join(tmp_dir, "_frame.png")
    rows = len(directions)
    strip = np.zeros((rows * final_size, frame_count * final_size, 4), dtype=np.uint8)

    for r_idx, (dir_name, deg) in enumerate(directions):
        root_obj.rotation_euler[2] = math.radians(deg)
        for c_idx in range(frame_count):
            scene.frame_set(frame_start + c_idx)
            scene.render.filepath = tmp_png
            bpy.ops.render.render(write_still=True)
            raw = load_rgba_uint8(tmp_png)
            cell = downsample_and_ink(raw, add_outer_ink=True)
            y0 = r_idx * final_size
            x0 = c_idx * final_size
            strip[y0 : y0 + final_size, x0 : x0 + final_size] = cell

    root_obj.rotation_euler[2] = 0.0
    save_rgba_uint8(strip, out_path)
    return strip


def alpha_blit(dst: np.ndarray, src: np.ndarray, x: int, y: int):
    """Alpha-composites src onto dst at top-left (x, y), clipping safely to bounds."""
    dh, dw, _ = dst.shape
    sh, sw, _ = src.shape
    x0 = max(0, x)
    y0 = max(0, y)
    x1 = min(dw, x + sw)
    y1 = min(dh, y + sh)
    if x1 <= x0 or y1 <= y0:
        return
    sx0 = x0 - x
    sy0 = y0 - y
    s = src[sy0 : sy0 + (y1 - y0), sx0 : sx0 + (x1 - x0)].astype(np.float32) / 255.0
    d = dst[y0:y1, x0:x1].astype(np.float32) / 255.0
    sa = s[:, :, 3:4]
    out_rgb = s[:, :, :3] * sa + d[:, :, :3] * (1.0 - sa)
    out_a = np.clip(sa + d[:, :, 3:4] * (1.0 - sa), 0.0, 1.0)
    dst[y0:y1, x0:x1] = np.clip(np.round(np.concatenate([out_rgb, out_a], axis=2) * 255.0), 0, 255).astype(np.uint8)


def build_terrain_qa_sheet(
    strips: dict,
    terrain_tile_path: str,
    out_qa_path: str,
    cell_size: int = 128,
):
    """
    Composites a visual QA contact sheet placing:
    - Row 0: All 8 directions (S, SW, W, NW, N, NE, E, SE) idle frame over tiled Plains grass
    - Row 1: Full 16-frame SE run cycle (showing smooth left/right stride progression)
    - Row 2: Full 12-frame SE guard_walk + 4 sample frames of attack
    - Row 3: All 8 directions mid-run frame over tiled terrain
    """
    cols = 8
    rows = 5
    W = cols * cell_size
    H = rows * cell_size
    canvas = np.zeros((H, W, 4), dtype=np.uint8)
    # Dark meadow fallback base
    canvas[:, :] = np.array([58, 96, 46, 255], dtype=np.uint8)

    if os.path.exists(terrain_tile_path):
        tile = load_rgba_uint8(terrain_tile_path)
        th, tw, _ = tile.shape
        # Tile 2:1 isometric diamonds cleanly across the whole QA backdrop
        step_x = tw
        step_y = th // 2
        for row_i in range(-2, H // step_y + 3):
            ox = (tw // 2) if (row_i % 2 != 0) else 0
            for col_i in range(-1, W // step_x + 2):
                alpha_blit(canvas, tile, col_i * step_x + ox - tw // 2, row_i * step_y - th // 2)

    # Row 0: 8 directions of idle frame 0
    if "idle" in strips:
        s = strips["idle"]
        for d in range(min(8, s.shape[0] // cell_size)):
            cell = s[d * cell_size : (d + 1) * cell_size, 0:cell_size]
            alpha_blit(canvas, cell, d * cell_size, 0)

    # Rows 1-2: 16 frames of SE run (row 7 = SE, facing down-right)
    if "run" in strips:
        s = strips["run"]
        n_frames = s.shape[1] // cell_size
        se_row = 7 * cell_size
        for f in range(min(16, n_frames)):
            cell = s[se_row : se_row + cell_size, f * cell_size : (f + 1) * cell_size]
            r = 1 + (f // 8)
            c = f % 8
            alpha_blit(canvas, cell, c * cell_size, r * cell_size)

    # Row 3: 8 sample frames of SE guard_walk
    if "guard_walk" in strips:
        s = strips["guard_walk"]
        n_frames = s.shape[1] // cell_size
        se_row = 7 * cell_size
        for i in range(8):
            f = (i * n_frames) // 8
            cell = s[se_row : se_row + cell_size, f * cell_size : (f + 1) * cell_size]
            alpha_blit(canvas, cell, i * cell_size, 3 * cell_size)

    # Row 4: 8 sample frames of SE attack
    if "attack" in strips:
        s = strips["attack"]
        n_frames = s.shape[1] // cell_size
        se_row = 7 * cell_size
        for i in range(8):
            f = min(n_frames - 1, (i * n_frames) // 8)
            cell = s[se_row : se_row + cell_size, f * cell_size : (f + 1) * cell_size]
            alpha_blit(canvas, cell, i * cell_size, 4 * cell_size)

    save_rgba_uint8(canvas, out_qa_path)
