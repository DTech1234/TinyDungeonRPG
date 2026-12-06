# Milestone: Crafting That Never Dead-Ends

Design spec only, no TypeScript. Grounded in `src/world/Loot.ts`, `src/entities/Player.ts`
(`salvageItem`, `empowerCostFor`, `empowerItem`, lines ~649-694), `src/scenes/InventoryScene.ts`
(Q = Empower, line ~63), and `src/scenes/GameplayScene.ts` (`maybeDropLoot`, `createItemPickup`,
`collectPickup`, boss reward at ~line 402). Out of scope: inventory management, icons, elite visuals,
any UI redesign.

---

## 0. The problem, precisely

- `empowerCost()` is the only material sink and returns null at 4 affixes. Legendary and Mythic
  drops spawn with 4 affixes already, so in endgame gear materials have zero use and salvaging
  stops mattering.
- Items carry no record of what depth they dropped at. That is why nothing can currently make an
  old item catch up to the current floor, and it is the cleanest endless sink available (below).

**Design principle:** every material should always have a "next best use" on at least one item the
player owns, at any depth, in any gear. Two things guarantee that: (1) Deepen, a sink that refills
every time the player descends, and (2) Mythic-tier sinks (proc reroll) for fully capped gear.

---

## 1. Materials

| Material | Source today | Source after this milestone |
|---|---|---|
| Scrap | salvage (1/2/3/5/8 by rarity) | unchanged |
| Essence | salvage (rare 40%, legendary 1, mythic 2, magic 15%) | unchanged, plus Elite kills 50% for +1, boss kill +3 |
| **Core** (new, recommended) | none | boss kill: 3 + floor(depth/5) (depth 5 gives 4, depth 10 gives 5). Elite kill: 8% for +1. Salvaging a Mythic: +1 |

Cores are grant-on-kill (added straight to `player.materials.core`, with a colored particle burst
and a floating "+1 Core" text via the existing damage-number system). No new pickup entity, no new
art. The inventory materials line becomes `Scrap: N   Essence: N   Core: N`. Cores gate the
highest-impact actions so that bosses and elites matter to crafting, which is the "kill deeper,
craft, go deeper" loop.

---

## 2. Item data additions (small)

Add to weapon and armor item records (in `Player.ts`):
- `depth: number` stamped at pickup (`collectPickup` passes `this.depth`). Pre-existing items
  default to depth 1.
- `crafts: number`, the count of Reroll Affix uses on this item (cost escalation).
- `undo?: ItemSnapshot`, a single-slot snapshot (affixes, mythicEffect, bonusDamage or armorValue,
  rarity, name, depth) saved before Reroll Affix, Reforge, and Reroll Proc. Overwritten by the next
  such craft.

Rarity-dependent multipliers already used in `collectPickup`: legendary x1.3, mythic x1.5 on base
bonus (weapon `bonusDamage`, armor `armorValue`). Name prefix: legendary "Ancient ", mythic
"Mythic ". Crafting that changes rarity must swap the prefix and rescale the base bonus by
newMult/oldMult.

---

## 3. The five crafting actions

All actions work on any bag item or equipped item (`findItem` already covers equipped). Keys are
shown in the order they're proposed to the player.

### Q: Empower (existing, unchanged)
Add a random new affix (up to 4). Costs stay `3n` scrap, plus 1 essence at n>=3. After this it is
also the natural way to complete a Rare to 4 affixes. Early game main sink.

