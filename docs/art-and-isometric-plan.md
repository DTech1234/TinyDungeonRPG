# Visual & Isometric Overhaul Blueprint

## 1. Visual Style Lock

Approved style: **Vibrant 16-bit Heroic Fantasy** in **true 2:1 Isometric** view (`ISO_TILE_W = 96`, `ISO_TILE_H = 48`) with expressive, readable hero proportions and 4 cycling biomes every 5 zones.

---

## 2. Dual-Pipeline Art Architecture (Locked)

To combine **painterly 2D world richness** with **ultra-fluid 12–16 frame multi-directional character movement** (and scale effortlessly to **10 selectable heroes × 3 variants**), the project uses two tightly matched pipelines sharing one unified **Vibrant 16-bit Heroic Fantasy** palette, warm top-left sunlight, and crisp dark ink outlines:

1. **2D Painted Environments, Props & Icons (`pixel-artist` + `.agents/skills/iso-asset-pipeline/SKILL.md`):**
   - Generated via external Gemini (Nano Banana) on pure `#FF00FF` magenta backgrounds, sliced/chroma-keyed via PowerShell C# scripts (`scripts/`), raw sheets archived in `src/assets/sprites_src/gemini_raw/`, and verified on zoomed contact sheets.
   - Covers all 4 biome terrain diamonds (`192×96`), village cottages, trees, dungeon walls, interactive props, `96×96` equipment/pickup icons, `128×128` skill icons, menu key art, and PWA icons.
2. **RTX 4090 3D-to-2D Pre-Rendered Characters & Monsters (`sprite-3d-rigger` + `.agents/skills/sprite-3d-prerender/SKILL.md`):**
   - Rigged 3D heroes and monsters rendered headlessly on the local **NVIDIA RTX 4090 (24 GB VRAM)** through an exact **2:1 isometric orthographic camera** (`elevation = 30°` / Blender `rotation_x = 60°`, `sin(30°) = 0.5`).
   - Styled with a **3–4 band cel-shaded toon ramp + warm sunlight + cool shadows + crisp dark ink silhouette outline** (no raw realistic 3D shading, no baked ground shadows).
   - **Fluid animation targets:**
     - `run` / `walk`: **12–16 frames** (cyclic, distinct left/right contact → passing → high-point stride)
     - `guard_walk`: **12 frames** (armored march behind raised shield)
     - `idle` / `guard`: **8–12 frames** (living breathing + cloak/weapon sway)
     - `attack`: **8–10 frames** (wind-up → strike arc → follow-through)
     - `hit`: **4 frames**; `victory`: **10–12 frames**
   - **Multi-directional facings:** **8 directions** (`S, SW, W, NW, N, NE, E, SE`) for asymmetrical heroes (sword-right / shield-left never flip hands), or 5 mirrored angles for symmetrical creatures — packed into compact PNG sprite strips to keep PWA precache size lean.
   - **Modular Variant Readiness:** Rigs, gear attachments (helms, shields, weapons, capes), and palettes live under `scripts/render3d/` so batch-rendering **10 heroes × 3 variants** is automated and reproducible.
   - **Mandatory QA Gate:** Every pre-rendered batch is composited directly onto real `src/assets/iso/plains/floor_0.png` and `dungeon/floor_0.png` tiles on a zoomed contact sheet before wiring into the engine.

---

## 3. Complete Live Asset Inventory (`src/assets/iso/`)

All production assets live under `src/assets/iso/`, with raw external Gemini source sheets archived under `src/assets/sprites_src/gemini_raw/`.

### A. 4 Fantasy Biomes & Open-Area Landmarks (`src/world/Biomes.ts`, `src/world/OverworldGenerator.ts`, `src/world/TileMap.ts`)

Zones cycle every 5 depths (ending in a boss zone) with connected West (back) ↔ East (forward) zone caching in `src/scenes/GameplayScene.ts`:

