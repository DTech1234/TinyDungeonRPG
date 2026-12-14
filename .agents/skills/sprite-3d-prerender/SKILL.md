---
name: sprite-3d-prerender
description: >-
  Runbook for pre-rendering 3D rigged characters, hero variants, and enemies into
  vibrant 16-bit 2:1 isometric 2D sprite sheets on the local RTX 4090 (Dead Cells /
  Diablo 2 workflow). Use when building, tuning, or running 3D-to-2D sprite rendering
  pipelines for heroes or monsters.
---

# RTX 4090 3D-to-2D Isometric Sprite Pre-Render Pipeline

Use this procedure whenever creating or updating pre-rendered character, hero-variant, or enemy sprite animations under `scripts/render3d/` and `src/assets/iso/`.

## 0. Two Proven Mesh Sources (Never Ship "Lego" Organic Primitives!)
- **Armored / Modular Heroes (`scripts/render3d/rig_paladin.py`):** Sculpted modular Blender rigs with beveled plate armor + continuous vertex-skinned cloth capes + **5-slot exact equipment ID masks**.
- **Organic Monsters, Bosses & Concept-Matched Characters (`scripts/render3d/hunyuan_to_3d.py` + `animate_glb_monster.py`):** Run **Tencent Hunyuan3D-2mini** locally on the RTX 4090 (`C:\Users\danie\.local\img23d\venv\Scripts\python.exe`) to reconstruct true full-volume organic 3D `.glb` meshes directly from our painted Nano Banana sprites (~5s per creature), project magenta-cleaned front/back painted colors, and auto-rig & render in Blender 5.3.1 with our vibrant 3-band cel lighting shader. (Note: avoid TripoSR for 2D pixel sprites as it produces thin plaque cutouts; for round blobs like Slime, use a smooth sculpted dome with painted projection.)

## 1. Camera & Projection Lock (True 2:1 Isometric)
- **Projection:** Orthographic camera only (zero perspective distortion so sprites align cleanly with `ISO_TILE_W = 96`, `ISO_TILE_H = 48`).
- **Elevation:** Pitch camera `30°` above horizontal (`rotation_euler.x = 60°` in Blender Z-up coordinates), because `sin(30°) = 0.5`, which projects a ground-plane square into an exact `2:1` isometric diamond.
- **Turntable Directions (8-Way or 4-Way):**
  - Rotate the character/turntable (not the key light, so sunlight consistently falls from top-left across every facing!):
  - **8 directions** in screen space (clockwise from front/camera-facing): `S (0°)`, `SW (45°)`, `W (90°)`, `NW (135°)`, `N (180°)`, `NE (225°)`, `E (270°)`, `SE (315°)`.
  - Render **all 8 directions** for asymmetrical characters (e.g., Paladin with sword in right hand and shield in left hand) so weapons never magically swap hands when turning. Symmetrical creatures (e.g., Slime, Spider, Bat) can render `5` unique angles (`S, SW, W, NW, N`) and mirror the rest in-engine to save bundle size.
- **Locked Foot Anchor:** Keep the character's ground contact point `(0, 0, 0)` at a fixed vertical pixel anchor (e.g., `y = 88%` of frame height) across every frame, animation, and direction so there is zero vertical jitter on frame switches.

## 2. Vibrant 16-bit Heroic Fantasy Look Dev
Our 2D world (`src/assets/iso/{plains,forest,cave,dungeon}/`) is **bright, painterly 16-bit fantasy**, NOT dark realistic 3D. Every 3D render MUST match it:
- **Stepped Cel / Toon Shading:** 3-band or 4-band color ramp (bright warm highlight, rich saturated midtone, cool purple/blue-shifted shadow, warm subtle rim light) — avoid muddy grey ambient gradients.
- **Crisp Dark Ink Outline:** Add a consistent `1.5–2px` dark warm-charcoal/indigo outline around the silhouette (via inverted-hull outline material or post-render alpha-edge ink pass) so sprites pop cleanly against grass, stone, and cavern floors.
- **Heroic Proportions:** Slightly stylized/chibi-heroic proportions (broad shoulders, readable helm/cape, chunky oversized sword & shield) read 3× better at `88×88`–`128×128` on screen than spindly realistic proportions.
- **No Baked Ground Shadows:** Always render with `film_transparent = True` and **zero** floor shadow catcher — `Player.ts` and `Enemy.ts` draw dynamic stride-pulsing contact shadows in Canvas 2D.
- **Optional Pixel-Art Crispness Pass:** Render at `2×` or `4×` supersample (e.g., `256×256`) and downsample cleanly to `128×128` with crisp alpha cutoff (`alpha > 128 ? 255 : 0` on outer edge) plus optional gentle 16-bit palette sharpening so outlines stay sharp without blurry halos.