### E: Reroll Affix (new)
The player picks one affix line (Left/Right moves a `>` cursor over the item's affix lines) and
that line is replaced by a new stat not already on the item, with a fresh value rolled at the
item's rarity quality (legendary/mythic keep the 0.85-1.0 quality band, others uniform) times
`depthMultiplier(item.depth)`. Fixes "wrong stat on a great item".
- Cost: `8 scrap + 1 essence`, times `(1 + 0.25 * item.crafts)`, multiplier capped at x3. Rounded up.
- `item.crafts++`.
- Undoable (see section 5).

### R: Reforge Values (new)
Keeps all stats, re-rolls every affix value. Each value is the better of two rolls (advantage), and
for legendary/mythic the 0.85 quality floor still applies. Intended for Magic/Rare items and
polishing a keeper; on legendaries it is a small, cheap nudge by design.
- Cost: `6 + 2 * affixCount` scrap, no essence.
- Undoable.

### T: Ascend (new, rarity upgrade, the long-run chase)
| From | To | Effect | Cost |
|---|---|---|---|
| common | magic | add 1 affix | 6 scrap |
| magic | rare | fill to 3 affixes | 12 scrap + 1 essence |
| rare | legendary | fill to 4 affixes, existing values lifted to at least 0.85 quality, base bonus x1.3 | 20 scrap + 3 essence + 1 core |
| legendary | mythic | gain a random Mythic proc, base bonus x(1.5/1.3). Requires depth >= 6 (`MYTHIC_MIN_DEPTH`) | 30 scrap + 6 essence + 6 core |

Not undoable (it's strictly an upgrade, so there's nothing to regret). This is where a pile of
salvaged Rares becomes a Legendary, and Legendaries become Mythic. See Option B for whether the
Mythic step should exist.

### F: Deepen (new, the endless sink)
Rescales an item to the current floor: every affix value and the base bonus are multiplied by
`depthMultiplier(currentDepth) / depthMultiplier(item.depth)`, rounded (min 1), then
`item.depth = currentDepth`. Only offered if `currentDepth > item.depth`. Because depthMult grows
18% of depth-1 per floor and enemies grow 1.24x/1.17x per floor, last floor's perfect Mythic is
always slightly behind, so materials always have a destination, and deeper floors keep paying
into crafting.
- `L = currentDepth - item.depth` (levels behind). Rarity factor `rf`: common/magic 1, rare 1.5, legendary 2, mythic 3.
- Cost: `scrap = 2 * L * rf`, `essence = ceil(L * rf / 3)`, no cores.
- Example: Legendary 1 floor behind costs 4 scrap + 1 essence. Mythic 3 floors behind costs
  18 scrap + 3 essence. A fully Mythic 5-piece set one floor behind costs 30 scrap + 5 essence.
- Not undoable (deterministic upgrade).

### Reroll Mythic Proc (extension of E, Mythic only)
For a Mythic, the E cursor also includes a proc row (below the affixes). Selecting it re-rolls the
Mythic effect to a different one (3 exist).
- Cost: `10 scrap + 2 essence + 2 core`, not scaled by `crafts`. Undoable.
This gives fully-capped Mythic builds a gambling sink without touching affix counts.

---

## 4. Safety net: Z to Undo (opt-in drama, no ruin)

- E (Reroll Affix, Reroll Proc) and R (Reforge) are the only random-outcome-on-existing-stat
  actions. Each saves the item's previous state to `item.undo` before applying.
- **Z: Restore previous** swaps the item back to the saved state and swaps the new state into
  `item.undo`, so the player can flip A/B/A between the two versions (a "keep the better one"
  moment, which is the exciting beat).
- Materials are never refunded. The cost of gambling is real; the cost of a bad roll is only the
  materials, never the item.
- `undo` is cleared when the item is salvaged. It persists after closing the inventory.
- Empower, Ascend, and Deepen only improve an item, so they need no undo.

---

## 5. Drop-side changes (tying crafting to the loop)

1. `GameplayScene` elite-kill branch (the `enemy.elite` path near line 451): 50% roll for +1
   essence, 8% roll for +1 core, granted directly.
2. Boss branch (~line 402): grant `3` essence and `3 + floor(depth/5)` cores in addition to the
   existing forced legendary.
3. `salvageYield('mythic')` also returns `core: 1` (return type gains `core`).
4. Display feedback via the existing floating damage-number text (cyan "+1 Essence", gold "+4 Cores").
5. No change to `rollRarity`, `depthMultiplier`, spawn counts, or gear drop chance.

---

## 6. Economy check ("how many salvages per craft")

Gear drop chance per kill: 20% (weapon 10% + armor 10%). Expected yield per **salvaged item**
(from the real `rollRarity` odds, ignoring the new Elite essence):

| Depth | Common/Magic/Rare/Leg/Myth odds | Avg scrap per salvage | Avg essence per salvage |
|---|---|---|---|
| 3 (early) | 44 / 35 / 16 / 4.6 / 0 | 1.85 | 0.16 |
| 8 (mid) | 26 / 35 / 26 / 10.6 / 2.1 | 2.44 | 0.30 |
| 15 (late) | 10 / 35 / 35 / 15 / 5 | 3.0 | 0.44 |

Rough salvages needed per craft (the larger of the scrap and essence requirement; essence is
usually the binding constraint):

| Craft | Cost | Depth 3 | Depth 8 | Depth 15 |
|---|---|---|---|---|
| Empower (4th affix) | 12s + 1e | 7 | 5 | 4 |
| Reroll Affix (first) | 8s + 1e | 6 | 4 | 3 |
| Reforge (4 affixes) | 14s | 8 | 6 | 5 |
| Deepen (Legendary, 1 floor) | 4s + 1e | 6 | 4 | 3 |
| Deepen (Mythic, 1 floor) | 6s + 1e | 6 | 4 | 3 |
| Ascend rare to legendary | 20s + 3e + 1c | 19+ | 10 | 7 |
| Ascend legendary to mythic | 30s + 6e + 6c | n/a (depth < 6) | 20 | 14 |

Assuming a player salvages roughly 8 drops per floor (about 5-6 gear drops plus chest and elite
items), income per floor is about 15 scrap / 1.3 essence at depth 3, 20 / 2.4 at depth 8, 24 / 3.5
at depth 15, before the new Elite and boss grants. Elite essence (50% each, ~4 elites per floor by
depth 8) adds roughly +2 essence per floor, which roughly doubles mid-game essence, so Ascend
rare to legendary lands about every 1-2 floors and Deepen is affordable for every equipped piece
every couple of floors. Cores: boss gives 4-5 per 5 floors plus ~0.3 per floor from elites, so
roughly 1 core per floor, which makes legendary to mythic about one per 5-6 floors, comparable to
the drop rate of Mythic itself (about 1 per 6 floors at depth 8). Crafting supplements the drop
chase rather than replacing it. Tuning knobs if playtest says otherwise: the Core numbers in
`Loot.ts` constants only.

---

## 7. Minimal UI changes (`InventoryScene.ts`)

No visual redesign, only text and keys.
1. **Materials line:** `Scrap: N    Essence: N    Core: N`.
2. **Key map** in `update()`: Q Empower (existing), E Reroll Affix, R Reforge, T Ascend, F Deepen,
   Z Restore previous. Left/Right (or A/D) move the affix cursor on the selected item. All use
   `wasJustPressed`.
3. **Affix cursor:** on the selected row only, draw a `>` before the cursor's affix line (the proc
   line counts for Mythics). Reset to the first line when selection changes.