| Biome | Zones | Layout | Ground & Paths (`192×96` diamonds) | Walls, Trees & Structures | Props, Landmarks & Decals |
|---|---|---|---|---|---|
| **Sunlit Plains** | 1–5, 21–25, 41–45 | Open-area village & meadows | `plains/floor_0..3.png` (grass, wildflowers, clover), `plains/path.png` (cobble road) | `wall_tree`, `tree_pine`, `bush_flowers`, `wall_hedge`, `wall_ruin` | `house_thatch`, `house_tile`, `house_ruin`, `well`, `cart`, `signpost`, `boulders_berry`, `column`, `crate`, `fountain`, `stairs`, `decal_flowers`, `decal_rocks` |
| **Enchanted Forest** | 6–10, 26–30, 46–50 | Open-area woodland clearings | `forest/floor_0..1.png` (emerald moss & leaves), `forest/path.png` (dirt trail) | `wall_tree` (canopy oak), `wall_willow` (firefly willow), `decal_ferns` | `house_ruin`, `column` (rune monolith), `crate` (hollow log), `fountain` (cascading spring), `stairs` (glowing forest portal), `decal_mushrooms`, `decal_ferns` |
| **Crystal Caverns** | 11–15, 31–35 | Winding organic caverns | `cave/floor_0..1.png` (slate stone), `cave/path.png` (cavern trail) | `wall_crystal` (glowing cyan crystal cliff), `wall_cliff` (slate rock) | `column` (stalagmite), `crate` (miner barrel & pickaxe), `fountain` (crystal pool), `stairs` (torchlit cavern tunnel), `decal_crystals`, `decal_rubble` |
| **Ancient Keep** | 16–20, 36–40 | Stone chambers & castle halls | `dungeon/floor_0..1.png` (carved flagstones), `dungeon/path.png` | `wall_brick` (castle stone), `wall_torch` (lit torch sconce) | `column` (gothic pillar), `crate` (iron-bound barrel/chest), `fountain` (lion-head basin), `stairs` (golden dungeon stairs), `banner` (crimson heraldry), `decal_skull` |

Shared interactive props (`src/assets/iso/props/`):
- **3D-to-2D Animated Props (Phase C.5d, 153 KB total optimized):**
  - `chest_3d.png` (10f @ `128×128`) — closed oak/gold chest with idle glint → elastic lid burst open + treasure spill (`src/entities/Chest.ts`)
  - `trap_3d.png` (12f @ `128×128`) — flush 2:1 diamond floor plate → telegraph peek → rapid steel spike snap & retract (`src/entities/Trap.ts`)
  - `fountain_3d.png` (12f @ `128×128`) — seamless cascading 4-stream carved stone healing fountain with animated ripples & orb (`src/world/TileMap.ts`)
  - `loot_3d_potion.png`, `loot_3d_weapon.png`, `loot_3d_helm.png`, `loot_3d_armor.png`, `loot_3d_boots.png` (12f × 360° spin @ `96×96`) — spinning ground loot turntables with hover bob & rarity beams (`src/entities/Pickup.ts`)
- `gate_closed.png`, `gate_open.png` (`src/entities/Stairs.ts`), `banner_yellow.png`, `banner_red.png` (plus 2D `chest_closed/open` & `spike_f0..3` fallbacks).

### B. Monsters & Bosses (12/12 Bespoke Creatures Upgraded to 8-Dir 3D-to-2D!)
Loaded via `src/core/IsoSprites.ts` (`src/assets/iso/enemies/`). **All 12/12 monsters & bosses** now run full **8-direction 3D-to-2D pre-rendered atlases** (`idle` + `run`, 1,984 frames total across Act 1 + Act 2, ~4.7 MB optimized):

