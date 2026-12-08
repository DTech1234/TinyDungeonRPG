# Milestone: Ability Ranks That Feel Different + Skill Talents

Playtest feedback: "4 abilities, 3 levels each, I don't feel any difference from level 1 to 3. Each ability should connect to the talent tree."

> **Update 2026-12-08 (user decision):** the per-ability nodes are now called **perks** and cost **ability points**, not talent points. Talent points go only to the general Talents tree and keep coming every level. Ability points stop at 23 total (Q rank 1 is free), so a Paladin is fully maxed at level 24. Where this spec says skill nodes cost talent points, that is superseded.

Goal: every rank changes what the ability DOES (behavior + visuals), the ability screen shows exactly what the next rank buys, and talent points can be spent on per-ability modifier nodes.

Status: DRAFT. Items marked **[USER SIGN-OFF]** need the user's choice before code is written.

---

## 0. What exists today (so nothing here assumes missing infrastructure)

- `src/entities/Classes.ts`: 12 abilities in 5 shapes (`dash`, `guard`, `nova`, `projectile`, `speedToggle`), numbers = `base + (rank-1)*perRank`. One flat `cooldown` per ability.
- `Player.performAbility` (`Player.ts` ~755): one executor per shape. Paladin identity VFX via `AbilityDef.vfx` (`charge`, `shieldWall`, `cleave`, `consecration`) -> `chargeVfx`, `startSpin`, `cleaveHitVfx`, `consecrationVfx`, shield dome (`drawShieldDome`, `DOME_RADIUS`).
- `VfxSystem` hooks available: `slash`, `impact`, `ghost`, `speedStreaks`, `dust`, `shieldBash`, `glyph`, `pillar`, `motes`, `tint`, `healGlow`, `floatText`, `shake`, `later`, `requestHitStop`.
- Two separate currencies already: `abilityPoints` (spent in `AbilityScene` on ranks, 1 per level-up) and `talentPoints` (spent in `TalentScene` on Offense/Defense/Utility, 1 per level-up, 4 milestone nodes + infinite "Mastery" tail).
- Enemies have NO status effects (no stun/slow/DoT/pull). Only knockback. This is the main new infrastructure.
- Enemy projectiles exist (boss volley). Player aim: `player.aimPoint` (mouse) exists.

## 1. New shared infrastructure (build once, used by all 12 abilities)

### 1a. Enemy statuses (add to `Enemy`)
| Status | Effect | Notes |
|---|---|---|
| `stun(t)` | skips move + attack for t seconds, tinted pale yellow, small "stars" or `!` floatText-free: just a rotating 3-dot orbit drawn over head | Elite: duration x0.5. Boss: duration x0.25 |
| `slow(mult, t)` | speed x mult (e.g. 0.6) for t | Boss: slow strength halved (0.6 -> 0.8). Does not stack; strongest wins, refresh timer |
| `dot(dps, t)` | damage over time, ticks 0.5s, shows small orange/red floatText | Stacks by refreshing (max 1 per source id: `burn`, `bleed`) |
| `vulnerable(pct, t)` | takes +pct damage | Archer R only. Boss: pct x0.5 |
| `pull(toCol,toRow,dist)` | instant displacement toward point, stopping at walls (use `map.isWalkable`) | Boss: immune. Elite: 50% distance |

Render: stun = yellow orbit dots; slow = blue tint; burn = orange flicker tint; bleed = red drip tint. Reuse existing tint code in Enemy render; no new art.

### 1b. Ground zones (new small list owned by GameplayScene or Player, updated each frame)
`GroundZone { col, row, radius, life, tickEvery, damageMult, healPctMaxHp, slowMult, kind: 'hallowed'|'trail'|'fire'|'caltrops', color }`.
Each tick: damages/slows enemies inside, heals player if inside. Rendered as a pulsing filled circle (ctx.arc, `globalAlpha` 0.15-0.3, additive-ish `lighter`) plus a few rising `motes`. Used by Consecration, Charge R3, Meteor, Roll.

