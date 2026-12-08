import { isBossFloor } from './Encounters';

/** Each floor rolls one of these on arrival - small, visible mutators so a floor reads as
 * its own thing instead of being the exact same room-and-monster math as the last one. */
export interface FloorModifier {
  id: string;
  name: string;
  description: string;
  enemyDamageMult?: number;
  enemySpeedMult?: number;
  enemyHealthMult?: number;
  lootChanceMult?: number;
  potionHealMult?: number;
  respawnMult?: number;
  enemyXpMult?: number;
}

export const FLOOR_MODIFIERS: FloorModifier[] = [
  { id: 'calm', name: 'Calm', description: 'Nothing unusual about this floor.' },
  {
    id: 'bloodthirsty',
    name: 'Bloodthirsty',
    description: 'Enemies hit harder and move faster.',
    enemyDamageMult: 1.22,
    enemySpeedMult: 1.25,
  },
  { id: 'richVein', name: 'Rich Vein', description: 'Noticeably more loot drops here.', lootChanceMult: 1.6 },
  { id: 'fragile', name: 'Fragile Ranks', description: 'Enemies have much less health.', enemyHealthMult: 0.65 },
  { id: 'frenzied', name: 'Frenzied', description: 'Enemies respawn much faster.', respawnMult: 0.6 },
  { id: 'blessed', name: 'Blessed Ground', description: 'Potions heal for much more.', potionHealMult: 1.6 },
];

/** Forced (never rolled) on the floor right after each boss floor. */
export const DARK_DESCENT: FloorModifier = {
  id: 'dark',
  name: 'Dark Descent',
  description: 'The closer to the stairs, the darker it gets and the more hordes appear.',
  enemyXpMult: 1.5,
  lootChanceMult: 1.25,
};

/** Floor modifiers start past depth 1 - the very first floor stays predictable while you're
 * still learning the controls. */
export function rollFloorModifier(depth: number): FloorModifier {
  if (depth > 1 && isBossFloor(depth - 1)) return DARK_DESCENT;
  if (depth < 2) return FLOOR_MODIFIERS[0];
  return FLOOR_MODIFIERS[Math.floor(Math.random() * FLOOR_MODIFIERS.length)];
}