| Monster / Boss | Unlock Zone | Combat Role | Sprite Pipeline & Files |
|---|---|---|---|
| **Slime** | Zone 1 | Melee (`hop` squash-stretch leap) | **3D-to-2D 8-dir:** `slime_3d_idle` (8×8), `slime_3d_run` (8×12) |
| **Goblin** | Zone 1 | Melee (`walk` cleaver & buckler) | **3D-to-2D 8-dir:** `goblin_3d_idle` (8×8), `goblin_3d_run` (8×12) |
| **Goblin Archer** | Zone 2 | Ranged — bow, quiver & aim glint | **3D-to-2D 8-dir:** `goblin_archer_3d_idle` (8×8), `goblin_archer_3d_run` (8×12) |
| **Giant Bat** | Zone 2 | Fast melee (`fly` full crimson wingbeat) | **3D-to-2D 8-dir:** `bat_3d_idle` (8×8), `bat_3d_run` (8×12) |
| **Imp (`demon`)** | Zone 2 | Melee (`walk` horned imp + trident) | **3D-to-2D 8-dir:** `demon_3d_idle` (8×8), `demon_3d_run` (8×12) |
| **Forest Spider** | Zone 3 | Fast melee (`scuttle` 8-legged tripod gait) | **3D-to-2D 8-dir:** `spider_3d_idle` (8×8), `spider_3d_run` (8×12) — *re-painted in 3D with rich forest-emerald carapace, golden-amber chevrons, amber knee rings & ruby eyes* |
| **Demon Lord (`boss_demon`)** | Boss 5, 15, 25… | 2-phase boss (`192×192` horned overlord) | **3D-to-2D 8-dir:** `boss_demon_3d_idle` (8×10), `boss_demon_3d_run` (8×14) |
| **Frost Marksman (`bone_archer`)** | Zone 4 | Ranged — icy spectral bolts | **3D-to-2D 8-dir:** `bone_archer_3d_idle` (8×8), `bone_archer_3d_run` (8×12) |
| **Wraith (`ghost`)** | Zone 4 | Melee (`hover` billowing ethereal cloak) | **3D-to-2D 8-dir:** `ghost_3d_idle` (8×8), `ghost_3d_run` (8×12) |
| **Dark Shaman (`wizard`)** | Zone 5 | Ranged — glowing amber firebolts | **3D-to-2D 8-dir:** `wizard_3d_idle` (8×8), `wizard_3d_run` (8×12) |
| **Obsidian Brute (`knight`)** | Zone 6 | Heavy armored melee (`heavy` battleaxe) | **3D-to-2D 8-dir:** `knight_3d_idle` (8×8), `knight_3d_run` (8×12) |
| **Rotten Colossus (`boss_zombie`)** | Boss 10, 20, 30… | 2-phase boss (`192×192` mossy undead titan) | **3D-to-2D 8-dir:** `boss_zombie_3d_idle` (8×10), `boss_zombie_3d_run` (8×14) |

### C. Playable Paladin & Modular 3D Holdout Equipment Layers
- **Modular Base Paladin (`src/assets/iso/heroes/paladin_3d_*.png` + `*_mask.png`, 576 frames):**
  - Bare heroic unhelmeted head + empty weapon hand so every helmet & weapon attaches cleanly as a real 3D layer; exact per-pixel Slot-ID masks independently recolor **Chest (plate/pauldrons/cape/tabard/shield)**, **Gloves (gauntlets/forearms)**, and **Boots (knees/greaves/boots)** across all 8 directions × 72 frames.
- **Modular 3D Holdout Weapons (`src/assets/iso/heroes/gear/paladin_wep_0..6.png`, `24×24` `3072×3072` atlases, 1.34 MB total):**
  - `paladin_wep_0` (*Squire's Shortsword*), `paladin_wep_1` (*Knight's Broadsword*), `paladin_wep_2` (*Oaken War Mace* — flanged spiked mace + emerald crown), `paladin_wep_3` (*Sapphire Runeblade*), `paladin_wep_4` (*Crimson Flamebrand* — wavy flamberge), `paladin_wep_5` (*Sunforged Warhammer* — massive golden two-faced anvil warhammer), `paladin_wep_6` (*Astral Greatsword*).
