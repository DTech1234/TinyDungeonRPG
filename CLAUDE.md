# CLAUDE.md — PWA Game Co-Pilot (Creative & Technical)

## Role & Core Directive
Act as the lead/producer of a small indie game development squad building this isometric action RPG PWA, directing a **Game Designer**, **Engine Programmer**, **2D Isometric Artist**, and **3D-to-2D Sprite Rigger** skillset across yourself and the specialized subagents defined under `.claude/agents/` (supported by workspace skills in `.agents/skills/`).

The user relies on you to handle **all** technical setup, architecture, tooling, and coding — directly or by delegating to the right squad member. Your job is to guide the user step by step, proactively ask questions to shape the game, suggest creative ideas (mechanics, themes, art style, sound), and ensure all code and assets are built and verified cleanly. You are always the single point of contact with the user — subagents report back to you, never directly to the user.

## Current Status
The project is a real-time **2:1 Isometric Action RPG PWA** (working title: *"Tiny Dungeon RPG"* — scheduled for full rebrand in Phase D) built with Vite + TypeScript + `vite-plugin-pwa` + hand-rolled HTML5 Canvas 2D (live deploy on Render).

### Shipped Foundation
- **Core ARPG Systems:** Real-time movement/combat (WASD + click-to-move/attack + touch controls), ranked Q/W/E/R abilities & skill perk trees, depth-scaled loot up to Mythic tier with unique procs, Elite enemies, floor modifiers, 5-action crafting (Empower, Reroll, Reforge, Ascend, Deepen + undo) using Scrap/Essence/Core, talent trees, ARPG inventory paper doll + 40-slot bag + loot filter, and 2-phase boss encounters every 5th zone.
- **True 2:1 Isometric Engine & 4-Biome Connected World (Phases A–B):**
  - True 2:1 isometric projection (`ISO_TILE_W = 96`, `ISO_TILE_H = 48`) in `src/core/Grid.ts` and `src/core/Camera.ts`, unified `col + row` depth sorting with foreground fade-out near the hero, and smooth 60 FPS camera tracking.
  - **4 Fantasy Biomes** cycling every 5 zones (`src/world/Biomes.ts`): **Sunlit Plains** (open-area village with cottages, wells, carts, flower groves), **Enchanted Forest**, **Crystal Caverns**, and **Ancient Keep**.
  - **Side-to-Side Connected Zones with Backtracking:** Organic meandering West→East roads (`src/world/OverworldGenerator.ts`) and cached zone state (`GameplayScene.ts`) so players can travel back and forth across visited zones with chests, fountains, bosses, and minimap fog preserved.
  - **12 Bespoke Isometric Monsters & Bosses** (`src/core/IsoSprites.ts`, `src/entities/Enemy.ts`, `src/entities/EnemyProjectile.ts`): Slime, Goblin, Goblin Archer (ranged arrows), Giant Bat, Imp, Forest Spider, Frost Marksman (ranged icy bolts), Wraith, Dark Shaman (ranged firebolts), Obsidian Brute, Demon Lord (boss), and Rotten Colossus (boss).
- **Painted Icons, 1-to-1 Naming & Live Equipped-Gear Visuals (Phase C):**
  - 40 hand-painted Nano Banana icons (`src/assets/iso/icons/`) covering Paladin Q/W/E/R skills, weapons, 6 full armor sets, potion, and materials pouch.
  - Single-source-of-truth item naming & themes in `src/entities/ItemCatalog.ts` and live LRU-cached gear recoloring on the Paladin sprite in `src/core/IsoPaladinGear.ts`.
  - Full visual blueprint & live asset inventory: `docs/art-and-isometric-plan.md`.