4. **Cost footer:** replace the single `Q: Empower (...)` text on the selected row with a two-line
   footer above the existing help line, e.g.
   `Q Empower 12s 1e | E Reroll 8s 1e | R Reforge 14s | T Ascend 20s 3e 1c | F Deepen 4s 1e | Z Undo`
   Each entry is colored `#ffe082` if affordable, `#8a6a5a` if not, `#6a5c82` and labeled `(n/a)`
   if not applicable (for example Ascend on a Mythic, Deepen when not behind). Mythic proc cost is
   shown when the cursor is on the proc row.
5. **Result line (3 seconds, fades):** one feedback string, e.g. `Rerolled: +6% Crit -> +9% Lifesteal`,
   `Reforged: 4 values (press Z to restore)`, `Ascended: Rare -> Legendary!`,
   `Deepened to depth 9: +7% stats`, `Not enough Cores`. Store as `this.message`/`this.messageTimer`
   on the scene.
6. **Help line** (bottom): shorten to fit, e.g.
   `W/S select - Enter equip - X salvage - Q E R T F craft - Z undo - Arrows: pick affix`.
7. **Player.ts API** (engine-programmer's choice of exact names): `craftCost(action, itemId)` returning
   cost or null (n/a), `craft(action, itemId, ...)` returning a result string or null.
   `materials` gains `core`. `rollAffixes(1, ...)` already supports single rolls but needs an
   `exclude: AffixStat[]` parameter so Reroll Affix can't duplicate an existing stat.

---

## 8. Asset needs

None. Core is text-only (reuse `Sprites.materialsPouch`). Particle colors only: Essence cyan
`#7fd8ff`, Core gold `#ffd54a`.

---

## 9. Acceptance / what the user should playtest

1. Full Mythic set, 4-affix everything: materials still have uses (Deepen after descending; proc
   reroll; Reroll Affix on a bad stat).
2. Reroll an affix, hate it, press Z, get the old one back, press Z again to flip.
3. Kill an Elite or boss: float text shows material grants; Core counter rises.
4. Rare to Legendary via Ascend works, name prefix and base damage/armor update.
5. Descend a floor: Deepen becomes available on every item and raises stats by about 7-8%.

---

## 10. Open questions for the user (need sign-off before code)

### Decision 1: Third material?
- **A (recommended): add Core**, boss/elite-sourced, gates Ascend and proc reroll. Makes
  bosses and elites matter to crafting; one new counter in the UI.
- **B: no third material.** Everything costs scrap + essence; Elites and bosses just drop more
  essence. Simpler, but top actions can only be gated by raw amounts, so the late-game chase is
  flatter.
- **C: Core only from bosses** (no Elite/salvage source). Cleaner story, but 1 core per ~5 floors
  makes Mythic crafting a rare event and rare-to-legendary slow.

### Decision 2: How far can crafting Ascend go?
- **A (recommended): all the way to Mythic** (random proc), gated by 6 Cores and depth >= 6.
- **B: stops at Legendary.** Mythic stays drop-only; endgame sinks are Deepen and proc reroll.
  Keeps Mythic drops exciting, but a player with all legendaries has fewer reasons to craft.
- **C: Mythic craftable, but the player chooses the proc** (cost x2: 12 core). Strong player agency,
  risks dull min-max builds.