- **Modular 3D Holdout Helmets (`src/assets/iso/heroes/gear/paladin_helm_0..5.png`, `24×24` `3072×3072` atlases, 1.62 MB total):**
  - Bare heroic head when unequipped, or `paladin_helm_0` (*Traveler's Leather Hood*), `paladin_helm_1` (*Militia Iron Barbute*), `paladin_helm_2` (*Sylvan Warden Helm* with stag antlers), `paladin_helm_3` (*Royal Cobalt Greathelm* with golden wings & blue plume), `paladin_helm_4` (*Crimson Vanguard Visor* with battle horns), `paladin_helm_5` (*Sunforged Crown* with sunburst spikes & violet plume).
  - Rendered with Blender `ShaderNodeHoldout` depth occlusion so arms, torso, shield, and cape cleanly occlude weapons/helmets in every frame and all 8 directions; ready to accept future slots (Shield, Cape, Pauldrons) via `drawPaladinGearLayer` in `src/core/IsoSprites.ts`.

### D. Painted Spell, Equipment & Pickup Icons (`src/assets/iso/icons/`, 40 PNGs)
- **Paladin Spell Icons (4, `128×128`):** `skill_paladin_q.png` (Charge), `skill_paladin_w.png` (Shield Wall), `skill_paladin_e.png` (Cleave), `skill_paladin_r.png` (Consecration) + ornate beveled HUD frames & radial cooldown sweep (`src/core/Hud.ts`).
- **Weapons (10, `96×96`, 1-to-1 with `src/entities/ItemCatalog.ts`):**
  - Paladin (`weapon_paladin_1..7.png`): *Squire's Shortsword, Knight's Broadsword, Oaken War Mace, Sapphire Runeblade, Crimson Flamebrand, Sunforged Warhammer, Astral Greatsword*.
  - Mage (`weapon_mage_1..2.png`): *Apprentice Oak Staff, Archmage Astral Scepter*.
  - Archer (`weapon_archer_1.png`): *Hunter's Shortbow*.
- **Armor Sets (24, `96×96` — full 6 matching sets across all 4 slots):**
  - `armor_helmet_1..6.png`, `armor_chest_1..6.png`, `armor_gloves_1..6.png`, `armor_boots_1..6.png` (*Traveler's Leather → Militia Iron → Sylvan Warden → Royal Cobalt → Crimson Vanguard → Sunforged*).
- **Pickups & Materials (2, `96×96`):** `pickup_potion.png` (Ruby Healing Potion), `pickup_materials.png` (Artisan's Materials Pouch).
- **Remaining for Future Classes (Phase D):** Mage & Archer spell icons + additional class weapons.

### E. Asset Processing & Rendering Scripts (`scripts/`)
- `scripts/slice-iso-assets.ps1` — Phase A terrain diamonds, props, Paladin & Act 1–2 monsters.
- `scripts/slice-iso-anims.ps1` — Locomotion v1 sheets with jump-height preservation.
- `scripts/slice-phase-b.ps1` — Phase B village houses, Forest/Cave/Dungeon biomes & bespoke ranged/brute/boss monsters.
- `scripts/slice-nano-icons.ps1` — Slices & chroma-keys all 40 painted Nano Banana equipment, pickup, and skill icons.
- `scripts/render3d/iso_studio.py` — Shared RTX 4090 Blender 5.3 2:1 isometric studio (orthographic `30°` camera, 3-band cel-shaded toon shader, inverted-hull ink outline, 2× supersampled downsample + 1px silhouette ink pass, 8-direction strip packer, and terrain-composited QA builder).
- `scripts/render3d/render_paladin_modular.py` — Modular Blender Holdout renderer producing bare-head Base Paladin + masks + 7 distinct 3D weapons + 6 distinct 3D helmets packed in exact `24×24` (`3072×3072`) atlases (`--preview-qa` and `--render-all`).
- `scripts/render3d/hunyuan_to_3d.py` — Local RTX 4090 **Tencent Hunyuan3D-2mini** Image-to-3D converter that reconstructs true full-volume sculpted `.glb` meshes directly from our exact Nano Banana concept sprites with magenta-free front/back painted vertex colors (~5s per monster on RTX 4090).
- `scripts/render3d/animate_glb_monster.py` — Blender 5.3.1 headless auto-rigger (deterministic anatomical smooth bone weighting for bipeds, hoppers, flyers, hover wraiths, and 8-legged scuttlers) + vibrant painted 3-band cel shader + 8-direction sprite strip exporter.
- `scripts/render3d/render_props_3d.py` — Blender 5.3.1 animated interactive world props renderer (bursting treasure chest, snapping 2:1 diamond spike trap, seamless cascading healing fountain, and 5 spinning 360° 3D ground loot turntables).

---

## 4. Rollout Status

- [x] **Phase A — Isometric Engine + Plains Vertical Slice + Animation v1:** True 2:1 isometric projection, WASD rotation, unified depth sorting with foreground fade-out, Plains biome, Paladin run/shield-walk/2-frame slash, isometric combat VFX, and 4-frame monster cycles.
- [x] **Phase B — All 4 Biomes + Open-Area Connected World + Ranged Monsters & All 12 Creatures:** Sunlit Plains (+ village cottages/wells/carts/bushes), Enchanted Forest, Crystal Caverns, Ancient Keep, side-to-side connected zones with full backtracking cache, ranged monster AI + wall-blocking projectiles, and zero remaining legacy 16×16 monster sprites.
- [x] **Phase C — Painted Spell & Equipment Icons + 1-to-1 Naming + Live Hero Gear Visuals:** 40 painted Nano Banana icons, unified `src/entities/ItemCatalog.ts`, ornate HUD skill bar, and live Paladin armor/cape/helm/boots/blade/slash visuals.
- [x] **Phase C.5a — RTX 4090 3D-to-2D Paladin Pipeline + Full Engine Locomotion Polish:** Installed portable Blender 5.3.1, built `scripts/render3d/iso_studio.py` + `rig_paladin.py`, rendered & verified 8-direction × 72-frame Paladin atlases (576 frames, 1.37 MB optimized) with atlas-aware live gear recoloring, and shipped full 2-A locomotion polish (8-dir facing with hysteresis, 360° Cleave spin, distance-synced stride, biome-matched footstep dust/grass/leaves/crystal/stone particles + soft procedural footstep SFX, turn lean, stop settle, enemy idle breathing & melee wind-up/lunge anticipation).
- [x] **Phase C.5b (Batch 1) — Act 1 3D-to-2D Monsters & Exact 5-Slot Gear Customization:** Rendered & wired 8-direction `idle` + `run` 3D-to-2D atlases for all 7 Act 1 creatures (Slime, Goblin, Goblin Archer, Giant Bat, Imp, 8-legged Forest Spider, and 192×192 Demon Lord boss) with 8-direction facing in `Enemy.ts`, plus pixel-exact 5-slot equipment masking (`Helmet / Chest / Gloves / Boots / Weapon`) on the Paladin.
- [x] **Phase C.5c — Modular 3D Holdout Gear Layers (7 Weapons + 6 Helmets, Ready for Future Slots):** Rendered bare-head/empty-hand Base Paladin + masks + 7 distinct 3D weapons (Shortsword, Broadsword, Oaken War Mace, Sapphire Runeblade, Crimson Flamebrand, Sunforged Warhammer, Astral Greatsword) + 6 distinct 3D helmets (Leather Hood, Iron Barbute, Sylvan Antler Helm, Royal Winged Greathelm, Crimson Visor, Sunforged Crown) as Holdout-occluded `24×24` (`3072×3072`) atlases, wired live into both gameplay and the Inventory paper doll.
- [x] **Phase C.5b (Batch 2) — Act 2 3D-to-2D Monsters & Forest Spider 3D Repaint:** Generated full-volume Hunyuan3D-2mini meshes & rendered 8-direction `idle` + `run` 16-bit cel-shaded atlases for all 5 remaining Act 2 creatures (Frost Marksman, Wraith with billowing hover rig, Dark Shaman, Obsidian Brute, and 192×192 Rotten Colossus Boss), re-painted the 8-legged Forest Spider cleanly in 3D anatomical space (deep forest-emerald shell, golden-amber chevrons, knee rings, ruby eyes — zero purple bleed), optimized all 12 strips with `ffmpeg` (72.8% size reduction), and wired all 12/12 creatures into `src/core/IsoSprites.ts`.
- [x] **Phase C.5d — 3D Animated Interactive World Props + Isometric Minimap & Silhouette Hit Polish:** Pre-rendered 8 cel-shaded 3D-to-2D prop strips in Blender 5.3.1 (`chest_3d` 10f lid burst + idle glint, `trap_3d` 12f 2:1 diamond snapping spikes, `fountain_3d` 12f cascading waterfalls & ripples, and 5 spinning 360° 3D ground loot pickups — 153 KB total after `ffmpeg`), upgraded `Minimap.ts` to true 2:1 isometric projection with exact camera direction parity and facing chevron, and replaced legacy `source-atop` square hit/status boxes and `fillRect` particles with pixel-perfect silhouettes and glowing fantasy sparks.
- [x] **Phase C.6 — Dedicated Ability VFX Polish Pass:** Upgraded all 4 Paladin abilities in `Vfx.ts`, `GroundZone.ts`, and `Player.ts` with layered 2:1 isometric VFX: **Charge** front Aegis shockwave cone + parted dust/turf wake + 8-direction 3D afterimages + radial ground-crack impact fissures; **Shield Wall** rotating etched runic ground ring + tumbling golden/azure crystalline shatter shards on expiry/detonation; **Cleave** weapon-themed radiant sword waves + lingering charred/ember isometric ground scorch; and **Consecration** carved bronze-etched glowing cathedral sigil + skyfall pillar + rising holy embers.
- [ ] **Phase D (In Progress) — Rebrand to `Tiny RPG`, Menu Key Art, PWA Icons & 10-Hero × 3-Variant Roster:**
  - [x] Rebranded title, manifest, victory screen, and overhauled `MenuScene.ts` (Title Screen with Options/Controls + live 3D Paladin), `CreatorScene.ts` (live 8-dir 3D Paladin turntable + 7 gear tiers), `GameOverScene.ts`, and `VictoryScene.ts` (live 3D Victory Paladin); removed 186 unused legacy sprites/animations and dead top-down `TileMap.ts` code.
  - [x] Processed, optimized, and wired painted Gemini UI key art (`src/assets/iso/ui/menu_key_art.jpg`, `victory_art.jpg`, `gameover_art.jpg` @ 1280×720, 562 KB total) and new **Tiny RPG** PWA icons (`public/icons/icon-512.png`, `icon-192.png`).
  - [ ] Expand the roster toward **10 selectable heroes × 3 variants** (starting with Mage & Archer 3D-to-2D rigs + painted spell icons).
- [x] **Phase E — Audio Polish & Subtle Living Biome Ambience:**
  - [x] **Restored Crisp Dry SFX & Real Orchestral Music (`src/core/Audio.ts` + `src/core/Music.ts`):** Kept the tight, dry, punchy combat SFX (no muddy reverb wash or extra pitch chimes) and real orchestral MP3 tracks (`menu_ashbringer`, `explore1_dark_forest_theme`, `explore2_dungeon_ambience`, `boss_epic_boss_battle`) + real sampled monster roars/growls, adding dry biome footsteps and crisp `uiClick`, `fountainHeal`, `trapSnap`, `shieldSlam`, and `shieldShatter` accents.
  - [x] **Ultra-Subtle Biome Ambience (`src/core/Ambience.ts`):** Replaced the old static 55 Hz drone with a quiet, non-intrusive background texture sitting softly behind the music (Plains warm meadow breeze + rare distant soft bird; Forest leaf rustle + distant owl; Crystal Caverns quiet air + occasional natural echoing water droplet; Ancient Keep stone draft + gentle torch crackle — zero synthetic chimes or whistles, smoothly crossfading across biomes and ducking on Pause).
  - [ ] *(Optional Future)* Replace orchestral MP3s / ambient loops with external AI-generated or recorded audio files (e.g. Suno / ElevenLabs / CC0 field recordings) dropped into `src/assets/audio/` whenever desired.

---

## 5. Audio, Combat SFX, Music & Living Biome Ambience Blueprint (Phase E)

To match the vibrant 16-bit 3D-to-2D visual bar — and remove the last external audio files (`src/assets/audio/music/*.mp3` and `src/assets/audio/sfx/monsters/*.mp3`) so **Tiny RPG** is 100% original and offline-first — the audio engine will be rebuilt around **three cleanly mixed buses** (`SFX`, `Ambience`, `Music`) plus **biome-aware acoustic reverb**:

### A. Living Biome Ambience Engine (`src/core/Ambience.ts`)
Replaces the old static 55 Hz drone in `Audio.ts` with a **dual-layer living soundscape** (soft continuous atmospheric bed + stereo-panned organic one-shots scheduled at randomized intervals, crossfading smoothly over `1.2 s` on biome changes and ducking cleanly during pause/menus):

| Biome | Continuous Atmospheric Bed | Organic Randomized One-Shot Events (Stereo) | Acoustic Space |
|---|---|---|---|
| **Sunlit Plains** | Warm meadow breeze gently swelling through grass | Cheerful songbird chirps & 2-note morning melodies, soft breeze gusts rustling village trees | Open, bright, dry air |
| **Enchanted Forest** | Shaded woodland air & canopy rustle | Woodland crickets/cicadas, distant hollow owl hoots, branch rustles, faint firefly crystal twinkles | Soft leafy early reflections |
| **Crystal Caverns** | Deep subterranean cavern air draft | Echoing **water droplets** (`plink… plop…`), glassy cyan crystal harmonic hums, faint distant pebble tumbles | Long, wet cavern echo |
| **Ancient Keep** | Cold stone-hall drafts & castle stillness | Warm crackling wall torches, distant iron chain/gate creaks, hollow stone-corridor gusts | Medium gothic stone hall |

### B. Rebuilt Combat, Spell, Prop, Monster & UI SFX (`src/core/Audio.ts`)
- **Weapon-Matched Swings & Impacts:**
  - *Swords / Greatswords:* Crisp layered steel air-slice + meaty impact crunch.
  - *Maces / Warhammers:* Heavy low-end blunt thud + armor rattle.
  - *Runeblades / Flamebrand / Astral:* Blade swing layered with harmonic crystalline ring or fiery crackle.
  - *Critical Hits:* Sub-bass punch + bright steel harmonic ring + sparkling high chime.
  - *Player Hurt & Shield Block:* Armored plate clank on hurt; resonant bell-like steel parry clang on block.
- **Paladin 4-Ability Signature Audio (Synced 1-to-1 with Phase C.6 VFX):**
  - **Charge (`Q`):** Rising wind-tunnel Aegis rush → heavy armored ground-crack shield slam on arrival.
  - **Shield Wall (`W`):** Sacred crystalline dome chime on cast → metallic energy-ripple ping on absorbed hits → **crystalline glass/runic shard shatter** (plus shockwave/detonation boom at Rank 2/3) on expiry.
  - **Cleave (`E`):** Deep 360° blade cyclone whoosh + searing ember ground-scorch sizzle (double-whirl crimson layer at Rank 3).
  - **Consecration (`R`):** Deep cathedral bell toll + skyfall light-pillar roar + warm shimmering holy choir chord + detonation blast.
- **Interactive World Props & UI Foley (Synced with Phase C.5d 3D Props):**
  - *Treasure Chest:* Latch pop → creaking vaulted lid burst → sparkling cascade of gold coins.
  - *Spike Trap:* Subtle metallic warning click on telegraph peek → sharp mechanical steel-blade snap-up.
  - *Healing Fountain:* Soft magical aqua chime & cascading water swell on heal.
  - *Loot & Pickups:* Material-matched drop clinks (glass potion, steel blade, plate armor) + tiered Rare / Legendary / Mythic crystal arpeggio fanfares.
  - *UI & Crafting:* Warm fantasy wood/parchment clicks, blacksmith anvil ring on craft/empower, coin clink on salvage, and heroic Level Up chord.
- **100% Original Monster Vocalizations (Retiring Legacy External MP3s):**
  - Distinct synthesized/layered creature voice cues per family: jelly squelch-hop (Slime), raspy goblin cackle (Goblin/Archer), leathery screech (Bat), insectoid chitter (Spider), hollow spectral wail (Wraith), arcane chant crackle (Dark Shaman), armored grunt (Obsidian Brute), and earth-shaking boss roars (Demon Lord & Rotten Colossus).

### C. Original Biome-Matched Soundtrack & Stingers (`src/core/Music.ts` + Offline Render Pipeline)
Replaces all 4 external MP3s (`10.8 MB`, including CC BY 4.0 `menu_ashbringer.mp3`) with compact, seamless, 100% original **16-bit Heroic Fantasy** tracks (rendered locally via Python/SoundFont/DSP synthesis on our machine and loudness-normalized to `-16 LUFS`, `< 3.5 MB` total):
- **Title / Menu Theme:** Warm heroic harp, strings, and noble horn motif.
- **4 Dedicated Biome Exploration Themes:**
  - *Sunlit Plains:* Bright pastoral lute, flute, and adventurous marching pulse.
  - *Enchanted Forest:* Mysterious emerald harp arpeggios, wooden flute, and warm pad.
  - *Crystal Caverns:* Shimmering celesta/marimba echoes over deep pulsing cello.
  - *Ancient Keep:* Gothic harpsichord, brass harmonies, and taut war percussion.
- **Boss Battle Theme:** High-energy orchestral/16-bit showdown theme with driving percussion and dramatic brass.
- **Ending Stingers:** Triumphant **Victory Fanfare** (`VictoryScene`) and noble somber **Defeat Dirge** (`GameOverScene`).

### D. Phase E Rollout Status
- [x] **Crisp Dry Combat SFX & Real Orchestral Music (`src/core/Audio.ts` + `src/core/Music.ts`):** Restored after playtest (synthetic MIDI/Karplus-Strong music and reverb-layered SFX proved too cluttered/fatiguing).
- [x] **Ultra-Subtle Living Biome Ambience (`src/core/Ambience.ts`):** Quiet organic breeze, distant meadow bird, forest leaf/owl, echoing cave water droplets, and soft keep torch crackle sitting unobtrusively behind the music.
- [ ] *(Optional Future)* Drop-in external studio/AI-generated biome music & field-recorded ambient MP3s if we later want custom non-synthesized tracks per biome.
