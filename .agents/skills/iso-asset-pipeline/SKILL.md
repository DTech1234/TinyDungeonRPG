---
name: iso-asset-pipeline
description: >-
  Runbook for 2D isometric environments, biome tiles, village/dungeon props, and
  painted UI/equipment/skill icons generated via external Gemini (Nano Banana),
  sliced with PowerShell C# scripts, verified on contact sheets, and wired into
  IsoSprites.ts / Icons.ts / ItemCatalog.ts.
---

# 2D Isometric Environment & Icon Asset Pipeline

Use this procedure when adding or refreshing 2D painted assets (biome terrain diamonds, trees, houses, props, icons, menu key art, or PWA icons). For animated 3D-to-2D characters and monsters, use the `sprite-3d-prerender` skill instead.

## 1. Writing External Gemini (Nano Banana) Prompts
The user runs art generation prompts in their own external Gemini account (higher quota) and drops the resulting PNGs into the repo root (`e:\estudos\PWAGame\`).

Every prompt MUST enforce:
- **Exact grid dimensions** (e.g., `4 columns × 2 rows`, `3×3`, `4×3`), generous padding between items, **zero text, zero labels, zero grid lines, zero borders/frames** (unless icon frames are explicitly wanted — usually omit frames so Canvas renders uniform UI frames).
- **Pure `#FF00FF` solid flat magenta background** with **NO drop shadows, NO floor halos, NO glows leaking onto the magenta** so chroma-keying is pixel-clean.
- **Style lock:** *"Vibrant 16-bit heroic fantasy painted pixel-art illustration, crisp dark outlines, warm sunlit top-left lighting, rich colors"*.
- **Isometric world tiles:** Specify *"exact 2:1 isometric diamond tile (`width = 2 × height`), flat top surface, seamless edges, no side thickness"* for ground tiles, and *"exact 2:1 isometric 3/4 view matching a 2:1 ground grid"* for trees, cottages, walls, and props.

## 2. Slicing & Chroma-Keying (`scripts/`)
1. Write or extend a PowerShell script in `scripts/` using inline C# `.NET System.Drawing`.
2. **Windows PowerShell 5.1 C# 5 Gotchas (always follow):**
   - Do **not** use C# 7 value tuples `(Color, Color)` — define a plain `struct`.
   - Explicitly cast byte arguments in `Math.Min((int)r, (int)b)` to avoid overload ambiguity.
   - Precompute arithmetic variables (`$w = $qw + $padX`) before passing into `New-Object System.Drawing.Rectangle($x, $y, $w, $h)`.
   - Never use `&&` or `||` in PowerShell 5.1 — use `;` and check `$LASTEXITCODE`.
3. **Chroma-key + Despill:** Strip `#FF00FF` magenta via flood-fill from cell edges plus magenta-fringe despill on semi-adjacent border pixels so zero pink halo remains.
4. **Target Dimensions:**
   - Seamless isometric ground diamonds: `192×96` PNGs under `src/assets/iso/<biome>/`.
   - Props / landmarks / trees / cottages: tightly cropped with uniform bottom-center foot anchor under `src/assets/iso/<biome>/` or `src/assets/iso/props/`.
   - Equipment & pickup icons: `96×96` PNGs under `src/assets/iso/icons/`.
   - Skill icons: `128×128` PNGs under `src/assets/iso/icons/`.

## 3. Archival & Contact Sheet QA
1. Render a zoomed labeled contact sheet to `<artifactDir>/scratch/contact_sheet_<name>.png` and visually inspect it with `Read`.
2. Verify zero clipped edges, zero pink fringe, zero accidental cropping of neighboring cells, and cohesive palette with existing biomes.
3. Move raw dropped files from the repo root into `src/assets/sprites_src/gemini_raw/` so the repo root stays clean.

## 4. Wiring & Documentation
- Register new terrain/props in `src/core/IsoSprites.ts` and biome mappings in `src/world/Biomes.ts` / `src/world/TileMap.ts`.
- Register new icons in `src/core/Icons.ts` and keep 1-to-1 item naming, variants, and visual themes synchronized in `src/entities/ItemCatalog.ts`.
- Update `docs/art-and-isometric-plan.md` with the new asset inventory.
- Run `npm run build` (`BypassSandbox: true` on Windows if `vite-plugin-pwa` hits sandbox `realpath EPERM`) and verify zero TypeScript/Vite errors.