## 3. Standard Animation Cycle Spec
| Animation | Frames | Loop | Notes |
|---|---:|---|---|
| `idle` | 8–12 | Cyclic | Breathing torso, subtle shield/weapon sway, fluttering cape |
| `run` | 12–16 | Cyclic | Full contact → down → passing → up stride; strong arm/leg counter-swing + cape wave |
| `guard` | 8 | Cyclic | Shield locked forward, braced stance, gentle breathing |
| `guard_walk` | 12 | Cyclic | Heavy armored march behind raised shield, distinct boot lift |
| `attack` | 8–10 | One-shot | 2 frames wind-up → 2–3 frames fast slash arc → 3–4 frames recovery |
| `hit` | 4 | One-shot | Recoil knockback pose → recover |
| `victory` | 10–12 | Hold/loop | Weapon raise & cape billow |

## 4. Packaging, 5-Slot Equipment Masks & PWA Precache Budget
Because `vite-plugin-pwa` precaches assets in `dist/`, **never dump 1,000 loose single-frame PNGs** if a packed sprite sheet works better:
- Export each animation as a **compact 8-row PNG sprite strip** (rows = directions `S..SE`, cols = frames `0..N-1`) and optimize with `ffmpeg` (`palettegen=max_colors=128:reserve_transparent=1`, `paletteuse=dither=none`) so each character stays lean (~150–350 KB per clip).
- **Mandatory 5-Slot Exact Equipment Mask for Every Playable Hero:** Alongside each color strip (`<hero>_3d_<clip>.png`), render a 1-sample flat unlit Slot-ID mask (`<hero>_3d_<clip>_mask.png`, optimized to 16-color indexed PNG with `dither=none`) using the standard RGB map:
  - `(255,0,0)` Helmet metal | `(255,128,0)` Helmet trim/wings/crest
  - `(0,255,0)` Chest plate/pauldrons | `(0,0,255)` Chest cloth (cape/tabard/shield) | `(128,255,0)` Chest trim
  - `(0,255,255)` **Gloves / gauntlets & vambraces** (100% independent!)
  - `(255,255,0)` **Boots / greaves** (100% independent!)
  - `(255,0,255)` **Weapon blade / head** (100% independent!)
  - `(32,32,32)` Untouched (skin, leather grip, dark underlayer)
  This guarantees equipping *only* a gauntlet changes *only* the gauntlets across all 8 directions and every pose.
- Keep modular rig scripts under `scripts/render3d/` so rendering **10 heroes × 3 variants** and all monsters is a reproducible batch command on the RTX 4090.

## 5. Mandatory Terrain-Composited QA Gate
Before wiring any pre-rendered sheet into `src/core/IsoSprites.ts`:
1. Generate a **QA contact sheet** compositing sample frames (all 8 directions + a full 12–16 frame run strip) directly over `src/assets/iso/plains/floor_0.png` (and optionally `dungeon/floor_0.png`).
2. Open the contact sheet with `Read` and verify:
   - Outline weight & color vibrancy match the painted terrain.
   - No floating/clipping feet, no stray halo pixels, no broken limb twists.
   - Clear left-foot vs right-foot stride progression with zero popping at the loop seam (last frame → frame 0).
3. Record the shipped sheets in `docs/art-and-isometric-plan.md`.
