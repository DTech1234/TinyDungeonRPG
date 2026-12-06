# Milestone: A Real Boss Fight

Follows the Wayfinding & Balance milestone (banner trail, MST+loop corridors, compounding enemy
scaling). This is milestone 4 of the "quality over quantity" polish roadmap (`CLAUDE.md`'s "NEXT"
item). **Nothing boss-related exists in the codebase today** — no boss enemy kind, no boss floor
trigger, no telegraphed-attack system, no sealed-arena logic. This is a from-scratch scope. Design
spec only — no TypeScript included. Grounded in `src/entities/Enemy.ts`, `src/entities/Player.ts`,
`src/world/Encounters.ts`, `src/world/DungeonGenerator.ts`, `src/world/TileMap.ts`,
`src/world/Loot.ts`, `src/scenes/GameplayScene.ts`, and `src/assets/sprites_src/dungeontileset2_frames/`.

---

## 0. Grounding: what the engine and art pack actually give us

- **No fixed max depth exists.** The dungeon is endless/deep-as-you-go (`GameplayScene.descend()`
  just instantiates `depth + 1` forever). A one-time "final boss" floor doesn't fit this structure
  — **every Nth floor** is the right shape (see Part 1).
- **Enemy scaling is already exponential and exported as reusable functions**:
  `healthMult(depth) = 1.24^(depth-1)`, `damageMult(depth) = 1.17^(depth-1)` (`Encounters.ts`). The
  boss should ride this exact curve with its own multiplier layered on top — not a third formula.
- **Elite affixes are the closest existing precedent** for "a tougher reskin that does something
  extra": `ELITE_HEALTH_MULT = 2.4`, `ELITE_DAMAGE_MULT = 1.5`, a colored ring + label overlay, a
  forced guaranteed drop on kill (`maybeDropLoot(..., forceDrop = true)`). The boss reuses this
  shape (ring-telegraph rendering, forced drop) rather than inventing new primitives where it can.
- **Art reality check (important, so nobody expects a screen-filling titan):** this pack's biggest
  unused creature sprites are `big_demon_idle/run_anim_f0-f3` and `big_zombie_idle/run_anim_f0-f3`
  (both currently 100% unused — not in `CREDITS.txt`, not in `Sprites.ts`). Visually confirmed via
  direct image read: both are stocky, armored/horned humanoid designs, clearly bigger and
  more "boss-looking" than any of the 8 currently-used enemy sprites, in the same flat top-down
  palette (no clash risk — literally the same source sheet). Neither has a death, attack, or hit
  animation (same known pack-wide gap flagged for every other enemy in `CREDITS.txt`) — idle/run
  only. **Exact pixel dimensions still need `pixel-artist` confirmation** before implementation
  (expected in the same size family as the already-used `ogre`/`knight.png`, which is 32x36 —
  i.e. roughly 2x a normal enemy's footprint, not 4x). Practical implication: the boss will read as
  a clear step up from an Elite, not a canvas-filling raid boss — that's a real art-pack
  constraint, not a scope-cutting choice, and worth setting expectations on now rather than after
  a disappointed playtest.
- **Door art exists and is completely unused**: `doors_frame_left/right/top.png`,
  `doors_leaf_closed.png`, `doors_leaf_open.png` are sitting in `dungeontileset2_frames/` with zero
  references anywhere in `src/`. This is a lucky fit for "the arena seals shut until the boss
  dies" — a real door asset, not a wall-tile hack.
- **Telegraphs don't need new animation.** The existing `abilityRingTimer` pattern in `Player.ts`
  (an expanding/fading stroked circle, rendered in code, no sprite work) is the exact mechanic a
  telegraph needs: draw it, hold it for the wind-up duration, then resolve the hit. The boss can
  reuse this same code-driven-shape technique for all of its telegraphs.

---

## 1. Cadence: which floors get a boss

**Every 5th depth is a boss floor: depths 5, 10, 15, 20, ...forever**, matching the endless
structure. Concretely in `GameplayScene`'s constructor: `const isBossFloor = depth % 5 === 0;`

On a boss floor:
- Skip the normal `buildSpawnBlueprints`/`SpawnPoint` loop entirely for that floor — the boss is
  the floor's only real fight. (Still generate the dungeon normally otherwise — rooms, corridors,
  chests, traps outside the arena room all stay, so the floor doesn't feel emptied-out before the
  arena.)
