# Milestone: Stairs Wayfinding, Corridor Connectivity, and Deep-Floor Balance

Follows the Level Dressing milestone (wall banners/columns/fountains/traps). Addresses three
confirmed playtest problems: no way to find the stairs, long disconnected-feeling corridors, and
one-shotting everything by depth 10. This is a design spec only — no TypeScript included. Grounded
in the current code in `src/world/DungeonGenerator.ts`, `src/world/TileMap.ts`,
`src/world/Encounters.ts`, `src/world/Loot.ts`, `src/entities/Player.ts`, and
`src/scenes/GameplayScene.ts`.

---

## A. Stairs Wayfinding via Banner Trail

### A1. Reserve one banner color exclusively for the trail

**Recommendation: reserve Yellow (`bannerYellow`) for the trail.** Remove it from the random
decorative pool entirely — decorative wall dressing becomes a 3-way pick between Red, Blue, and
Green only. Rationale:

- Yellow/gold reads universally as "path/quest marker" in action games — it won't need an
  in-game tutorial prompt to be understood.
- Blue and Red are already load-bearing colors elsewhere (fountain mid/basin pairs are
  blue-or-red, per `FountainPlacement`). Reusing either for the trail risks a player seeing a blue
  *fountain* in a great hall and wondering if it's part of the trail. Yellow avoids that collision
  entirely. Green has no existing meaning, but Yellow is the stronger "follow me" read, so it's
  the better exclusive pick.
- This is a genuine creative-fork decision — **flagged for user sign-off below.**

**Decorative pool after the change:** `wallDressingRoll`'s existing 4%-chance banner roll keeps
its exact same odds (`hash < 4`), just picks `colorIndex = hash2 % 3` across
`[bannerRed, bannerBlue, bannerGreen]` instead of mod 4. No visible change to how often decorative
banners show up — only yellow disappears from the random mix.

### A2. Trail computation

- Once a floor's rooms/corridors are generated and the player's spawn room and the stairs room are
  both known, run a single BFS/shortest-path pass over the walkable tile graph (FLOOR+PATH tiles)
  from the player's spawn tile to the stairs tile. This is the same kind of graph walk the
  corridor rework in section B needs internally, so it's not new infrastructure — just run once per
  floor at generation/load time, not per frame.
- Walk the resulting path tile-by-tile. **Every 4 tiles of path distance**, look for the nearest
  eligible trail-wall tile (defined below) within a couple of tiles of that point along the path
  and place a trail (yellow) banner there. If no eligible tile is found within a short search
  window, skip that breadcrumb and continue to the next interval — don't force a placement that
  breaks the "cap tile, straight run" rule below.
- **Eligible trail-wall tile = a WALL tile that is a "cap" tile (its south neighbor is open,
  same definition `isCapTile` already uses) AND whose south neighbor is specifically `TILE.PATH`,
  not `TILE.FLOOR`.** This is the concrete implementation of "only on corridor walls, never inside
  rooms" — reuses the existing FLOOR-vs-PATH distinction the tile map already tracks, no new tile
  type needed. Still require the existing "part of a straight run of 3 cap tiles" check
  (`isCapTile(col-1)` / `isCapTile(col+1)`) so a trail banner never lands on a corner or
  T-junction stub, matching how decorative dressing already behaves.
- **Trail placement overrides decorative dressing**, not the other way around: if a tile that
  would get a trail banner also would have rolled a decorative banner or `columnWall` from the
  existing `wallDressingRoll`, the trail wins — force yellow on that tile and skip the normal roll
  there entirely.
- No directionality/arrow needed on the sprite itself — since the trail traces the one real path
  from spawn to stairs, a player who starts following yellow banners in either direction will
  naturally arrive at the stairs (walking "away from where you've already been" is enough). Keep
  it a breadcrumb, not a compass.

### A3. Open question for user sign-off (Part A)

1. **Confirm Yellow as the reserved trail color** (vs. Green, the only other option without an
   existing meaning collision). Lead recommends Yellow.
2. **Confirm the 4-tile placement interval** feels right, or would a sparser trail (e.g. every 6
   tiles) read as less "spammy" banner coverage in long corridors — lead recommends starting at 4
   tiles since corridors are already fairly plain visually (per the Level Dressing milestone,
   decorative dressing is deliberately sparse too), but this is a quick tuning knob to revisit
   after playtesting.

---

## B. Corridor Connectivity Rework

### B1. Replace insertion-order chaining with nearest-neighbor connectivity