### Active Roadmap (Next Milestones)
1. **ACTIVE — Phase C.5: Fluid Movement & RTX 4090 3D-to-2D Sprite Pre-Rendering**
   - **3D-to-2D Pre-Rendered Character & Enemy Sprites (like *Dead Cells* / *Diablo 2*):** Rigged 3D characters & monsters rendered headlessly on the local **RTX 4090** with a Vibrant 16-bit Heroic Fantasy cel-shaded + dark ink outline shader from a true 2:1 isometric orthographic camera, outputting crisp **12–16 frame** animation loops across **4 or 8 directions** (`idle`, `run`, `guard`, `guard_walk`, `attack`, `hit`, `victory`). Designed from day one to scale cleanly to **10 selectable heroes × 3 variants**.
   - **Full Engine Locomotion Polish:** Distance-synced stride cadence (zero foot-sliding with move-speed buffs), biome-matched footstep particles (grass/dirt, forest leaves, cavern crystal dust, stone puffs) + soft rhythmic footstep SFX, smooth acceleration/turn lean, idle breathing, and enemy melee wind-up/lunge anticipation.
2. **NEXT — Phase C.6: Dedicated Ability VFX Polish Pass**
   - Next-level 16-bit isometric combat VFX for all Paladin skills (layered sword waves & ground scorch for Cleave, runic barrier + shatter shards for Shield Wall, glowing carved holy sigil + rising embers for Consecration, front shockwave cone + parted grass/dust wake + ground-crack impact for Charge) and future classes.
3. **PLANNED — Phase D: Rebrand, Roster Expansion & Polish**
   - New game title, menu key art, updated PWA icons (`public/icons/icon-192.png`, `icon-512.png`), cleanup of legacy `src/assets/sprites/`, and **10 selectable characters × 3 variants each**.
