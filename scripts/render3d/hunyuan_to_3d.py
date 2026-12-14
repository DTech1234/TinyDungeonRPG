"""
RTX 4090 Local Image-to-3D Converter powered by Tencent Hunyuan3D-2 (True Full-Volume 3D!)
+ Smart Front/Back Painted Vertex-Color Projection from our exact Nano Banana sprites.

Usage:
  C:\\Users\\danie\\.local\\img23d\\venv\\Scripts\\python.exe scripts/render3d/hunyuan_to_3d.py slime goblin
"""

import os
import sys
import time
import numpy as np
import torch
import trimesh
from PIL import Image, ImageFilter

HY3D_DIR = os.path.join(os.path.expanduser("~"), ".local", "img23d", "Hunyuan3D-2")
if HY3D_DIR not in sys.path:
    sys.path.insert(0, HY3D_DIR)

from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline  # noqa: E402

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_MESH_DIR = os.path.join(SCRIPT_DIR, "meshes")


def prep_rgba_image(png_path: str, size: int = 512, main_component_only: bool = False) -> Image.Image:
    """Returns a crisp RGBA 512x512 image padded nicely for Hunyuan3D-2 shape generation."""
    img = Image.open(png_path).convert("RGBA")
    arr = np.array(img)
    if main_component_only:
        # Remove tiny detached floating wisps (e.g., Wraith side flames) so Hunyuan3D
        # sculpts a razor-clean creature silhouette without fused floating blobs!
        from scipy.ndimage import label
        mask = arr[:, :, 3] > 28
        labeled, n_comp = label(mask)
        if n_comp > 1:
            counts = np.bincount(labeled.ravel())
            counts[0] = 0
            largest = int(np.argmax(counts))
            keep = labeled == largest
            arr = arr.copy()
            arr[~keep, 3] = 0
            img = Image.fromarray(arr)
    ys, xs = np.where(arr[:, :, 3] > 24)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = img.crop((x0, y0, x1, y1))

    cw, ch = crop.size
    target = int(round(size * 0.84))
    scale = target / max(cw, ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, ((size - nw) // 2, (size - nh) // 2))
    return out


def make_back_color_map(front_rgba: np.ndarray, valid_mask: np.ndarray, name: str = "") -> np.ndarray:
    """
    Creates a smooth, eye-free / face-free back-color reference from valid interior body
    pixels so the back of a monster's head/body inherits natural matching skin/tunic/armor
    colors without projecting front eyes, mouths, or dark ink outlines onto the back!
    """
    from scipy.ndimage import distance_transform_edt, gaussian_filter

    h, w, _ = front_rgba.shape
    rgb = front_rgba[:, :, :3].astype(np.float32)
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    if name == "spider":
        # Spider's rich emerald carapace & amber stripes should stay crisp and deep on top/back!
        # Only filter out bright ruby red eyes near bottom-front head!
        is_red_eye = (rgb[:, :, 0] > rgb[:, :, 1] + 45) & (rgb[:, :, 0] > 140)
        clean_body = valid_mask & (~is_red_eye)
        if np.count_nonzero(clean_body) < 100:
            clean_body = valid_mask
        _, inds = distance_transform_edt(~clean_body, return_indices=True)
        filled = rgb[inds[0], inds[1]]
        # Light gentle smooth (sigma=1.5) preserves crisp emerald + amber tiger stripes!
        smooth = np.stack([gaussian_filter(filled[:, :, c], sigma=1.5) for c in range(3)], axis=2)
        return np.clip(np.round(smooth), 0, 255).astype(np.uint8)

    if name == "ghost":
        # Wraith back cloak: deep cyan-teal hood & tattered robe (strip pitch-black face void & bright eye glow!)
        is_teal_cloak = valid_mask & (rgb[:, :, 2] > 60) & (lum > 48) & (lum < 195)
        clean_body = is_teal_cloak if np.count_nonzero(is_teal_cloak) > 100 else valid_mask
        _, inds = distance_transform_edt(~clean_body, return_indices=True)
        filled = rgb[inds[0], inds[1]]
        smooth = np.stack([gaussian_filter(filled[:, :, c], sigma=5.0) for c in range(3)], axis=2)
        return np.clip(np.round(smooth), 0, 255).astype(np.uint8)

    # Exclude very dark eyes/viscera & bright glowing eyes in upper face region
    is_eye_or_cheek = np.zeros((h, w), dtype=bool)
    is_eye_or_cheek[: int(h * 0.56), :] = (lum[: int(h * 0.56), :] < 58) | (
        (rgb[: int(h * 0.56), :, 0] > rgb[: int(h * 0.56), :, 1] + 35)
        & (rgb[: int(h * 0.56), :, 2] > 110)
    )
    clean_body = valid_mask & (~is_eye_or_cheek)
    if np.count_nonzero(clean_body) < 100:
        clean_body = valid_mask
    _, inds = distance_transform_edt(~clean_body, return_indices=True)
    filled = rgb[inds[0], inds[1]]
    smooth = np.stack([gaussian_filter(filled[:, :, c], sigma=5.5) for c in range(3)], axis=2)
    return np.clip(np.round(smooth), 0, 255).astype(np.uint8)


def project_painted_colors(mesh: trimesh.Trimesh, src_png: str, name: str = "", main_component_only: bool = False):
    """
    Projects our exact original Nano Banana sprite colors cleanly onto the sculpted
    full-volume Hunyuan3D-2 mesh:
    - Erodes away outer dark-ink & residual magenta chroma-key border pixels (while keeping
      rich dark forest-green spider shell, dark gunmetal brute armor, and wraith hood void!).
    - Uses elevated top-front visibility for low creatures like Spider so dorsal emerald &
      amber tiger stripes stay razor-sharp across the entire abdomen!
    """
    from scipy.ndimage import binary_erosion, distance_transform_edt, label

    img = Image.open(src_png).convert("RGBA")
    arr = np.array(img)
    if main_component_only:
        mask = arr[:, :, 3] > 28
        labeled, n_comp = label(mask)
        if n_comp > 1:
            counts = np.bincount(labeled.ravel())
            counts[0] = 0
            largest = int(np.argmax(counts))
            arr = arr.copy()
            arr[labeled != largest, 3] = 0
            img = Image.fromarray(arr)
    ys, xs = np.where(arr[:, :, 3] > 40)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = img.crop((x0, y0, x1, y1)).resize((256, 256), Image.Resampling.LANCZOS)
    front_arr = np.array(crop)

    r = front_arr[:, :, 0].astype(np.int16)
    g = front_arr[:, :, 1].astype(np.int16)
    b = front_arr[:, :, 2].astype(np.int16)
    a = front_arr[:, :, 3]

    # Reject transparent pixels, near-black outer ink lines (<38), and residual magenta chroma spill!
    # Note: keep dark forest-green (spider), dark obsidian steel (knight), and dark purple (wizard) intact!
    is_magenta_spill = (r > g + 22) & (b > g + 22) & ((r + b) > 150) & (r > 70)
    if name == "wizard":
        # Wizard wears royal purple robes — only reject neon magenta chroma key!
        is_magenta_spill = (r > g + 60) & (b > g + 60) & (r > 150)
    is_dark_outline = np.maximum(np.maximum(r, g), b) < 38
    opaque = a > 180
    erode_iters = 2 if name in ("spider", "knight", "ghost", "bone_archer") else 3
    interior = binary_erosion(opaque, iterations=erode_iters)
    valid = interior & (~is_magenta_spill) & (~is_dark_outline)
    if np.count_nonzero(valid) < 200:
        valid = opaque & (~is_magenta_spill)

    # Keep sharp eyes & hood void inside the interior for front view
    valid_front = interior & (~is_magenta_spill)
    if np.count_nonzero(valid_front) < 200:
        valid_front = opaque & (~is_magenta_spill)
    _, inds_f = distance_transform_edt(~valid_front, return_indices=True)
    front_rgb = front_arr[inds_f[0], inds_f[1], :3]
    back_rgb = make_back_color_map(front_arr, valid, name=name)

    verts = np.asarray(mesh.vertices, dtype=np.float32)
    normals = np.asarray(mesh.vertex_normals, dtype=np.float32)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    span_x = max(1e-4, float(maxs[0] - mins[0]))
    span_z = max(1e-4, float(maxs[2] - mins[2]))

    # Mesh faces -Y (toward camera), +X is screen right, +Z is screen up!
    u = np.clip((verts[:, 0] - mins[0]) / span_x, 0.0, 1.0)
    v = np.clip(1.0 - (verts[:, 2] - mins[2]) / span_z, 0.0, 1.0)
    px = np.clip(np.round(u * 255.0).astype(int), 0, 255)
    py = np.clip(np.round(v * 255.0).astype(int), 0, 255)

    c_front = front_rgb[py, px].astype(np.float32)
    c_back = back_rgb[py, px].astype(np.float32)

    if name == "spider":
        # Spider is viewed from an elevated 3/4 angle: project crisp emerald+amber stripes onto BOTH front AND top!
        vis = -normals[:, 1] * 0.65 + normals[:, 2] * 0.75
        front_w = np.clip((vis + 0.15) / 0.45, 0.0, 1.0)[:, None]
    else:
        front_w = np.clip((-normals[:, 1] - 0.05) / 0.35, 0.0, 1.0)[:, None]
    col = np.clip(np.round(c_front * front_w + c_back * (1.0 - front_w)), 0, 255).astype(np.uint8)
    alpha = np.full((len(verts), 1), 255, dtype=np.uint8)
    mesh.visual = trimesh.visual.ColorVisuals(mesh=mesh, vertex_colors=np.hstack([col, alpha]))


def main():
    targets = sys.argv[1:] if len(sys.argv) > 1 else ["slime", "goblin"]
    print("[hy3d] Loading Tencent Hunyuan3D-2mini on RTX 4090 (CUDA)...")
    t0 = time.time()
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        "tencent/Hunyuan3D-2mini",
        subfolder="hunyuan3d-dit-v2-mini",
        use_safetensors=True,
    )
    print(f"[hy3d] Pipeline ready in {time.time() - t0:.1f}s")

    os.makedirs(OUT_MESH_DIR, exist_ok=True)
    for name in targets:
        src_png = os.path.join(REPO_ROOT, "src", "assets", "iso", "enemies", f"{name}_idle_f0.png")
        if not os.path.exists(src_png):
            print(f"[hy3d] Skipping {name}: missing {src_png}")
            continue
        m0 = time.time()
        main_only = name == "ghost"
        inp = prep_rgba_image(src_png, size=512, main_component_only=main_only)
        mesh: trimesh.Trimesh = pipe(
            image=inp,
            num_inference_steps=25,
            octree_resolution=256,
            mc_level=0.0,
            generator=torch.Generator(device="cuda").manual_seed(42),
        )[0]

        # Hunyuan3D-2 outputs Y-up with front along +Z (standard glTF convention!).
        # Convert to Blender Z-up with front along -Y: rotate +90 deg X so +Y->+Z, +Z->-Y!
        rot_x = trimesh.transformations.rotation_matrix(np.radians(90.0), [1, 0, 0])
        mesh.apply_transform(rot_x)

        # Normalize height = 1.55, center XY = 0, feet at Z = 0
        b = mesh.bounds
        h = float(b[1][2] - b[0][2]) or 1.0
        mesh.apply_scale(1.55 / h)
        b = mesh.bounds
        mesh.apply_translation([-(b[0][0] + b[1][0]) * 0.5, -(b[0][1] + b[1][1]) * 0.5, -b[0][2]])

        # Project exact painted colors from our original Nano Banana sprite!
        project_painted_colors(mesh, src_png, name=name, main_component_only=main_only)

        # Export as standard Y-up glTF so Blender's glTF importer loads it cleanly upright Z-up facing -Y!
        rot_back = trimesh.transformations.rotation_matrix(np.radians(-90.0), [1, 0, 0])
        mesh.apply_transform(rot_back)

        out_glb = os.path.join(OUT_MESH_DIR, f"{name}.glb")
        mesh.export(out_glb)
        # Re-read Z-up extents for logging
        ext = mesh.extents
        print(f"[hy3d] {name}: {len(mesh.vertices)} verts, {len(mesh.faces)} faces, extents(W,H,D)={np.round(ext,2)} -> {out_glb} ({time.time()-m0:.1f}s)")


if __name__ == "__main__":
    main()