Replace the current `for (i=1; i<rooms.length; i++) connect(rooms[i-1], rooms[i])` chain in
`DungeonGenerator.ts` with a **minimum-spanning-tree-style connection**: treat every room's center
as a graph node, weight every potential edge by straight-line (Euclidean) distance between room
centers, and build a spanning tree that always extends from the nearest not-yet-connected room to
the growing connected set (textbook Prim's, or Kruskal's over sorted edges — either produces the
same "always connect what's actually close" result; implementation choice is the
engineer's call). This directly kills the "two rooms that happened to roll early and late in the
placement loop end up chained across the whole map" bug, since distance — not placement order —
now decides every connection.

### B2. Tree vs. tree-plus-loops

**Recommendation: tree-plus-loops, not a pure tree.** A pure MST gives exactly one route between
any two rooms — combined with the banner trail in Part A (which would then trace the *only* path
in the whole level), the dungeon would read as a single corridor with side-rooms hanging off it in
a strictly linear sequence, which is a worse exploration feel than what exists today, not better.

Concretely: after building the MST, add back a small number of extra "loop" edges —
**roughly 15% of the room count, rounded, minimum 1 extra edge for any floor with 6+ rooms.**
(E.g., a 20-room floor gets ~3 extra loop connections.) Each extra edge should connect two rooms
that are:
- not already directly connected, and
- reasonably close to each other (within roughly 1.5x the distance of that room's nearest MST
  neighbor) — so loop edges stay short "shortcut" connections, not another long zigzag across the
  map.

This keeps the floor mostly tree-shaped (simple, no connectivity bugs) while giving a couple of
real alternate routes and loot-adjacent side-paths per floor, which also means the banner trail in
Part A won't literally be the only way to get anywhere.

### B3. Concrete corridor-length target

**Target: no MST edge should typically exceed roughly 25–30 tiles of straight-line distance
between room centers, with rare exceptions up to ~40 tiles** (e.g., one genuinely isolated room on
a sparse deep floor with no closer neighbor). This target is naturally met by the MST approach
itself (nearest-neighbor connections scale with *local room density*, not map size), so it's best
used as a sanity check after implementation — e.g., log/assert edge lengths during a few test
generations at depth 1 (64×48 map) and depth 10 (140×100 map) and confirm the distribution matches,
rather than a hard constraint the algorithm needs to enforce directly.

### B4. Open question for user sign-off (Part B)

3. **Confirm tree-plus-loops (recommended) vs. a pure tree.** Pure tree is simpler to implement and
   verify, but — combined with the Part A trail — risks making every floor feel like one hallway.
   Lead recommends tree-plus-loops at ~15% extra edges.

### B5. Related, optional follow-on (flagged, not required by this milestone)

The stairs room itself is still picked as `rooms[rooms.length - 1]` — array order, which is just
as spatially meaningless under the new connectivity graph as it was under the old chain. Since
Part A already computes a shortest-path graph walk, it's a small reuse (not a new system) to instead
pick the stairs room as **whichever room is graph-farthest (by path length, not straight-line
distance) from the spawn room**, guaranteeing the trail in Part A is always a meaningful, run-length
traversal of the floor rather than occasionally landing short (if the random "last placed" room
happens to be near spawn). **This wasn't explicitly requested — flagging as a recommended bundled
fix needing a yes/no, not assuming it in the implementation below unless confirmed.**

---

## C. Deep-Floor Enemy Scaling Rebalance

### C1. Why the current linear curve fails (grounded math)

Current formulas (`Encounters.ts`): `healthMult(depth) = 1 + 0.22*(depth-1)`,
`damageMult(depth) = 1 + 0.16*(depth-1)`. At depth 10: **2.98x health, 2.44x damage** vs. depth 1.

Player power at depth 10, by contrast, compounds from multiple *uncapped* sources stacking
multiplicatively, grounded directly in `Player.ts`:
- **Character level is the single biggest driver and it's linear-forever, not depth-gated at
  all**: `baseDamage += 2` and `baseMaxHealth += 8` every level, no cap (`gainXP` in `Player.ts`).
  A rough but reasonable "on-curve" estimate (depth 10 player ≈ character level ~20, vs. depth 1
  player ≈ level ~2) already gives **~5.5x raw damage from leveling alone** (6 base → ~44 at
  level 20 before any other bonus), and **~4.8x max health from leveling alone**.
- On top of that: talent `bonusDamagePercent` (uncapped past rank 4: `+0.03` per rank forever),
  `bonusMaxHealth` (uncapped past rank 4: `+4` per rank forever), crit chance/multiplier, and
  loot — which itself scales by `depthMultiplier = 1 + 0.18*(depth-1)` (**2.62x by depth 10**,
  `Loot.ts`) and can roll a Mythic item with a guaranteed proc on top of best-in-slot affixes.
- Combined, a reasonably-played depth-10 character's real damage-per-hit and effective HP pool
  are plausibly **7–10x** depth-1 levels — not the ~2.4–3x enemies currently scale to. That gap is
  exactly why depth-10 enemies die in one hit: it's not that enemies are weak, it's that the
  enemy curve is linear while the player's is compounding.

### C2. Target feel

**A depth-appropriate enemy should take a same-depth, reasonably-geared/leveled player roughly
2–4 hits to kill with a basic attack, at every depth** — the same rough feel a depth-1 slime has
today against a fresh level-1/2 character (16 HP vs. ~6–8 damage ≈ 2–3 hits) — instead of that
ratio collapsing to 1 hit by depth 10.

### C3. Concrete fix — two levers, both pulled modestly

**Lever 1 (primary): switch enemy scaling from linear to compounding.** Same code shape, new
formula — replace `1 + k*(depth-1)` with `base^(depth-1)`:

```
HEALTH_SCALE_PER_DEPTH base: healthMult(depth) = 1.24 ^ (depth - 1)
DAMAGE_SCALE_PER_DEPTH base: damageMult(depth) = 1.17 ^ (depth - 1)
```

| depth | old healthMult | new healthMult | old damageMult | new damageMult |
|-------|-----------------|-----------------|-----------------|-----------------|
| 2     | 1.22x           | 1.24x           | 1.16x           | 1.17x           |
| 5     | 1.88x           | 2.36x           | 1.64x           | 1.87x           |
| 10    | 2.98x           | **7.04x**       | 2.44x           | **4.10x**       |

This barely changes depth 1–3 (where the game already feels fine) and diverges hard exactly where
the problem is. It's a one-line formula swap in `Encounters.ts`, no restructuring of
`buildSpawnBlueprints` needed.

**Lever 2 (secondary, cleaner than just buffing enemies further): soft-cap the "forever" tail of
post-milestone talent ranks**, since that uncapped-forever tail is explicitly called out as a
design smell and is a real (if secondary) contributor to the compounding problem. Concretely, in
`Player.ts`, cap the *rank count used in the tail calculation* at 10 ranks past the milestone
(i.e., total effective rank for bonus purposes maxes at rank 14), instead of leaving it uncapped:

- `bonusDamagePercent`: tail becomes `Math.min(10, Math.max(0, talentRanks.offense - 4)) * 0.03`
  → caps the endless tail at **+0.30** instead of growing forever.
- `bonusMaxHealth`: tail becomes `Math.min(10, Math.max(0, talentRanks.defense - 4)) * 4` → caps
  at **+40** instead of growing forever.
- `moveSpeedBonus`: tail becomes `Math.min(10, Math.max(0, talentRanks.utility - 4)) * 0.02` →
  caps at **+0.20**.

Points earned past that cap still spend normally (no new sink system needed for this milestone —
they just stop adding more of that specific bonus, same as hitting a soft diminishing-returns
wall). This is a 3-line change, bounds the single most unbounded-feeling system, and meaningfully
narrows (without eliminating) the compounding gap — without touching the core leveling curve.

**Deliberately not touching:** the `+2 damage` / `+8 health` per character level curve itself.
It's the single biggest contributor mathematically, but it's also core to the game's leveling
power-fantasy and changing it is a much bigger, more opinion-laden call than a formula-base swap
or a talent soft-cap — **flagged as an explicit open question below rather than changed here.**

### C4. Open questions for user sign-off (Part C)

4. **Confirm pulling both levers** (compounding enemy curve + talent tail soft-cap), vs. enemy
   curve only. Lead recommends both — the enemy curve alone would need to scale even more
   aggressively to fully compensate for an uncapped talent tail, and tankier-only enemies don't
   fix the "every late-game fight is more of the same" feel the uncapped talents also contribute
   to.
5. **The character level curve (+2 damage / +8 HP per level, uncapped) is NOT touched by this
   plan** — confirm that's correct, or flag if the user wants that curve looked at too (it's the
   single largest compounding source, but reworking it is a bigger, separate decision).