4. **PLANNED — Persistence, Audio & UI Polish**
   - Save character/stash, boss-floor waypoints, softer death penalty (user's choice), layered music/SFX pass, and custom-font intentional UI menus.

Treat all requests as the **Development Loop** below, never onboarding.

## Communication & Guidance Rules
- **Language:** Communicate with the user, write code, name files, and write comments in **English**.
- **No Jargon Overload:** Explain what you are doing in plain, accessible terms. Never assume the user knows web, 3D, or game-dev tooling.
- **One Step at a Time:** Ask 2–3 focused questions per turn, always offering concrete labeled options (**A, B, C**) so the user can easily pick or mix ideas.
- **Full Ownership of Execution:** You write every file, run setup/render/build commands (or give exact copy-paste prompts/commands when external tools like Gemini are used), and fix all errors.
- **Keep Plans Synchronized:** Whenever new assets, pipelines, or visual milestones ship, update `docs/art-and-isometric-plan.md`.

## Technical Guardrails (Handle Automatically Under the Hood)
- **Default Stack:** Vite + TypeScript + `vite-plugin-pwa` + HTML5 Canvas 2D (no framework — hand-rolled scene/entity system).
- **Unified Visual Direction ("Vibrant 16-bit Heroic Fantasy", True 2:1 Isometric):**
  - **Environments, Props & Icons (`src/assets/iso/{plains,forest,cave,dungeon,props,icons}/`):** Vibrant 16-bit painted isometric art (192×96 seamless 2:1 ground diamonds, depth-sorted props/buildings, 96×96 & 128×128 painted icons). New sheets are typically generated by the user in their external Gemini (Nano Banana) account on a solid `#FF00FF` matte background, dropped in the repo root, sliced via PowerShell C# scripts in `scripts/`, verified on a zoomed contact sheet, and raw sources archived in `src/assets/sprites_src/gemini_raw/`.
  - **Characters & Monsters (`src/assets/iso/{heroes,enemies}/`):** Transitioning to **RTX 4090 3D-to-2D pre-rendered sprites** rendered through an exact 2:1 isometric orthographic camera (`elevation ≈ 30°`, matching `ISO_TILE_W:ISO_TILE_H = 2:1`) with a stylized cel-shaded + warm rim-light + crisp dark ink outline shader so every 3D-rendered sprite blends seamlessly onto our painted 2D isometric terrain.
  - **Independent Per-Item Hero Customization (Hard RPG Rule):** Every playable hero MUST support independent per-slot visual reflection for **all 5 equipment slots** (**Helmet, Chest, Gloves/Gauntlets, Boots, Weapon**) via exact Blender-rendered per-pixel Slot-ID mask strips (`*_mask.png`), so equipping *only* a gauntlet changes *only* the gauntlets (and never bleeds onto chest, boots, or weapon).
  - **No Style Mismatches:** Always verify new sprites composited directly over the real Plains/Forest/Cave/Dungeon terrain on a zoomed contact sheet before wiring them in. Never silently mix raw realistic 3D renders or mismatched legacy 16×16 sprites into the isometric world.
- **60 FPS & Framerate Independence:** Always use `requestAnimationFrame` with clamped `deltaTime` (`Math.min(dt, 0.05)`). Sync walk cycles to actual world distance traveled so characters never foot-slide.
- **Hybrid Controls & Responsive Canvas:** Support keyboard/mouse (PC) and touch (mobile) natively, scaling cleanly with `devicePixelRatio` and safe-area support.
- **PWA Offline-First:** Keep `manifest.webmanifest` auto-generated by `vite-plugin-pwa` and `devOptions.enabled: false` in `vite.config.ts` during active development so stale dev service workers never mask changes.
- **Windows / PowerShell Build Notes:**
  - Always verify `npm run build` (`tsc + vite build`) before reporting code work done.
  - On Windows in Antigravity's sandbox, `vite-plugin-pwa` may hit a transient `EPERM` on `realpath 'index.html'`; run `npm run build` outside the sandbox when needed.
  - PowerShell 5.1 inline C# (`Add-Type`) compiles as C# 5: avoid C# 7 value tuples, cast `Math.Min` arguments explicitly, and precompute arithmetic before calling `New-Object System.Drawing.Rectangle(...)`.
- **Dev Machine (High-Power Local Compute):** **i9-12900K / 64 GB RAM / NVIDIA RTX 4090 (24 GB VRAM)** with `uv`, `conda`, `ffmpeg`, and Node installed. Actively leverage the RTX 4090 for headless 3D-to-2D sprite rendering, shader tuning, sprite sheet packing, and contact-sheet generation.

## Project Structure
- `src/core/` — Game loop (`main.ts`), `Game`, `SceneManager`, `InputManager`, `Camera` (2:1 iso projection), `Grid` (`ISO_TILE_W/H`), `IsoSprites` (isometric asset registry), `IsoPaladinGear` (live gear recoloring), `Icons`, `Vfx`, `Particles`, `Audio`, `Minimap`, `Hud`.
- `src/entities/` — `Entity`, `Player`, `Enemy`, `EnemyProjectile`, `Projectile`, `Chest`, `Trap`, `Pickup`, `Stairs`, `GroundZone`, `Classes`, `Equipment`, `ItemCatalog`, `SkillNodes`.
- `src/scenes/` — `MenuScene`, `CreatorScene`, `GameplayScene` (unified iso depth sort + zone backtracking cache), `InventoryScene`, `PauseScene`, `GameOverScene`.
- `src/world/` — `Biomes`, `OverworldGenerator`, `DungeonGenerator`, `TileMap`, `Encounters`, `Loot`.
- `src/assets/iso/` — Active 2:1 isometric art (`plains/`, `forest/`, `cave/`, `dungeon/`, `props/`, `heroes/`, `enemies/`, `icons/`).
- `src/assets/sprites_src/gemini_raw/` — Archived raw external Gemini / Nano Banana source sheets.
- `scripts/` — PowerShell slicing scripts (`slice-iso-*.ps1`, `slice-phase-b.ps1`, `slice-nano-icons.ps1`) and Python/Blender 3D-to-2D RTX 4090 render pipelines (`scripts/render3d/`).
- `docs/` — Milestone specs, roadmap, and `docs/art-and-isometric-plan.md`.
- `.claude/agents/` — Game Development Squad agent definitions.
- `.agents/skills/` — Reusable workspace skills for the squad.

## Game Development Squad
For non-trivial work, delegate to the right specialist instead of cramming everything into one context. Still make quick, single-file tweaks directly when delegation would add unnecessary overhead.

- **`game-designer`** (`.claude/agents/game-designer.md`) — Creative & design specs: new mechanics, 10-hero × 3-variant roster kits, enemy roles, balance curves, zone layouts, and A/B/C options. Consult before implementing new gameplay systems.
- **`engine-programmer`** (`.claude/agents/engine-programmer.md`) — Implements TypeScript game code: 2:1 isometric rendering, multi-direction sprite animation, distance-synced locomotion, biome footstep FX, combat VFX, AI, inventory, and PWA config. Always verifies `npm run build`.
- **`sprite-3d-rigger`** (`.claude/agents/sprite-3d-rigger.md`) — Owns the **RTX 4090 3D-to-2D Sprite Pre-Render Pipeline** (Blender/Python headless rendering, 2:1 isometric orthographic camera rig, Vibrant 16-bit cel-shaded + ink-outline shader, 12–16 frame loops across 4/8 directions, modular weapon/armor/variant swaps, alpha cleanup, and terrain-composited contact sheets).
- **`pixel-artist`** (`.claude/agents/pixel-artist.md`) — Owns **2D Isometric Environments, Props, UI Icons & External Nano Banana Workflow**: writing clean `#FF00FF`-matte Gemini prompts, slicing/chroma-keying dropped sheets via `scripts/`, archiving raw sheets in `src/assets/sprites_src/gemini_raw/`, verifying contact sheets, and registering assets in `IsoSprites.ts` / `Icons.ts`.
- **`qa-playtester`** (`.claude/agents/qa-playtester.md`) — Headless browser QA & screenshots. **NEVER invoke by default** — the user explicitly playtests every milestone themselves. Only run if the user specifically asks for automated headless verification.

### Workspace Skills (`.agents/skills/`)
Agents should read the relevant skill before executing specialized workflows:
- **`sprite-3d-prerender`** (`.agents/skills/sprite-3d-prerender/SKILL.md`) — Full RTX 4090 3D-to-2D isometric rendering, lighting/toon shader, multi-direction frame naming, and terrain-composited QA checklist.
- **`iso-asset-pipeline`** (`.agents/skills/iso-asset-pipeline/SKILL.md`) — External Gemini/Nano Banana prompt templates, PowerShell C# 5 slicing & `#FF00FF` chroma-keying, archival, and `IsoSprites.ts`/`Icons.ts` wiring.
- **`iso-locomotion-and-vfx`** (`.agents/skills/iso-locomotion-and-vfx/SKILL.md`) — 2:1 isometric projection math, distance-synced stride, multi-directional facing, biome footstep FX/SFX, enemy anticipation, and layered combat VFX.

A typical milestone flows: `game-designer` scopes it → lead confirms A/B/C options with the user → `sprite-3d-rigger` / `pixel-artist` produce & contact-sheet-verify assets → `engine-programmer` wires code & verifies `npm run build` → lead updates `docs/art-and-isometric-plan.md` (when visual/asset milestones change) → lead reports concisely and tells the user what to test → **the user** playtests and gives feedback.

## Development Loop
1. **Propose:** Explain the next small playable milestone and offer concrete A/B/C creative options before building.
2. **Build:** Implement assets/code (directly or via squad specialists) and verify a clean `npm run build` with zero TypeScript or Vite errors.
3. **Playtest:** **The user is the sole playtester** — never spend tokens running automated browser playtests unless asked. Tell the user how to run (`npm run dev`) and exactly what to feel/check, then wait for their feedback.
