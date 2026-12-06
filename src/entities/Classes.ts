import { Sprites } from '../core/Sprites';

export type ClassId = 'paladin' | 'mage' | 'archer';
export type AbilitySlot = 'Q' | 'W' | 'E' | 'R';

export const MAX_ABILITY_RANK = 3;

/**
 * Every ability is one of a few reusable "shapes" so 12 abilities (3 classes x 4 slots)
 * don't need 12 bespoke implementations - each shape's numbers scale with rank via
 * base + (rank-1)*perRank, and Player.ts has one executor per shape.
 */
export type AbilityEffect =
  | { shape: 'dash'; baseDistance: number; perRankDistance: number; invulnTime: number }
  | { shape: 'guard'; baseDuration: number; perRankDuration: number; baseReduction: number; perRankReduction: number }
  | { shape: 'nova'; baseDamageMult: number; perRankDamageMult: number; radius: number; baseHealPercent?: number; perRankHealPercent?: number }
  | { shape: 'projectile'; baseDamageMult: number; perRankDamageMult: number; speed: number; range: number; pierce: number }
  | { shape: 'speedToggle'; baseBonus: number; perRankBonus: number };

/** Optional bespoke VFX set for an ability, keyed by identity because several abilities share a shape. */
export type AbilityVfxId = 'charge' | 'shieldWall' | 'cleave' | 'consecration';

export interface AbilityDef {
  slot: AbilitySlot;
  vfx?: AbilityVfxId;
  name: string;
  description: string;
  cooldown: number;
  effect: AbilityEffect;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  sprite: HTMLImageElement;
  weaponIcon: HTMLImageElement;
  baseHealthMult: number;
  baseDamageMult: number;
  abilities: AbilityDef[]; // always length 4, in Q/W/E/R order
}

export const CLASSES: Record<ClassId, ClassDef> = {
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    sprite: Sprites.hero,
    weaponIcon: Sprites.swordIron,
    baseHealthMult: 1.25,
    baseDamageMult: 1,
    abilities: [
      {
        slot: 'Q',
        vfx: 'charge',
        name: 'Charge',
        description: 'Dash forward, briefly invulnerable.',
        cooldown: 2.5,
        effect: { shape: 'dash', baseDistance: 5, perRankDistance: 1, invulnTime: 0.3 },
      },
      {
        slot: 'W',
        vfx: 'shieldWall',
        name: 'Shield Wall',
        description: 'Reduce incoming damage for a short time.',
        cooldown: 7,
        effect: { shape: 'guard', baseDuration: 1.2, perRankDuration: 0.3, baseReduction: 0.5, perRankReduction: 0.1 },
      },
      {
        slot: 'E',
        vfx: 'cleave',
        name: 'Cleave',
        description: 'Strike all enemies around you.',
        cooldown: 3.5,
        effect: { shape: 'nova', baseDamageMult: 0.85, perRankDamageMult: 0.15, radius: 1.7 },
      },
      {
        slot: 'R',
        vfx: 'consecration',
        name: 'Consecration',
        description: 'A holy explosion that damages foes and heals you.',
        cooldown: 14,
        effect: {
          shape: 'nova',
          baseDamageMult: 1.6,
          perRankDamageMult: 0.3,
          radius: 2.3,
          baseHealPercent: 0.15,
          perRankHealPercent: 0.05,
        },
      },
    ],
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    sprite: Sprites.heroMage,
    weaponIcon: Sprites.staff,
    baseHealthMult: 0.8,
    baseDamageMult: 1.15,
    abilities: [
      {
        slot: 'Q',
        name: 'Fireball',
        description: 'Launch a bolt of fire at your target.',
        cooldown: 1.6,
        effect: { shape: 'projectile', baseDamageMult: 1.3, perRankDamageMult: 0.25, speed: 9, range: 7, pierce: 0 },
      },
      {
        slot: 'W',
        name: 'Arcane Guard',
        description: 'Wrap yourself in a protective barrier.',
        cooldown: 7,
        effect: { shape: 'guard', baseDuration: 1.2, perRankDuration: 0.3, baseReduction: 0.5, perRankReduction: 0.1 },
      },
      {
        slot: 'E',
        name: 'Blink',
        description: 'Teleport a short distance, briefly invulnerable.',
        cooldown: 2.5,
        effect: { shape: 'dash', baseDistance: 4, perRankDistance: 1, invulnTime: 0.3 },
      },
      {
        slot: 'R',
        name: 'Meteor',
        description: 'Call down a devastating blast around you.',
        cooldown: 16,
        effect: { shape: 'nova', baseDamageMult: 2, perRankDamageMult: 0.4, radius: 2.5 },
      },
    ],
  },
  archer: {
    id: 'archer',
    name: 'Archer',
    sprite: Sprites.heroArcher,
    weaponIcon: Sprites.bow,
    baseHealthMult: 1,
    baseDamageMult: 1.1,
    abilities: [
      {
        slot: 'Q',
        name: 'Power Shot',
        description: 'Fire a quick, precise shot.',
        cooldown: 1.1,
        effect: { shape: 'projectile', baseDamageMult: 1, perRankDamageMult: 0.2, speed: 11, range: 7, pierce: 0 },
      },
      {
        slot: 'W',
        name: 'Fleet Stride',
        description: 'Toggle a lasting burst of movement speed.',
        cooldown: 1,
        effect: { shape: 'speedToggle', baseBonus: 0.2, perRankBonus: 0.1 },
      },
      {
        slot: 'E',
        name: 'Roll',
        description: 'Quickly roll away, briefly invulnerable.',
        cooldown: 2,
        effect: { shape: 'dash', baseDistance: 3, perRankDistance: 1, invulnTime: 0.3 },
      },
      {
        slot: 'R',
        name: 'Piercing Shot',
        description: 'A powerful shot that pierces through enemies.',
        cooldown: 12,
        effect: { shape: 'projectile', baseDamageMult: 2, perRankDamageMult: 0.4, speed: 13, range: 9, pierce: 3 },
      },
    ],
  },
};