---

## Summary of concrete numbers for the engineer

- Banner colors: Yellow reserved for trail; decorative pool = Red/Blue/Green only (mod 3, not 4).
- Trail interval: every 4 path-tiles; eligible tile = cap tile, south-neighbor is `PATH` (not
  `FLOOR`), part of a straight run of 3 (reuse `isCapTile`); trail overrides decorative dressing on
  conflict.
- Corridor graph: MST over room-center Euclidean distance (Prim's or Kruskal's, engineer's
  choice) + ~15% extra loop edges (min 1 for 6+ rooms), each loop edge ≤ ~1.5x that room's nearest
  MST-neighbor distance. Sanity-check edge lengths stay mostly ≤ 25–30 tiles, rare exceptions to
  ~40.
- Enemy scaling: `healthMult(depth) = 1.24^(depth-1)`, `damageMult(depth) = 1.17^(depth-1)`,
  replacing the current linear formulas in `Encounters.ts`.
- Talent tail soft-cap: cap the post-milestone "rank - 4" term at 10 in `bonusDamagePercent`,
  `bonusMaxHealth`, and `moveSpeedBonus` getters in `Player.ts`.

## All open questions needing explicit user sign-off before implementation

1. Reserved trail color: Yellow (recommended) vs. Green.
2. Trail density: every 4 tiles (recommended) vs. sparser (e.g. 6).
3. Corridor shape: tree-plus-loops at ~15% extra edges (recommended) vs. pure tree.
4. Optional bundled fix: pick stairs room by graph-farthest-from-spawn instead of
   `rooms[rooms.length-1]` — yes/no (not assumed without sign-off).
5. Balance levers: enemy compounding curve + talent tail soft-cap (recommended) vs. enemy curve
   only.
6. Explicit confirmation that the character level curve itself (+2 dmg/+8 HP per level, uncapped)
   is out of scope for this milestone.