- The stairs are placed inside (or immediately past) the arena room, not the usual
  graph-farthest-room pick — reaching the stairs *is* beating the boss.
- The banner trail (wayfinding milestone) still leads there — it already computes a BFS path to
  wherever the stairs are, no change needed.

This is a genuine creative-fork decision (cadence could be looser or tighter) — **flagged as
Option set 1 below for user sign-off.**

---

## 2. The boss: identity, stats, and the depth curve

### 2.1 Visual identity — needs user sign-off (Option set 2 below)

Two candidates, both already-licensed, unused, and visually confirmed in-pack:

- **Big Demon** — reddish, horned, clearly infernal. Thematically pairs with the existing `imp`
  (`demon.png`) as "this is what imps answer to."
- **Big Zombie** — green, hunched, armored brute. Thematically pairs with `ghost`
  (`necromancer`/`ghost.png`) as "the necromancer's masterwork."

Recommendation: **Big Demon**, since the game already has more infernal enemies in rotation
(`demon`/imp, plus `knight`/ogre reads demonic-adjacent) than undead (only `ghost`/necromancer),
so it slots into an existing visual family rather than starting a new one. Either is equally
feasible — this is purely a vibe call for the user.

### 2.2 New EnemyKind and stat shape

Add one new `EnemyKind` value (`'boss_demon'` or `'boss_zombie'` depending on 2.1's answer). It
does **not** go through `KIND_BASES`/`buildSpawnBlueprints` (those are for the random rotation) —
it's a single hand-placed spawn per boss floor, constructed directly by `GameplayScene` with its
own base stats, scaled through the *same* `healthMult`/`damageMult` functions already exported
from `Encounters.ts`:

```
BOSS_BASE_HEALTH = 220
BOSS_BASE_XP = 140
bossHealth(depth)  = round(BOSS_BASE_HEALTH * healthMult(depth))
bossAttackDamage(depth, baseDamage) = round(baseDamage * damageMult(depth))
bossXP(depth) = round(BOSS_BASE_XP * (1 + (depth - 1) * 0.3))   // reuses Encounters.ts's XP_SCALE_PER_DEPTH shape
```

Resulting numbers at the first four boss floors:

| depth | healthMult | damageMult | boss HP | XP reward |
|-------|-----------|------------|---------|-----------|
| 5     | 2.36x     | 1.87x      | **520** | **308**   |
| 10    | 7.04x     | 4.10x      | **1549**| **714**   |
| 15    | 20.99x    | 8.98x      | **4618**| **1120**  |
| 20    | 62.6x     | 19.7x      | **13775**| **1526** |

Sanity check against player power at those depths (using the wayfinding milestone's own rough
estimate of "depth N → character level ≈ 2N"): a depth-5 player (~level 10, paladin baseDamage
≈ 6 + 2×9 = 24, before weapon/affix/crit bonuses, typically 35-55 effective) kills a 520 HP boss in
roughly 12-18 hits across the full fight — a real multi-attack encounter, not a one-shot and not a
slog. The curve re-derives correctly at each later boss floor because it's riding the same
exponential base the rest of the game already balances around.

### 2.3 Render scale

Boss sprites render at `SPRITE_SCALE (2.6) × 1.6` — same technique as `Enemy`'s existing
`eliteScale` (currently 1.2 for Elites), just a bigger multiplier reflecting that this is a unique,
one-per-floor fight. No new animation state machine needed: idle/run frames play exactly like
every other `Enemy` (via `ENEMY_ANIM`), and the existing hit-flash/death-desaturate-sink-fade
render path in `Enemy.render()` already works for any kind with no boss-specific change.

---

## 3. Attack kit and phases

Two phases, gated by an HP threshold — no separate "boss controller" class needed beyond a few new
fields on `Enemy` (a `phase` counter, a `nextAttack` timer, an `attackState` enum) and a
boss-specific branch in `Enemy.update()` that replaces the plain melee-only AI when `kind` is a
boss kind.

**Phase 1 (100% → 50% HP):** alternates two attacks, ~3-5s apart.

- **Ground Slam** (melee-range AoE, radius 2.0 tiles centered on the boss):
  - Telegraph: a red-tinted expanding ring (reuse the `abilityRingTimer` draw technique from
    `Player.ts`) grows to the full radius over **1.1s**, then the hit resolves instantly.
  - Base damage: 14 (→ `bossAttackDamage`: ~26 at depth 5, ~57 at depth 10).
  - Cooldown: 3.5s after resolving.
- **Charge** (a straight-line dash toward the player's position *at the moment the telegraph
  starts*, 1 tile wide, 6 tiles long):
  - Telegraph: a thin highlighted lane flashes along the charge path for **0.6s** before the boss
    actually moves (reuse `Player.performDash`'s step-by-step wall-respecting movement logic for
    the boss's own travel, so it can't clip through walls).
  - Base damage: 10 to anything standing in the final path when the boss arrives.
  - Cooldown: 5s after resolving.

**Phase transition (crossing 50% HP, once):** a 0.5s stagger/no-attack window, a camera shake
(reuse `Camera.shake`, same call the player's crit-hit juice already uses) and a particle burst
(reuse `ParticleSystem.burst`, same pattern as the existing level-up burst) at the boss's position
— a free, already-available "that mattered" moment with zero new rendering code.

**Phase 2 (≤50% HP):** keeps both Phase 1 attacks, **adds**:

- **Volley** (ranged, 3 projectiles in a narrow spread toward the player):
  - Telegraph: boss flashes white (reuse `Enemy`'s existing hit-flash composite technique, just
    triggered by the boss itself rather than incoming damage) for **0.8s**, then fires.
  - Each projectile: reuse the existing `Projectile` class exactly as the Archer/Mage player
    abilities already do — base damage 8 each (→ ~15 at depth 5, ~33 at depth 10 per projectile).
  - Cooldown: 4s after resolving.

Phase 2 also gets: attack cooldowns ×0.8 (fights faster), move speed ×1.15. No third phase — two
phases keeps the fight's AI surface small and matches "at least 2 phases" from the brief without
over-scoping a first boss attempt.

All three attacks are evadable by a player who reads the telegraph and moves — none of them is an
instant, unavoidable hit, matching the brief's explicit requirement.

---

## 4. The arena

- **Room shape: forced `irregular` ("great hall")** — on a boss floor, skip the normal
  depth-scaled `rollArchetype` roll for one designated room and force `shape: 'irregular'` at
  (or near) its maximum roll (`COMPLEX_MIN..IRREGULAR_MAX_W/H`, i.e. up to 16×12), giving the boss
  real room to use Charge's 6-tile lane without immediately hitting a wall.
- **No random spawns inside it.** Since boss floors already skip the normal spawn-point loop
  entirely (Part 1), this is automatic — no extra exclusion logic needed.
- **Hazard reuse: columns only, not floor-spikes.** A couple of column pairs (already a supported,
  depth-gated placement in `DungeonGenerator.ts`) give the player cover from Volley in Phase 2 and
  a Charge lane to juke around — reuses existing collision-for-free tile logic, no new code. Floor-
  spikes are deliberately **not** added to the arena: stacking a second, differently-timed hazard
  (spike cycle) on top of three new boss telegraphs in the player's first boss fight risks visual
  noise competing with the one new system this milestone is actually testing. (Revisit for a later
  "boss variants" pass if the first fight feels too static.)
- **Fountain: allowed, not forced.** The existing 65%-chance fountain roll for `irregular` rooms
  can fire here same as any other great hall — a free "top off before you commit" signal that
  needs no boss-specific code. Not guaranteed, so it doesn't trivialize the fight every time.
- **Sealed door, the mechanical centerpiece of "this is a real arena":** once the player crosses
  into the arena room (simple proximity/room-bounds check, evaluated once per frame like the
  existing `stairs.isPlayerOnIt` check), the corridor tile(s) connecting it to the rest of the
  floor render as `doors_leaf_closed.png` (reusing `doors_frame_left/right/top.png` for the
  surrounding frame) instead of normal floor/wall, and become **non-walkable** until the boss dies
  — same "treat this tile as solid" trick `TILE.COLUMN`/`TILE.CRATE` already use, just conditional
  on boss-alive state instead of being a fixed tile type. On boss death: swap to
  `doors_leaf_open.png`, make the tile walkable again, done — no lock-picking or secondary
  objective, just a clean "you're committed" beat.

---

## 5. Reward

- **Guaranteed drop, rarity floor raised above even an Elite's forced drop.** Reuse
  `maybeDropLoot`'s existing `forceDrop = true` path (skips the "nothing"/potion branches,
  guarantees a weapon-or-armor roll) — but additionally clamp `rollRarity`'s result up to at least
  `'legendary'` for a boss kill specifically (a boss drop should never be allowed to roll common/
  magic/rare — that would feel like a joke after a multi-phase fight). Mythic stays possible on top
  of that floor, using the exact same depth-gated `mythicChance` from `Loot.ts` (so pre-depth-6
  boss floors still can't drop Mythic — consistent with the existing Mythic gate, not a special
  exception).
- **XP:** the `bossXP(depth)` value from section 2.2 (308 at depth 5 up to 1526 at depth 20) — for
  comparison, that's roughly the XP of 15-20 normal kills on the same floor in one lump, a real
  "that was worth doing" payout without needing a second reward currency.
- **No second chest/double-drop** — one guaranteed legendary-plus item plus the XP chunk is enough
  distinction from a normal floor without piling on every reward lever at once; can revisit later
  if boss floors feel under-rewarded in practice.

---

## 6. New code surfaces (for engine-programmer, not written here)

- `EnemyKind` gains one boss value; `NATIVE_SIZE` gets its entry once `pixel-artist` confirms
  pixel dimensions.
- `Enemy` gains boss-only fields (`phase`, attack timers/state) and a boss-branch in `update()` —
  a separate code path from the existing plain melee-chase AI, not a bolt-on to it.
- `Sprites.ts` needs the two new frame sequences (`big_demon`/`big_zombie` idle+run, whichever is
  picked) wired the same way `ENEMY_ANIM` already wires the other 8 kinds, plus the door frames
  (`doors_frame_left/right/top`, `doors_leaf_closed/open`) as flat `PropTiles`-style single-tile
  sprites (confirmed 16x16-family by filename convention, not yet dimension-verified).
  `pixel-artist` should do the same visual-QC pass (zoomed contact sheet, dimension check) as every
  prior milestone before engine-programmer wires anything in, and update `CREDITS.txt`.
- `GameplayScene` gains the `depth % 5 === 0` boss-floor branch: skip normal spawn points, place
  the boss, force the arena room's shape/position, manage sealed-door state, route the guaranteed
  drop + XP on boss death.
- `DungeonGenerator.generateDungeon` needs a way to force one room's shape/size on a boss floor
  (a small new parameter, not a rewrite) and to report which room it is, so `GameplayScene` can
  find its connecting corridor tile(s) for the door-seal logic.
- A telegraph-ring render helper reusable across all 3 attacks (generalizing `Player`'s
  `abilityRingTimer` draw code into something both `Player` and `Enemy` can call) — small
  refactor, not new functionality.

---

## Options needing explicit user sign-off before implementation

**Option set 1 — Boss floor cadence:**
- **A. Every 5th floor (5, 10, 15, 20...) — recommended.** Frequent enough that most players reach
  one within their first real session; keeps the "endless dungeon" structure intact.
- **B. Every 10th floor.** A rarer, bigger event — fits a "boss floors are special" feel better,
  but given current depth pacing (floors get busier/bigger every depth already), most players
  might not reach a second boss floor in one sitting for a while.
- **C. First boss fixed at depth 5, then scaling gaps (every +7 after that)** — a compromise if the
  user wants the first one to arrive quickly but later ones to feel rarer/more earned. More
  bookkeeping for little clear benefit — not recommended unless the user specifically wants that
  pacing curve.

**Option set 2 — Boss visual identity:**
- **A. Big Demon (reddish, horned, infernal) — recommended**, pairs with the existing `imp`
  family, no new visual theme introduced.
- **B. Big Zombie (green, armored brute)**, pairs with the existing `ghost`/necromancer family,
  introduces undead as its own small theme.
- **C. Alternate every other boss floor between the two** (depth 5 = Demon, depth 10 = Zombie,
  depth 15 = Demon, ...) — more variety for returning players, no extra art cost since both
  sprites are already free/unused, but doubles the stat-table/AI-tuning surface for this first
  pass. Recommend saving this for a later "boss variety" milestone once one boss kind is proven
  fun, rather than shipping two at once.

Both option sets are small, cheap-to-change knobs (a modulus constant and a sprite-key choice) —
flagging them for a quick user decision before `engine-programmer` starts, not because either is
technically risky.
