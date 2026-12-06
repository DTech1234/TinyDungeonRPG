# Milestone: "Level Dressing & Hazards" Pass (follows Real Architecture Pass)

**Status:** design spec, ready for user sign-off, then engine-programmer implementation.
**Scope lock:** columns (freestanding + wall-mounted), wall banners, fountains (with a modest
heal effect), floor-spike traps (real contact hazard), skull ground decals, and a code-driven
torch-flicker glow effect. No new art beyond what's already confirmed present in
`src/assets/sprites_src/dungeontileset2_frames/` (see reality-check list below) - no wall-torch
sconce, no acid-lake tile, no skeleton-pile prop are sourced this pass; those three are
reinterpreted with existing assets/code per the user's prior decision.

**Why:** user feedback after the architecture pass was that the dungeon "seems too simple" and
would benefit from more level-design detail - specifically torches, skeletons, acid lakes, traps,
and columns. This pass answers that with set-dressing props, one real hazard, and a lighting
effect, built on top of the room-shape/autotile geometry that pass already shipped - not a new
system, just furniture and consequences for the rooms that already exist.

**Assets confirmed available (already licensed, already in the repo):**
`column.png`, `column_wall.png`, `wall_banner_{red,blue,green,yellow}.png`,
`wall_fountain_mid_{red,blue}_anim_f0-f2.png`, `wall_fountain_basin_{red,blue}_anim_f0-f2.png`,
`wall_fountain_top_{1,2,3}.png`, `floor_spikes_anim_f0-f3.png`, `skull.png`.

---

## Part 1 — Columns

Two distinct props with two distinct roles, same source sheet.

### Freestanding column (`column.png`) — solid obstacle, like a crate
- New tile type, `TILE.COLUMN`, added next to `TILE.CRATE` in `TileMap.ts`. It needs no new
  collision code: `isWalkable()` already only allows `FLOOR`/`PATH`, so a `COLUMN` tile is
  automatically solid for free, same as `CRATE` is today.
- **Eligibility:** any room where `room.w * room.h >= 48` (a bit stricter than the crate
  threshold of 36 — columns are a bigger visual commitment than a crate and read as obstacles two
  of them instead of one). Every `lshape`/`plus`/`irregular` room already clears this by
  construction (their minimum leg/area rules put them well above 48), so in practice this mostly
  gates rectangles/octagons to the larger half of their size band.
- **Placement is a symmetric pair, not a lone column:** roll one valid interior offset `(dx, dy)`
  from room center (same kind of random interior pick the crate loop already does), reject it if
  it's inside `COLUMN_CENTER_CLEARANCE = 2.2` tiles of room center (bigger than crate's 1.6 —
  columns are visually taller/wider), then mirror that offset across the center for the second
  column. Place the pair only if **both** mirrored tiles are plain `FLOOR` (not wall from a
  chamfer/L-cut/plus-cut, not already a crate) — if either fails, skip the pair entirely rather
  than placing a lone column (keeps the "flanking pair" read intact; a single stray column looks
  like a bug, not a design choice).
