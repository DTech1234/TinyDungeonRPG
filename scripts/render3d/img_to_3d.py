"""
RTX 4090 Local Image-to-3D Converter (TripoSR + pure-wheel skimage Marching Cubes shim).

Converts our exact painted Nano Banana RGBA PNG sprites into sculpted, vertex-colored 3D
.glb meshes ready for Blender 5.3 auto-rigging & 8-direction 16-bit isometric rendering.

Usage:
  C:\\Users\\danie\\.local\\img23d\\venv\\Scripts\\python.exe scripts/render3d/img_to_3d.py slime goblin
"""

import os
import sys
import time
import types
import numpy as np
import torch
import trimesh
from PIL import Image
from skimage.measure import marching_cubes

# --- Pure-wheel shim for torchmcubes (avoids Windows C++/CUDA compilation!) ---
shim = types.ModuleType("torchmcubes")


def _marching_cubes_shim(volume: torch.Tensor, threshold: float):
    vol_np = volume.detach().float().cpu().numpy()
    verts, faces, _normals, _values = marching_cubes(vol_np, level=float(threshold))
    # TripoSR's MarchingCubeHelper.forward() applies v_pos = v_pos[..., [2, 1, 0]]
    # because torchmcubes returns (z, y, x). Pre-swap here so TripoSR's swap restores exact (x, y, z)!
    verts_zyx = np.ascontiguousarray(verts[:, [2, 1, 0]], dtype=np.float32)
    return (
        torch.from_numpy(verts_zyx),
        torch.from_numpy(np.ascontiguousarray(faces[:, ::-1], dtype=np.int64)),
    )


shim.marching_cubes = _marching_cubes_shim
sys.modules["torchmcubes"] = shim
# Our sprites already have clean RGBA alpha; stub unused rembg import inside tsr/utils.py
sys.modules["rembg"] = types.ModuleType("rembg")

# Add cloned TripoSR repo to sys.path
TRIPOSR_DIR = os.path.join(os.path.expanduser("~"), ".local", "img23d", "TripoSR")
if TRIPOSR_DIR not in sys.path:
    sys.path.insert(0, TRIPOSR_DIR)

from tsr.system import TSR  # noqa: E402

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_MESH_DIR = os.path.join(SCRIPT_DIR, "meshes")


def prep_rgba_for_triposr(png_path: str, fg_ratio: float = 0.84, size: int = 512) -> Image.Image:
    """Crops cleanly to sprite alpha bbox, pads onto neutral grey (127,127,127) RGB 512x512."""
    img = Image.open(png_path).convert("RGBA")
    arr = np.array(img)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 20)
    if len(xs) == 0:
        raise ValueError(f"Empty alpha in {png_path}")
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = img.crop((x0, y0, x1, y1))

    cw, ch = crop.size
    target_long = int(round(size * fg_ratio))
    scale = target_long / max(cw, ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    # Neutral 0.5 grey background matches TripoSR's training distribution
    bg = Image.new("RGBA", (size, size), (127, 127, 127, 255))
    ox = (size - nw) // 2
    oy = (size - nh) // 2
    bg.alpha_composite(resized, (ox, oy))
    return bg.convert("RGB")


def convert_sprite(model: TSR, device: str, name: str, src_png: str, resolution: int = 256):
    t0 = time.time()
    inp = prep_rgba_for_triposr(src_png, fg_ratio=0.84, size=512)
    with torch.no_grad():
        scene_codes = model([inp], device=device)
        meshes = model.extract_mesh(scene_codes, has_vertex_color=True, resolution=resolution, threshold=25.0)
    mesh: trimesh.Trimesh = meshes[0]

    # Normalize mesh: keep upright Z-up, center XY at 0, place lowest point (feet) at Z=0, height = 1.6
    # TripoSR's canonical mesh is typically Z-up with front along +X; rotate -90 deg around Z so front -> -Y!
    rot_z = trimesh.transformations.rotation_matrix(np.radians(-90.0), [0, 0, 1])
    mesh.apply_transform(rot_z)

    bounds = mesh.bounds
    size = bounds[1] - bounds[0]
    height = float(size[2]) if size[2] > 1e-4 else 1.0
    scale = 1.55 / height
    mesh.apply_scale(scale)

    bounds = mesh.bounds
    cx = float((bounds[0][0] + bounds[1][0]) * 0.5)
    cy = float((bounds[0][1] + bounds[1][1]) * 0.5)
    zmin = float(bounds[0][2])
    mesh.apply_translation([-cx, -cy, -zmin])

    os.makedirs(OUT_MESH_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_MESH_DIR, f"{name}.glb")
    mesh.export(out_glb)
    print(f"[img23d] {name}: {len(mesh.vertices)} verts, {len(mesh.faces)} faces -> {out_glb} ({time.time() - t0:.2f}s)")


def main():
    targets = sys.argv[1:] if len(sys.argv) > 1 else ["slime", "goblin"]
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    print(f"[img23d] Loading stabilityai/TripoSR on {device} ({torch.cuda.get_device_name(0) if device.startswith('cuda') else 'CPU'})...")
    t0 = time.time()
    model = TSR.from_pretrained("stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt")
    model.renderer.set_chunk_size(8192)
    model.to(device)
    print(f"[img23d] Model ready in {time.time() - t0:.1f}s")

    for name in targets:
        src_png = os.path.join(REPO_ROOT, "src", "assets", "iso", "enemies", f"{name}_idle_f0.png")
        if not os.path.exists(src_png):
            print(f"[img23d] Skipping {name}: {src_png} not found")
            continue
        convert_sprite(model, device, name, src_png, resolution=256)


if __name__ == "__main__":
    main()
