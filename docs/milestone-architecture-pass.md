# Milestone: "Real Architecture" Pass (inserted before Boss Fight)

**Status:** design spec, ready for user sign-off, then engine-programmer implementation.
**Scope lock (per user decision):** autotiled walls + non-rectangular room shapes ONLY.
Explicitly OUT: set-dressing props (columns/banners/fountains), hazards, doors/levers. Do not
fold these back in during this pass even if they'd be easy to add alongside.

**Why:** user feedback was that the dungeon reads as "9/100 vs. a 20-year-old Diablo game" -
every wall is the same `wall_mid` tile and every room is a rectangle (optionally with a tiny
chamfered corner). This is a pure readability/variety pass on geometry that already exists in
`src/world/DungeonGenerator.ts` and `src/world/TileMap.ts` - not a new system.

---

## Part 1 — Autotiled Walls

### What "done" looks like (result, not algorithm)
The 0x72 DungeonTilesetII pack (already licensed and in use - see
`src/assets/sprites/CREDITS.txt`) draws walls as two conceptual rows plus junction pieces:
- **Body row** (`wall_left/mid/right`) — the flat, walked-past "roof" of a wall segment, used
  where a wall tile does NOT border a floor/path tile on its south side (i.e., the player will
  never stand directly south of it looking at its face - it's wall deep inside a wall mass, or
  the far/north side of a thick wall run).
- **Top-cap row** (`wall_top_left/mid/right`) — the "front face" of the wall, used wherever a
  wall tile's south neighbor is floor or path. This is the tile the player actually walks up to
  and reads as a vertical surface, same as Diablo's wall facades. Today's code shows a flat
  `wall_mid` here instead — this is the single biggest contributor to the "flat brown wall"
  complaint and should visually disappear entirely once this ships.
- **Corner/edge pieces** (`wall_edge_top_left/top_right/bottom_left/bottom_right`,
  `wall_edge_left/right/mid_left/mid_right`) — used wherever a wall run turns 90°, i.e. a room
  corner or an L-shaped room's inner bend (see Part 2).
- **T-junction pieces** (`wall_edge_tshape_left/right/bottom_left/bottom_right`) — used wherever
  three wall directions meet at once, which will now happen regularly: every place a corridor
  punches into a straight room wall, and every inner/outer bend of the new L-shape and plus-shape
  rooms (Part 2) produces at least one of these.
- **Outer boundary pieces** (`wall_outer_front_left/front_right/mid_left/mid_right/top_left/top_right`)
  — used only on the map's outermost ring (the literal edge of the generated layout), so the
  dungeon's outer silhouette doesn't look like it's made of the same repeatable interior tile.

**Definition of correct, in one sentence:** a player should never be able to find two
adjacent-but-differently-oriented wall tiles (a turn, a junction, a room edge) that are rendered
with the same flat sprite — every turn should visibly look like a turn.

### Non-goals for this pass
- No new gameplay reads from corners/junctions. See "Tactical read" below — it's a deliberately
  modest, free side-effect, not a new mechanic (no fog-of-war, no AI peeking/ambush behavior).
- No lighting/shadow rework beyond what `renderWallShadows` already does — that function stays
  as-is; it operates per-tile regardless of which wall sprite variant is chosen, so it composes
  for free with autotiling.

### Tactical read (modest, visual-adjacent only)
Because non-convex rooms (Part 2) and autotiled corners now exist together, a player standing in
one leg of an L-shaped room genuinely cannot see an enemy standing in the other leg until they
round the bend — this already happens today for free from the walkable-tile geometry alone
(nothing in rendering or AI needs to change). Call this out to the user as a nice emergent
side-benefit, but do not scope any code around it (no enemy "waits around corner" behavior, no
visibility/fog system) — that would be a new mechanic and is out of scope for an
architecture-only pass.

### Asset-sourcing note (not a new pack — just unused tiles from the one already licensed)
`src/core/Sprites.ts` currently imports `wall.png`, `wall-b.png`, `wall-c.png` — and per
`CREDITS.txt` all three are literally copies of the same `wall_mid.png` source frame (used only
as positional texture variation, see `WALL_VARIANTS` in `TileMap.ts`). None of the top-cap,
corner, T-junction, or outer-boundary tiles listed above have been extracted from the pack yet.
This is `pixel-artist` work before `engine-programmer` can wire up the autotile logic: pull the
~20 additional wall frames named above out of the already-owned 0x72 DungeonTilesetII source
(same place `wall_mid.png`/`floor_*.png` came from), save them under
`src/assets/sprites/` with matching names, register them in `Sprites.ts`, and add one line per
tile to `CREDITS.txt`'s existing 0x72 entry (same license, no new attribution section needed).
No new visual QC contact-sheet should be required beyond confirming these frames are
pixel-consistent with the existing wall tiles (same 16x16, same palette) — they come from the
same sheet.

---

## Part 2 — Non-Rectangular Room Shapes

### Archetypes and target mix
Five archetypes total, including the existing rectangle. Applied as a weighted random pick per
room *attempt*, before carving:

| Archetype | What it is | Bounding-box size |
|---|---|---|
| **Rectangle** (existing) | Plain rect, optional light chamfer (today's `chamferCorners`, unchanged: 1-2 tile triangular corner cut when w,h ≥ 6) | 5–9 tiles (`MIN_ROOM`/`MAX_ROOM`, unchanged) |
| **Octagon** (heavy chamfer) | Same rectangle carve, but chamfer size 2–3 tiles (vs. today's 1-2) and *forced* (not probabilistic) whenever this archetype is picked, producing a clearly 8-sided room rather than a rectangle with nicked corners | 7–9 tiles (needs the chamfer room to still read; below 7 the cut eats too much floor) |
| **L-shape** | Rectangle with one corner quadrant removed | 8–13 tiles per side (new, larger size band — see below) |
| **Plus/cross** | Rectangle with all four corners removed, leaving a cross | 9–13 tiles per side |
| **Large irregular** (multi-rect merge) | Union of 2 overlapping rectangles, overlap ≥ 3 tiles | up to 16×12 bounding box |

**Target proportions, tiered by depth** (mirrors how map size/room count already scale with
depth — deeper floors get visibly more complex, not just bigger):

| Depth | Rectangle | Octagon | L-shape | Plus/cross | Large irregular |
|---|---|---|---|---|---|
| 1–2 | 60% | 20% | 10% | 5% | 5% |
| 3–5 | 45% | 20% | 15% | 10% | 10% |
| 6+ | 35% | 15% | 20% | 15% | 15% |

Rationale: depth 1-2 should still read as a readable, easy-to-navigate intro (mostly rectangles
and gentle octagons); by depth 6 a floor should feel like a real labyrinth, matching the existing
depth-scaled size/room-count/monster-density curve in `DungeonGenerator.ts`/`Encounters.ts`.

### Size-band and fit-size reasoning
- Today's global room range is `MIN_ROOM = 5`, `MAX_ROOM = 9`. That stays as-is for Rectangle
  and Octagon.
- L-shape, Plus, and Large-irregular need their own larger size band (`COMPLEX_MIN = 8`,
  `COMPLEX_MAX = 13` per side, Large-irregular up to 16×12) because removing a quadrant or all
  four corners from a 5-9 tile room leaves legs/arms only 2-3 tiles wide — unplayably cramped,
  and visually unreadable as its intended shape (an L-shape with a 2-tile-wide leg just looks
  like a rectangle with a bite taken out, not a corridor-room). Concrete minimum floor width for
  any leg/arm, regardless of archetype: **4 tiles**, non-negotiable — below that it stops
  reading as "a room you can fight in" and starts reading as "a corridor."
- For L-shape: the removed quadrant should be 35%–55% of the bounding box's total area (randomize
  within that band) so the remaining L keeps both legs ≥ 4 tiles wide.
- For Plus/cross: the surviving central "waist" (where both arms cross) must be ≥ 4 tiles in both
  dimensions; arm length is whatever bounding box minus waist leaves.
- For Large-irregular: this is intentionally the rarest, biggest archetype — treat it as an
  occasional "great hall" set-piece, not a repeatable room type. Cap it at **2 per floor
  regardless of total room count**, even on depth 6+ maps where room attempts go up to 60 — this
  keeps it feeling like a landmark instead of diluting into "every third room is a weird blob."

### Corridor width
No change — `CORRIDOR_HALF_WIDTH = 1` (3-tile-wide corridors) stays as-is. The new room shapes
don't need wider corridors to read correctly; corridors already connect at room centers the same
way regardless of room silhouette.

### Room-count/attempts tuning (flagged for engine-programmer, not a creative call)
Complex-shape rooms have bigger bounding boxes (up to 13×13 and 16×12 vs. today's 9×9 max), so
fewer of them will fit in the same map footprint before `overlaps()` rejects a placement. To
avoid depth-1 floors visibly feeling *emptier* than they do today (fewer successful room
placements per attempt), bump the base `ROOM_ATTEMPTS` from 26 to **32** (keep the existing
`+ (depth - 1) * 2` scaling and the `Math.min(60, ...)` cap as-is). Target outcome: a depth-1
floor should still end up with roughly 8-12 placed rooms, same ballpark as today, not noticeably
fewer just because some attempts are now "bigger shape, didn't fit, rerolled."

### Fallback behavior (design call, affects what the player sees)
If a room attempt rolls a complex archetype (L/Plus/Large-irregular) and it doesn't fit at that
map position (collision via `overlaps()`, or off the map edge) within a reasonable number of
retries, **degrade to a plain Rectangle at that same position/size** rather than discarding the
attempt entirely. This keeps total room count healthy on tight/late-in-generation map space
instead of silently losing rooms whenever the fancy shape couldn't fit — plain rectangles should
always be the safety net, never "no room at all."

---

## Open questions for user sign-off

1. **Depth tiering of shape mix** — are the three tiers above (1-2 / 3-5 / 6+) the right cadence,
   or should it ramp more gradually (e.g. per-depth linear interpolation instead of 3 fixed
   tiers)? Fixed tiers are simpler to implement and match the existing `Math.min(cap, base + ...)`
   style already used for map size/room attempts elsewhere in this file.
2. **Large-irregular "great hall" cap of 2/floor** — fine as a rare landmark, or should the user
   want it even rarer (1/floor, or only appearing from depth 3+) so it stays special?
3. Everything else above (archetype list, size bands, 4-tile minimum leg width, proportions,
   room-attempts bump to 32, rectangle-fallback behavior) is a concrete recommendation ready to
   implement — flag only if the user wants different numbers before `engine-programmer` starts.

No code was written for this milestone — this file is the spec. Next step once the user signs
off: `pixel-artist` extracts the ~20 additional wall tiles (Part 1 asset-sourcing note above),
then `engine-programmer` implements the autotile matching logic and the new room-shape carving in
`src/world/DungeonGenerator.ts`.