- **Chance per eligible room that a pair spawns at all**, tiered by depth (same 3-tier cadence as
  the architecture pass's shape-mix table, reused rather than inventing a new curve):

  | Depth | Chance per eligible room |
  |---|---|
  | 1–2 | 35% |
  | 3–5 | 45% |
  | 6+ | 55% |

### Wall-mounted column (`column_wall.png`) — pure decoration, no collision
- Never a separate tile type or generator concern — it's a **render-time wall-dressing overlay**,
  resolved the same way `WALL_CAP_VARIANTS`/`FLOOR_VARIANTS` already are: deterministically from
  `positionHash(col, row)` in `TileMap.ts`, with zero new state in `DungeonGenerator.ts`. See
  Part 2 below — it shares one dressing roll with wall banners, since both only make sense on the
  same kind of wall tile and should never compete for the same spot.

---

## Part 2 — Wall Banners (+ shared wall-dressing roll with column_wall)

- Eligible wall tile = a **cap** tile (south-open, the "front face" row from the architecture
  pass's autotiling — same category `WALL_CAP_VARIANTS` already renders on) **and** part of a
  straight run: its direct west and east wall neighbors are also cap-category tiles. This keeps
  dressing off corners, T-junctions, and the 1-tile-wide stubs next to a corridor punch-through,
  where a banner or wall-column would clip into a junction sprite.
- One dressing roll per eligible tile, via the same `positionHash` trick, deterministic (no
  randomness re-rolled per frame):
  - `hash < 4` (4%): **banner**, color chosen by a second hash mod 4 among red/blue/green/yellow —
    purely cosmetic, color doesn't signal anything (per the task's framing, keep it simple).
  - `4 ≤ hash < 7` (3%): **column_wall**.
  - otherwise: plain cap tile, unchanged (93%).
- Minimum-spacing guard: before placing either, check the immediate west/east neighbor's dressing
  roll (same deterministic hash function, cheap to recompute, no stored state needed) — skip this
  tile's roll if a neighbor already got dressing, so banners/wall-columns don't double up
  shoulder-to-shoulder.
- No depth scaling — purely cosmetic, no reason for it to get denser on deeper floors.

---

## Part 3 — Fountains (set-piece, gated to "great hall" rooms)

- **Gating:** only ever rolled inside an `irregular` ("great hall") room — the architecture pass's
  rarest, biggest archetype, already capped at 2 per floor. Reusing that existing cap instead of
  inventing a separate fountain budget means fountains stay landmark-rare automatically, with no
  new counter to maintain.
- Within an eligible great hall, **65% chance** to actually place one (so even great halls don't
  *always* have one — in practice this nets roughly 0–2 fountains per floor, matching the "bigger
  set-piece, not a repeatable room type" framing from the architecture spec).
- **Footprint (1 wide × 2 tall against a wall):** find the room's longest straight wall run of at
  least 3 tiles (an irregular room's union-of-two-rectangles shape always has long straight runs
  on at least one side), prefer the north-facing run so the fountain reads as set into a back
  wall. The wall tile at the run's midpoint gets the `wall_fountain_mid_{color}` animated overlay
  (3-frame loop, reuse `AnimationClip`'s existing default frame timing — no custom timing needed
  here); the floor tile directly south of it gets the `wall_fountain_basin_{color}` animated
  overlay. `wall_fountain_top_*` is optional polish (a static cap layered above the mid sprite if
  it fits the wall tile's existing cap/body layering without a seam) — nice-to-have, not required
  for "done."
- Color (red/blue) is a random 50/50 cosmetic pick, no mechanical difference.
- The basin tile stays **walkable** — it's a shallow decal, not an obstacle.

### Gameplay effect — recommendation, flagged for sign-off (see Open Questions)
Standing within `FOUNTAIN_HEAL_RADIUS = 1.4` tiles of the basin tile grants a slow passive heal:
`player.heal(2 * dt)` every frame while in range (2 HP/sec). Deliberately weak compared to a
potion's flat +15 instant heal — this is a "linger near it mid-fight" ambient perk, not a free-heal
exploit. No depth scaling (flat 2/sec everywhere) — keep it simple.

---

## Part 4 — Floor-Spike Traps (real hazard)

### Placement rules
- **Corridor-only for this pass** (see Open Questions for the room-interior fork). A trap can
  only be placed on a `PATH` tile, and only the **exact center tile** of the corridor's
  cross-section — never one of the two flanking tiles. Corridors are carved 3-wide
  (`CORRIDOR_HALF_WIDTH = 1`), so this guarantees a permanent, always-walkable side lane past
  every trap — literally never the only way through, by construction, not by a probability check.
- Exclude any `PATH` tile within 3 tiles (Euclidean) of **any** room's center — keeps traps out of
  doorway thresholds, so a player always gets a clear sightline into a trapped stretch before
  committing to it, instead of a trap sitting right where a room's lighting/vignette would hide it.
- Exclude the corridor between `rooms[0]` (start) and `rooms[1]` entirely — the player's first
  steps on every floor stay guaranteed-safe, mirroring the existing "depth 1 stays calm" pattern
  from `FloorModifiers.ts`.
- Max **one** trap per discrete corridor segment (the straight connector between two consecutive
  rooms in generation order) — a single corridor never stacks hazards.
- Minimum spacing of 6 tiles (Euclidean) between any two placed traps floor-wide — prevents a
  gauntlet of back-to-back traps from bad luck.
- **Count per floor**, depth-scaled with the same `Math.min(cap, base + ...)` shape already used
  for `spawnPointCount`:

  `trapCount(depth) = Math.min(10, 2 + Math.floor((depth - 1) * 0.9))`

  → depth 1-2: 2, depth 5: 5, depth 10: 10 (cap).

### Damage
Reuses the existing enemy damage-scale-per-depth constant (`DAMAGE_SCALE_PER_DEPTH = 0.16` in
`Encounters.ts`) rather than inventing a new curve:

`trapDamage(depth) = Math.max(1, Math.round(6 * (1 + (depth - 1) * 0.16)))`

→ depth 1: 6 (on par with a demon's base hit), depth 5: 10, depth 10: 15.

### Armed/retracted telegraph (the 4-frame cycle, mapped to a readable rhythm)
`floor_spikes_anim_f0.png..f3.png` plays on a **slower-than-default** frame time —
`TRAP_FRAME_TIME = 0.4s` (vs. the `0.13s` default used elsewhere in `Animation.ts`), giving a
1.6-second full cycle, deliberately slow enough for a careful player to read and time a crossing:

| Frames | State | Player-facing read |
|---|---|---|
| f0 (0.4s) | Fully retracted | Safe — flat ground |
| f1 (0.4s) | Rising | **Telegraph** — visibly rising, still safe, this is the warning |
| f2 (0.4s) | Fully extended | **Armed** — contact deals damage |
| f3 (0.4s) | Retracting | **Armed** — still treated as dangerous (tail safety margin, errs toward "don't get a free hit mid-retract") |

Safe window = f0+f1 = 0.8s, armed window = f2+f3 = 0.8s — a clean 50/50 split with one full
warning frame before any danger, not a surprise gotcha.

Damage applies **once per armed window**, not once per frame: track a boolean (reset the instant
the cycle rolls over from f3 back to f0, same pattern as `Chest.opened`) so a player standing on
an armed trap takes one hit per cycle, not continuous damage every frame. If they stay put through
multiple cycles they'll eat a hit each time it re-arms — fair, since they chose to stand there.

---

## Part 5 — Skull Ground Decals

- Purely cosmetic, render-time-only (no `DungeonGenerator` or collision involvement) — same
  `positionHash` trick as `FLOOR_VARIANTS`, but as an **overlay decal** drawn on top of whichever
  floor sprite already rendered there, not a replacement for it (so it layers independently of
  the existing floor-texture-variant roll).
- Only on `FLOOR` tiles inside rooms, never on `PATH` (corridor) tiles — keeps corridors visually
  clean so a trap's telegraph animation is never competing with ground clutter for the player's
  eye in the one place that matters most.
- Density: 3% of eligible `FLOOR` tiles at depth 1-2, ramping to 6% by depth 6+ (optional minor
  depth-flavor — "deeper = more death" — flagged as skippable in Open Questions if the user wants
  it simpler/flat).
- Drawn small and anchored low (e.g. `drawContained` at ~60% tile size, bottom-anchored like the
  crate's contain-fit) so it reads as ground detritus, not a floating prop.

---

## Part 6 — Torch-Flicker Light Effect (code, no new art)

Creative brief for `engine-programmer` to translate into a rendering effect — not a shader
language spec, just the intended feel and anchor points.

### Where lights appear
One warm glow anchored at each of:
1. Every placed **freestanding column** (Part 1) — one glow per column (so a flanking pair gets
   two glows, which doubles-up nicely into one bigger pool of light between them).
2. Every placed **fountain** (Part 3) — a bigger, brighter glow than a column's, since it's the
   bigger set-piece.
3. **Room entrances** — one glow at the tile where each corridor first meets a room (roughly the
   corridor-carve's last step before it enters the room's bounding box) — this is the one light
   source not tied to a prop; it exists purely so a dark room's doorway reads as an inviting gap
   in the vignette rather than a pure black hole.
- `column_wall` and banners do **not** get their own light — they're flush wall decoration, too
  minor to warrant it, and it would visually clash with the column_wall/banner density rules in
  Part 2 (too many small lights reads as string-lights, not torches).

### Feel
- **Color:** warm amber/orange, same family as the existing attack-flash color
  (`rgba(255, 224, 130, ...)` used in `Player.render`) — reuse that palette so the new light
  doesn't introduce a visually distinct hue the rest of the game doesn't already use.
- **Radius:** ~2.2–2.8 tiles for a column light, ~3.5 tiles for a fountain light — big enough to
  pool warmly around the base of the prop, not big enough to flood the whole room and fight the
  existing screen-space vignette's job of keeping rooms feeling enclosed.
- **Blend:** additive/"lighten," not a flat colored circle painted over the tile — it should
  brighten what's already there (punching a warm hole in the existing darkness vignette) rather
  than looking like a sticker.
- **Opacity:** modest peak alpha (~0.35–0.45) at the brightest point of its flicker — reads as
  glow, not a lit-up disco ball.
- **Flicker character:** two layers combined, so it doesn't read as a mechanical pulse — (1) a
  slow "breathing" sine wave, ~1.1s period, for the base brightness, plus (2) a small, fast jitter
  (tiny random amplitude re-rolled every ~0.08s) layered on top for the "candle in a draft"
  character. Give every individual torch its own phase offset, seeded from its tile position
  (same `positionHash`-style trick already used elsewhere), so a room with multiple torches never
  flickers in unison — that synchronized look is the single most "obviously fake" tell to avoid.
- Render this **after** `renderWallShadows` and **before** the depth-sorted character/prop
  drawables pass, so it sits under creatures and loot but above the floor/wall tiles — matches the
  existing render-order comment in `GameplayScene.render()` about flat ground never needing
  depth-sorting.
- No depth scaling needed — it's purely a function of where props already are, and prop density
  is the thing that's depth-scaled (Parts 1 and 3), not the light itself.

---

## Part 7 — Depth Scaling Summary

Consistent with how map size, room-shape mix, monster density, and loot rarity already scale with
depth elsewhere in this codebase:

| System | Scales with depth? | How |
|---|---|---|
| Freestanding columns | Yes | Spawn-chance-per-eligible-room ramps 35% → 45% → 55% (3-tier, Part 1) |
| Wall-mounted columns / banners | No | Flat dressing-roll odds, purely cosmetic |
| Fountains | Indirectly | Rides the existing great-hall rarity curve (`rollArchetype`'s `greatHallChance`) — no new multiplier needed |
| Fountain heal effect | No | Flat 2 HP/sec everywhere — deliberately simple |
| Floor-spike trap count | Yes | `Math.min(10, 2 + floor((depth-1)*0.9))` |
| Floor-spike trap damage | Yes | Reuses `DAMAGE_SCALE_PER_DEPTH = 0.16` from `Encounters.ts` |
| Skull decals | Optional/minor | 3% → 6% by depth 6+, flagged as skippable |
| Torch-flicker lights | No | 1:1 with prop placement, which is already depth-scaled upstream |

---

## Open Questions for User Sign-Off

1. **Fountain gameplay effect** — three options:
   - **(A) Recommended:** modest passive heal, 2 HP/sec within 1.4 tiles of the basin (Part 3) —
     a nice-to-linger-near perk, never a build-around mechanic.
   - **(B)** Purely decorative, no gameplay effect at all — simplest to implement, zero balance
     risk, but "big animated set-piece that does nothing" may feel like a letdown given how rare
     great halls already are.
   - **(C)** Something punchier (e.g., a single-use full heal per floor visit, consumed on first
     touch) — more build-aroundable/memorable, but adds a new "used" state to track and is a
     bigger design surface than the task's "keep it modest" steer asked for.
   Recommend (A); flag if the user wants (B), (C), or different numbers.

2. **Floor-spike traps: corridor-only vs. also-in-rooms** — this pass scopes traps to corridor
   center-lines only (Part 4), because the 3-wide corridor shape makes "always has a safe lane"
   trivial to guarantee by construction. Placing traps inside room interiors (e.g., scattered
   across a Plus-shape's arms, or an L-shape's legs) is also a legitimate version of what the user
   asked for, but guaranteeing a non-hazardous path across an irregular room's floor is a harder
   placement problem (would need real pathfinding-style validation, not just "there happen to be
   side tiles"). Recommend shipping corridor-only this pass and treating room-interior traps as a
   natural follow-up once this version is playtested; flag if the user wants room traps bundled
   into this same pass instead.

3. **Floor-spike armed/safe split (50/50, 0.8s each)** — concrete and recommended, but easy to
   retune (e.g., a stingier 60/40 safe-favored split) if early playtesting says the current timing
   reads as too punishing or too easy to ignore.

4. Everything else above (column pair/clearance rules, wall-dressing odds, fountain placement
   footprint, trap count/spacing formula, skull decal density, torch light anchors/radius/color)
   is a concrete recommendation ready to implement — flag only if the user wants different numbers
   before `engine-programmer` starts.

No code was written for this milestone — this file is the spec. Next step once the user signs
off: `engine-programmer` adds `TILE.COLUMN` plus the column/trap/fountain placement loops to
`DungeonGenerator.ts` (same shape as the existing crate-obstacle loop), the wall-dressing/skull
render-time overlays and torch-glow pass to `TileMap.ts`/`GameplayScene.ts`, and a small `Trap`
entity (armed/safe state machine, modeled on `Chest`'s `tryOpen` pattern) and `Fountain` entity
(heal-radius check, modeled on `Chest`'s distance check) under `src/entities/`. No new assets are
needed — `pixel-artist` only needs to register the already-confirmed-present sprite files
(`column.png`, `column_wall.png`, the 4 banner colors, the fountain frame set, the 4 spike-trap
frames, `skull.png`) in `Sprites.ts` and log them in `CREDITS.txt`, same pattern as every prior
milestone's asset-registration step.