### 1c. Rank data table instead of base+perRank
Replace `base/perRank` fields with an explicit per-rank table so designers set exact numbers and perks:
```
AbilityDef.ranks: [RankDef, RankDef, RankDef]   // index = rank-1
RankDef { cooldown: number; stats: Record<string, number>; perks: string[] /* player-facing lines for THIS rank */ }
```
`stats` keys per shape are listed in section 3. `performAbility` reads `def.ranks[rank-1]`; keep the 5 shape executors, add the perk behaviors as flags inside them (`if (stats.stunTime) ...`). Cooldown now comes from the rank (`def.ranks[rank-1].cooldown`), replacing `def.cooldown` in `Player.update` line ~525.

### 1d. Ability screen shows current vs next (see section 5).

---

## 2. Design rule for ranks

- Rank 1 = the plain, reliable version (roughly today's power, a few small buffs).
- Rank 2 = adds ONE new mechanic you can see (stun, pull, burning ground, reflect).
- Rank 3 = bigger version of rank 2 AND a second mechanic or a showpiece effect, with clearly bigger VFX.
- Numeric gaps are 30-60% per rank (not +10-15%) so the damage floatTexts visibly jump.
- Cooldowns come down slightly at rank 3 where the ability is a spam tool.

All "damage %" below are multipliers on `rollDamage()` (weapon damage incl. crit), like `dmgMult` today.

---

## 3. Rank tables

Conventions: tiles for distance/radius; seconds for time. Perk lines in quotes are the exact text for the ability screen.

### 3.1 PALADIN (phase 1 - bespoke VFX, ship first)

#### Q - Charge (shape `dash`, vfx `charge`)
| | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|
| cooldown | 3.0 | 2.8 | 2.5 |
| distance | 5 | 6.5 | 8 |
| invuln | 0.3 | 0.4 | 0.5 |
| path damage (enemies in 1-tile lane) | 60% | 100% | 150% |
| arrival stun | - | 1.0s, radius 1.5 | 1.5s, radius 2.0 |
| Holy Trail (zone `trail`) | - | - | 3s, 40% slow, you move +20% on it |
| Perk lines | "Damages enemies you pass through" | "+ Stuns enemies on arrival" | "+ Leaves a holy trail that slows enemies" |

VFX scaling: ghosts 5 / 7 / 9; ghost colour pale gold -> bright gold -> white-gold; `shieldBash` on arrival scaled x1 / x1.3 / x1.6 and shake 3 / 4 / 6; R2+ adds an expanding ring at arrival (radius = stun radius, `glyph`-style, 0.3s); R3 adds the trail zone strip (stretched capsule of light along the path, fades 3s).

#### W - Shield Wall (shape `guard`, vfx `shieldWall`)
| | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|
| cooldown | 9 | 9 | 8 |
| duration | 1.5 | 2.2 | 3.0 |
| damage reduction | 50% | 60% | 70% |
| reflect (holy damage back to melee attacker, % of its damage) | - | 40% | 80% |
| end-of-wall effect | - | Shockwave: knockback radius 2, no damage | Shield Burst: radius 2.5, damage = 120% + 50% of all damage the wall absorbed |
| Perk lines | (none) | "+ Reflects 40% of melee damage" "+ Knocks enemies back when it ends" | "+ Reflects 80%" "+ Bursts for stored damage when it ends" |

VFX scaling: dome radius x1.0 / x1.1 / x1.25; dome tint blue -> blue-gold -> white-gold; rune ring rotating along dome base from R2; a reflect hit spawns a gold `impact` on the attacker; R3 shows a small "stored damage" number under the player that counts up and a bright bursting ring on expiry (reuse `glyph` + `shake(5)`).
Note: the ability previously had 7s cd with 1.2s uptime. New uptime is ~17% / 24% / 37%, intentionally.

#### E - Cleave (shape `nova`, vfx `cleave`)
| | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|
| cooldown | 3.5 | 3.5 | 3.2 |
| radius | 1.7 | 2.1 | 2.5 |
| damage | 100% | 150% | 2 sweeps x 110% |
| pull (instant, before first hit) | - | enemies within 2.8 are pulled to ~1.2 tiles | within 3.5 |
| bleed (`dot`) | - | - | 3s, 20% of hit damage per second (after last sweep) |
| Perk lines | (none) | "+ Pulls enemies in" | "+ Second sweep" "+ Causes bleeding" |

VFX scaling: `slash` radius = radius*TILE_SIZE (already parameterised), thickness 40 / 48 / 56; R2 draws 6-8 inward-streaking lines (dust-style) toward the player during the pull; R3 second sweep fires via `vfx.later(SPIN_TIME*0.9)` in the OPPOSITE direction (extra `startSpin`), tint on slash shifts silver -> silver-red; bleed uses red drip tint on enemies.
Pull happens in `nova` branch before the damage loop, only when `stats.pullRange > 0`.

#### R - Consecration (shape `nova`, vfx `consecration`)
| | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|
| cooldown | 14 | 14 | 12 |
| radius | 2.3 | 2.6 | 3.0 |
| initial damage | 160% | 220% | 300% |
| instant heal (% max HP) | 15% | 20% | 25% |
| Hallowed Ground (zone `hallowed`) | - | 4s; tick 0.5s for 35% dmg; heals you 1.5% max HP per tick while inside | 7s; 50% dmg per tick; heals 2%/tick; enemies inside slowed 30% |
| Perk lines | (none) | "+ Leaves burning holy ground (4s)" | "+ Ground lasts 7s, slows enemies, heals more" |

VFX scaling: `glyph` radius = radius; `pillar` height/width x1 / x1.2 / x1.5; `motes` count x1 / 1.5 / 2.5; screen `tint` peak 0.16 / 0.2 / 0.28; shake 6 / 7 / 9. The zone itself is a pulsing gold disc with rising motes; rank 3 adds a second inner rotating rune ring.

Paladin total power note: R3 Consecration (300%) + ground can exceed ~600% over 7s. That is intended for a 12-14s cooldown ultimate; if depth 10+ feels trivialised, lower tick to 40% first.

### 3.2 MAGE (phase 2)

| Ability | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|
| Q Fireball (cd 1.6) | 130%, single target | 180%; explodes on hit: radius 1.2, 60% splash; burn 3s @ 20%/s. "+ Explodes on impact, sets enemies ablaze" | 240%; explosion radius 1.8, 80% splash; burn 4s @ 30%/s; leaves 2s `fire` zone. "+ Bigger blast, leaves flames" |
| W Arcane Guard (cd 9/9/8) | 1.5s, 50% | 2.2s, 60%; attackers slowed 50% for 2s (Frost Ward). "+ Slows enemies that hit you" | 3.0s, 70%; Static Pulse: every 0.75s zaps nearest enemy within 4 for 80%. "+ Zaps nearby enemies" |
| E Blink (cd 2.5/2.5/2.2) | 4 tiles, invuln 0.3 | 5.5 tiles, invuln 0.4; arcane blast at origin: 100%, radius 1.8. "+ Blast where you vanished" | 7 tiles, invuln 0.5; blasts at origin AND arrival 150%, radius 2.2, origin stuns 0.75s; 2 charges (second blink within 3s skips cooldown). "+ Two charges" |
| R Meteor (cd 16/16/14) | 200%, radius 2.5 around you (today) | 280%, radius 3.0, targeted at cursor with 0.7s telegraph ring; burn zone 4s @ 40% per 0.5s tick. "+ Aim it; leaves burning ground" | 380%, radius 3.5, 0.7s telegraph; stun 1.5s; burn zone 6s @ 50%. "+ Stuns, burning ground lasts longer" |

Mage VFX needs (no bespoke VFX today): fire projectile scale 1.0/1.3/1.7 and colour orange -> yellow -> white-hot core; explosion = reuse `impact` + expanding ring; meteor = telegraph ring (`glyph`) then a falling streak sprite-less (diagonal gradient line drop 0.25s) + `shake`. Add `vfx` ids `fireball`, `meteor` as needed; otherwise generic `abilityRingTimer` is fine for phase 2 launch.

### 3.3 ARCHER (phase 2)

| Ability | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|
| Q Power Shot (cd 1.1) | 100%, no pierce | 140%, pierce 1, small knockback. "+ Pierces one enemy" | 3-arrow fan (centre 170%, sides 70% at +-12 deg), pierce 1. "+ Fires a spread of 3 arrows" |
| W Fleet Stride (toggle; lockout stays 1s) | +20% move | +30% move, +15% attack speed. "+ Faster attacks" | +40% move, +25% attack speed, 15% chance to dodge a hit (afterimage). "+ Chance to dodge" |
| E Roll (cd 2/2/1.8) | 3 tiles, invuln 0.3 | 4 tiles, invuln 0.4; drops caltrops zone (3s, radius 1.5, 40% slow). "+ Drops caltrops" | 5 tiles, invuln 0.5; caltrops 4s, radius 2 plus your next shot within 2s is a guaranteed crit. "+ Next shot crits" |
| R Piercing Shot (cd 12/12/10) | 200%, pierce 3, range 9 | 280%, pierce 6, range 11; marks hit enemies `vulnerable` +20% for 4s. "+ Marks enemies: take 20% more damage" | 380%, unlimited pierce, range 13, wider beam; `vulnerable` +30% for 5s. "+ Pierces everything" |

Archer VFX needs: arrow trail length/width scale with rank; R3 beam is a thick glowing line with a brief afterimage along its path; caltrops = small grey-spike dots in a circle (draw with `fillRect`); dodge = existing `ghost` afterimage. `projectile` stats gain `count`, `spreadDeg`, `knockback`.

---

## 4. Connecting abilities to the talent tree [USER SIGN-OFF]

Current tree: 3 generic columns (Offense / Defense / Utility), each 4 milestone nodes + an infinite "Mastery" tail, all spent with `talentPoints`. Abilities are spent with a separate `abilityPoints`. They do not interact at all.

### Option A - One small talent branch per ability ("skill branches") [RECOMMENDED]
Add a second tab "Skills" to `TalentScene` showing 4 columns (Q/W/E/R), each with 3 nodes: two plain modifiers and one keystone (choose 1 of 2). Nodes cost 1 `talentPoint` and require the ability's rank to be >= the node's tier (node 1 needs rank 1, node 2 needs rank 2, keystone needs rank 3). The generic Offense/Defense/Utility tree stays unchanged on the first tab.
- Pros: abilities and the tree are genuinely linked (ability ranks gate talent nodes; talent points create real tradeoffs vs. generic nodes); ability-specific build identity ("my Cleave is a bleed build"); uses existing currency, no third point type; low UI cost (re-use the column drawing in `TalentScene`).
- Cons: 12 new nodes per class to write (data-driven, so mostly text); talent points now feel scarcer (this is a feature, but watch for complaints).

### Option B - Add ability nodes into the existing 3 branches
E.g. Offense node 3 gives "Cleave +20%". Spreads ability talents across Offense/Defense/Utility.
- Pros: tiny UI change, no new tab.
- Cons: weak connection (nodes are just buried in generic columns); only 12 slots; every class needs different node sets in the same columns; forces ability-specific nodes to be bolted onto ranks 1-4 which changes today's generic tree. Does not feel like "each ability connected".

### Option C - "Rune" choices at ranks 2 and 3 (choose 1 of 2 modifiers when you rank up)
Spending an ability point at rank 2 or 3 opens a pick of two variants (Diablo-rune style). No talent points involved.
- Pros: strongest build identity per rank; zero new currency.
- Cons: does NOT connect to the talent tree (user asked for that); doubles the content (each rank needs 2 designs and 2 VFX variants, 24 variants for the Paladin alone); cannot show a single "next rank" preview; higher risk of wrong choice with no respec.

### Recommendation: Option A
Reasoning: it answers both pieces of feedback at once without a third currency. Ranks give the guaranteed, visible behaviours (section 3); talent nodes are the optional flavour that builds on them. Option C's per-rank forks would cost far more VFX/content for the same effect.

### Option A specification

State on `Player`:
```
skillNodes: Record<AbilitySlot, { n1: boolean; n2: boolean; key: null | 'a' | 'b' }>
```
Rules:
- Cost 1 `talentPoint` per node (`spendSkillNode(slot, nodeId)`).
- n1 requires ability rank >= 1, n2 requires rank >= 2 and n1, key requires rank 3 and n2.
- Keystone can be swapped between a and b for free at any time (avoids regret; no respec economy exists yet). n1/n2 are permanent.
- Nodes apply as modifiers on top of rank stats inside `performAbility` / zone/status code via `this.hasNode(slot, 'n1')`.
- UI: second tab in `TalentScene` (switch with Tab key or click on tab header). A node shows name, one-line effect, lock reason ("Needs Cleave rank 2"). Keystone shows two side-by-side boxes. Locked ability columns show greyed. The AbilityScene card also shows a hint line "Skill talents: 1/3" and the talent tab uses the same ability icons (`skillIcon`).
- Generic tab and tail are unchanged; talent points are shared between both tabs.

#### Paladin skill nodes (full spec)

| Ability | Node 1 (rank>=1) | Node 2 (rank>=2) | Keystone A (rank 3) | Keystone B (rank 3) |
|---|---|---|---|---|
| Q Charge | **Swift Charge**: cooldown -0.5s, +1 tile distance | **Crashing Wave**: arrival stun radius +50%, and arrival deals 100% damage | **Trailblazer**: trail lasts 6s and gives you +40% move speed on it | **Relentless**: killing an enemy with Charge path damage resets its cooldown |
| W Shield Wall | **Bulwark**: +0.5s duration | **Spiked Aegis**: reflected hits also knock the attacker back 1 tile | **Aegis Burst**: burst radius +1 and stuns 1s | **Second Wind**: each blocked hit heals 2% max HP (cap 20% per cast) |
| E Cleave | **Honed Edge**: +20% damage | **Hooked Blade**: pull range +1 and pulled enemies slowed 40% for 2s | **Executioner**: +100% damage to enemies under 30% HP; each kill refunds 0.5s cooldown | **Bloodletter**: every sweep applies bleed; bleed damage heals you for 25% |
| R Consecration | **Radiance**: +20% radius | **Sanctified Soil**: ground lasts +3s; you gain +25% attack speed while standing in it | **Wrath of Heaven**: when the ground fades it detonates for 150% damage | **Beacon**: ground heals you double and cooldown -4s |

(Per-node numbers above are final values to code; node 1/2 effects stack additively with rank stats.)

#### Mage skill nodes (phase 2)
- Fireball: n1 +20% explosion radius; n2 burn lasts +2s; key A "Inferno" burning enemies that die explode for 60% splash; key B "Twin Bolt" fires 2 fireballs (each 70%).
- Arcane Guard: n1 +0.5s; n2 Static Pulse zaps +1 target; key A "Mirror" reflects enemy projectiles; key B "Recharge" ending the guard reduces Blink cooldown by 1.5s.
- Blink: n1 -0.5s cooldown; n2 blast +30% damage; key A "Phase Step" +1 charge (3 total); key B "Shatter" origin stun +1s.
- Meteor: n1 telegraph 0.7 -> 0.4s; n2 burn zone +3s; key A "Cataclysm" +1 smaller meteor beside it (60%); key B "Cometfall" cooldown -5s.

#### Archer skill nodes (phase 2)
- Power Shot: n1 +20% damage; n2 pierce +1; key A "Ricochet" arrows bounce once to nearest enemy (60%); key B "Marksman" +25% crit chance on this shot.
- Fleet Stride: n1 +10% move; n2 +10% attack speed; key A "Wind Dancer" dodge chance 25%; key B "Sprint" first hit after toggling on deals +100% damage.
- Roll: n1 -0.4s cooldown; n2 caltrops +1s and +25% radius; key A "Smoke Bomb" enemies in caltrops lose target (stunned 1s); key B "Acrobat" roll twice before cooldown starts.
- Piercing Shot: n1 +15% damage; n2 `vulnerable` +10% (additive); key A "Execution Line" +50% damage vs enemies below 50% HP; key B "Quick Draw" cooldown -3s.

---

## 5. Ability screen changes (`AbilityScene`)

- Panel taller: 420 -> ~520 height; cards 280 -> ~380 high (clamp to window like today).
- Each card shows, under the name: a stat table of the **current rank** with the **next rank** in green, e.g.
  ```
  Damage        100% -> 150%
  Radius        1.7 -> 2.1
  Cooldown      3.5s -> 3.5s
  + Pulls enemies in            (green, only shown for next rank, from RankDef.perks)
  ```
  Rank 3 (max) shows only the current column and "MAX". Locked (rank 0) shows rank 1 numbers as the "next".
- Perk lines already gained are shown in white with a check; next-rank perks green with "+".
- Card footer: skill talent counter "Skill talents: n/3 (T)".
- Stat rows are generated from `RankDef.stats` through a small formatter (percent keys, tile keys, seconds keys), so the engine-programmer does not hand-write 12 layouts. Hide rows whose value is 0/absent at both ranks.
- Preview on click (not just after spending): hover a card shows "next rank" comparison even without points.

---

## 6. Balance notes

- Net power rise is intended: rank 1 ~ today, rank 3 ~ 1.6-2x today's rank 3 on damage abilities. Enemy HP/damage compound per depth already, so keep generic stat talents untouched; if floor 8-10 trivialises, trim R3 numbers by 10% first (not cooldowns).
- Stun/pull/slow strengths have boss/elite scaling (see 1a) so bosses cannot be stun-locked.
- Total points: abilities cost 11 `abilityPoints` for all ranks (Q starts at 1). Skill nodes: 12 nodes per class (9 always-taken + 4 keystone slots = 12 points to fill all 3 per ability) vs generic tree; this makes talent points a real choice. If the user finds it too tight, give +1 talent point every 5 levels.
- All new timing values (stun 1-1.5s, zone ticks 0.5s) fit the 0.05s clamped dt and are not frame-rate dependent.

## 7. Implementation phases

Phase 1 (this milestone): 1a statuses, 1b zones, 1c rank table + `performAbility` rework, section 5 UI, Paladin rank content (3.1), Option A tab + Paladin nodes. VFX scaling for the four Paladin VFX ids.
Phase 2: Mage + Archer rank content (3.2/3.3) and their nodes, with generic scaled VFX (ring/line/projectile scale/colour) rather than bespoke sets. Mage/Archer ability VFX bespoke pass stays on the existing "to do" list.

Rough size: Phase 1 ~ medium-large (statuses + zones + data refactor + 2 UI screens). Phase 2 ~ medium (data + projectile fan/pierce additions + caltrops/fire zones).

## 8. Player-noticeable checklist (playtest)

- Rank up Charge 1 -> 2: do enemies at the landing spot stop and show the stun orbit? Does the arrival ring appear? Rank 3: is there a lit trail that slows enemies?
- Shield Wall rank 2: do attackers take gold hit-sparks when they hit you? Rank 3: does a visible stored-damage number appear and a bright burst when it ends?
- Cleave rank 2: do enemies visibly slide in before the spin hits? Rank 3: does a second reverse spin follow, and do hit enemies drip red?
- Consecration rank 2/3: does a glowing ground disc remain, ticking damage and healing you? Is rank 3 visibly bigger, longer, and slows enemies?
- Floating damage numbers noticeably higher with each rank (spot check: Cleave R1 vs R3 hits).
- Open the ability screen: can you read "Damage 100% -> 150%" and "+ Pulls enemies in" for every card without opening anything else?
- Open Talents -> Skills tab: do nodes lock/unlock with ability rank; does the keystone swap work and change the behavior immediately?
- Bosses: Charge stun and Cleave pull should not freeze/drag them (reduced/immune).
- Performance: with 3 zones and 15 enemies on screen, frame time stays at 60 FPS.

## 9. Open questions for the user [USER SIGN-OFF]

1. Talent connection: Option A (recommended), B, or C (section 4)?
2. Keystone swap: free at any time (recommended) or permanent choice?
3. Rank 1 of Shield Wall/Cleave currently slightly different from rank 1 here (Cleave 85% -> 100%, Shield Wall cd 7 -> 9 with 1.5s). Fine to retune?
4. Phase 2 (Mage/Archer) right after, or ship Paladin and playtest first? (Recommend playtest Paladin first.)
5. Should boss/elite get reduced CC (recommended) or full immunity to stun/pull?
