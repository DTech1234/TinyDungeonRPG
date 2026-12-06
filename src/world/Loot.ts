import type { Rarity } from '../core/UiPanel';

export type AffixStat =
  | 'crit'
  | 'critDamage'
  | 'moveSpeed'
  | 'maxHealth'
  | 'lifesteal'
  | 'cooldownReduction'
  | 'attackSpeed'
  | 'armor';

export interface Affix {
  stat: AffixStat;
  value: number;
}

/** A Mythic item's guaranteed unique proc, on top of its (already top-tier) affixes - the
 * thing that makes a Mythic drop feel like a new toy instead of just a bigger number.
 * Multiple equipped Mythic pieces stack, so collecting more is its own chase. */
export type MythicEffectId = 'chainLightning' | 'lifeNova' | 'thorns';

export const MYTHIC_EFFECT_LABEL: Record<MythicEffectId, string> = {
  chainLightning: 'Chain Lightning: crits arc to 2 nearby foes',
  lifeNova: 'Life Nova: kills heal you and burst nearby enemies',
  thorns: 'Thorns: melee attackers take reflected damage',
};

const MYTHIC_EFFECTS: MythicEffectId[] = ['chainLightning', 'lifeNova', 'thorns'];

export function rollMythicEffect(): MythicEffectId {
  return MYTHIC_EFFECTS[Math.floor(Math.random() * MYTHIC_EFFECTS.length)];
}

const AFFIX_POOL: { stat: AffixStat; min: number; max: number }[] = [
  { stat: 'crit', min: 3, max: 10 },
  { stat: 'critDamage', min: 10, max: 30 },
  { stat: 'moveSpeed', min: 4, max: 12 },
  { stat: 'maxHealth', min: 8, max: 25 },
  { stat: 'lifesteal', min: 2, max: 6 },
  { stat: 'cooldownReduction', min: 5, max: 15 },
  { stat: 'attackSpeed', min: 5, max: 15 },
  { stat: 'armor', min: 2, max: 7 },
];

export function affixLabel(a: Affix): string {
  switch (a.stat) {
    case 'crit':
      return `+${a.value}% Crit Chance`;
    case 'critDamage':
      return `+${a.value}% Crit Damage`;
    case 'moveSpeed':
      return `+${a.value}% Move Speed`;
    case 'maxHealth':
      return `+${a.value} Max Health`;
    case 'lifesteal':
      return `+${a.value}% Lifesteal`;
    case 'cooldownReduction':
      return `+${a.value}% Cooldown Reduction`;
    case 'attackSpeed':
      return `+${a.value}% Attack Speed`;
    case 'armor':
      return `+${a.value} Armor`;
  }
}

/** Scrap/Essence yielded when salvaging an unwanted item - the core "old stuff is useless"
 * fix: every item is worth something, even a plain common one. */
export function salvageYield(rarity: Rarity): { scrap: number; essence: number } {
  switch (rarity) {
    case 'common':
      return { scrap: 1, essence: 0 };
    case 'magic':
      return { scrap: 2, essence: Math.random() < 0.15 ? 1 : 0 };
    case 'rare':
      return { scrap: 3, essence: Math.random() < 0.4 ? 1 : 0 };
    case 'legendary':
      return { scrap: 5, essence: 1 };
    case 'mythic':
      return { scrap: 8, essence: 2 };
  }
}

/** Scrap/essence cost to add the Nth affix to an item via the Empower upgrade (n = affixes
 * already on it, 0-3) - gets pricier as the item fills up, and needs essence past the 2nd. */
export function empowerCost(currentAffixCount: number): { scrap: number; essence: number } {
  const n = currentAffixCount + 1;
  return { scrap: n * 3, essence: n >= 3 ? 1 : 0 };
}

/** How much stronger a depth-N drop's affix rolls and base weapon damage are, vs depth 1. */
export function depthMultiplier(depth: number): number {
  return 1 + (depth - 1) * 0.18;
}

/**
 * Picks `count` distinct stats from the pool and rolls a value in each one's range, then
 * scales the result by `depthMult` so a depth-10 item is objectively stronger than a
 * depth-1 one, not just randomly different. `quality` (0-1) picks where in the base range
 * the roll lands before scaling - omit it for a uniform random roll, or pin it near 1 for
 * a legendary's guaranteed-high rolls.
 */
export function rollAffixes(count: number, depthMult: number, quality?: number): Affix[] {
  const pool = [...AFFIX_POOL];
  const result: Affix[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    const def = pool.splice(idx, 1)[0];
    const t = quality ?? Math.random();
    const base = def.min + t * (def.max - def.min);
    const value = Math.max(1, Math.round(base * depthMult));
    result.push({ stat: def.stat, value });
  }
  return result;
}

const MYTHIC_MIN_DEPTH = 6;

/** ARPG-standard odds: most drops are plain, magic/rare are progressively rarer, a small
 * depth-growing chance of a legendary with guaranteed top-tier affix rolls - and, past depth 6,
 * a slim chance at a Mythic (see MythicEffectId) on top of that, so there's always a new rung
 * to chase even once legendaries stop feeling special. */
export function rollRarity(depth: number): { rarity: Rarity; affixCount: number } {
  const mythicChance = depth >= MYTHIC_MIN_DEPTH ? Math.min(0.05, (depth - MYTHIC_MIN_DEPTH + 1) * 0.007) : 0;
  const legendaryChance = Math.min(0.15, 0.01 + depth * 0.012);
  const rareChance = Math.min(0.35, 0.1 + depth * 0.02);
  const roll = Math.random();
  if (roll < mythicChance) return { rarity: 'mythic', affixCount: 4 };
  if (roll < mythicChance + legendaryChance) return { rarity: 'legendary', affixCount: 4 };
  if (roll < mythicChance + legendaryChance + rareChance) return { rarity: 'rare', affixCount: 3 };
  if (roll < mythicChance + legendaryChance + rareChance + 0.35) {
    return { rarity: 'magic', affixCount: 1 + Math.floor(Math.random() * 2) };
  }
  return { rarity: 'common', affixCount: 0 };
}
