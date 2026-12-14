import { weaponIcon } from '../core/Icons';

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
  | { shape: 'speedToggle'; baseBonus: number; perRankBonus: number }
  /** Numbers live in AbilityDef.ranks (an explicit per-rank table); `kind` picks the executor. */
  | { shape: 'ranked'; kind: 'dash' | 'guard' | 'nova' };

/** One rank of a ranked ability: its cooldown, its numeric stats (read by name in Player) and the player-facing perk lines it adds. */
export interface RankDef {
  cooldown: number;
  stats: Record<string, number>;
  perks: string[];
}

/** How a stat is shown on the ability screen. */
export interface StatRow {
  key: string;
  label: string;
  fmt: 'pct' | 'tiles' | 'sec' | 'num';
}

/** Optional bespoke VFX set for an ability, keyed by identity because several abilities share a shape. */
export type AbilityVfxId = 'charge' | 'shieldWall' | 'cleave' | 'consecration';

export interface AbilityDef {
  slot: AbilitySlot;
  vfx?: AbilityVfxId;
  name: string;
  description: string;
  cooldown: number;
  effect: AbilityEffect;
  /** Per-rank table (index = rank-1); when present it replaces base+perRank scaling and `cooldown`. */
  ranks?: RankDef[];
  /** Stat rows shown on the ability screen for a ranked ability (the cooldown row is always shown). */
  statRows?: StatRow[];
}

export interface ClassDef {
  id: ClassId;
  name: string;
  weaponIcon: HTMLImageElement;
  baseHealthMult: number;
  baseDamageMult: number;
  abilities: AbilityDef[]; // always length 4, in Q/W/E/R order
}

export const CLASSES: Record<ClassId, ClassDef> = {
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    weaponIcon: weaponIcon('paladin', 1),
    baseHealthMult: 1.25,
    baseDamageMult: 1,
    abilities: [
      {
        slot: 'Q',
        vfx: 'charge',
        name: 'Charge',
        description: 'Dash forward, briefly invulnerable.',
        cooldown: 3,
        effect: { shape: 'ranked', kind: 'dash' },
        ranks: [
          { cooldown: 3, stats: { distance: 5, invuln: 0.3, pathDmg: 0.6 }, perks: ['Damages enemies you pass through'] },
          { cooldown: 2.8, stats: { distance: 6.5, invuln: 0.4, pathDmg: 1, stunTime: 1, stunRadius: 1.5 }, perks: ['Stuns enemies on arrival'] },
          {
            cooldown: 2.5,
            stats: { distance: 8, invuln: 0.5, pathDmg: 1.5, stunTime: 1.5, stunRadius: 2, trailTime: 3, trailSlow: 0.4, trailSpeed: 0.2 },
            perks: ['Leaves a holy trail that slows enemies'],
          },
        ],
        statRows: [
          { key: 'distance', label: 'Max distance', fmt: 'tiles' },
          { key: 'pathDmg', label: 'Path damage', fmt: 'pct' },
          { key: 'stunTime', label: 'Arrival stun', fmt: 'sec' },
          { key: 'stunRadius', label: 'Stun radius', fmt: 'tiles' },
          { key: 'trailSlow', label: 'Trail slow', fmt: 'pct' },
        ],
      },
      {
        slot: 'W',
        vfx: 'shieldWall',
        name: 'Shield Wall',
        description: 'Reduce incoming damage for a short time.',
        cooldown: 9,
        effect: { shape: 'ranked', kind: 'guard' },
        ranks: [
          { cooldown: 9, stats: { duration: 1.5, reduction: 0.5, domeScale: 1 }, perks: [] },
          {
            cooldown: 9,
            stats: { duration: 2.2, reduction: 0.6, reflect: 0.4, shockRadius: 2, domeScale: 1.1 },
            perks: ['Reflects 40% of melee damage', 'Knocks enemies back when it ends'],
          },
          {
            cooldown: 8,
            stats: { duration: 3, reduction: 0.7, reflect: 0.8, burstRadius: 2.5, burstDmg: 1.2, burstStored: 0.5, domeScale: 1.25 },
            perks: ['Reflects 80% of melee damage', 'Bursts for stored damage when it ends'],
          },
        ],
        statRows: [
          { key: 'duration', label: 'Duration', fmt: 'sec' },
          { key: 'reduction', label: 'Damage reduced', fmt: 'pct' },
          { key: 'reflect', label: 'Reflect', fmt: 'pct' },
          { key: 'shockRadius', label: 'Shockwave', fmt: 'tiles' },
          { key: 'burstRadius', label: 'Burst radius', fmt: 'tiles' },
        ],
      },
      {
        slot: 'E',
        vfx: 'cleave',
        name: 'Cleave',
        description: 'Strike all enemies around you.',
        cooldown: 3.5,
        effect: { shape: 'ranked', kind: 'nova' },
        ranks: [
          { cooldown: 3.5, stats: { radius: 1.7, dmg: 1, sweeps: 1 }, perks: [] },
          { cooldown: 3.5, stats: { radius: 2.1, dmg: 1.5, sweeps: 1, pullRange: 2.8, pullTo: 1.2 }, perks: ['Pulls enemies in'] },
          {
            cooldown: 3.2,
            stats: { radius: 2.5, dmg: 1.1, sweeps: 2, pullRange: 3.5, pullTo: 1.2, bleedTime: 3, bleedPct: 0.2 },
            perks: ['Second sweep', 'Causes bleeding'],
          },
        ],
        statRows: [
          { key: 'radius', label: 'Radius', fmt: 'tiles' },
          { key: 'dmg', label: 'Damage / sweep', fmt: 'pct' },
          { key: 'sweeps', label: 'Sweeps', fmt: 'num' },
          { key: 'pullRange', label: 'Pull range', fmt: 'tiles' },
          { key: 'bleedPct', label: 'Bleed / sec', fmt: 'pct' },
        ],
      },
      {
        slot: 'R',
        vfx: 'consecration',
        name: 'Consecration',
        description: 'A holy explosion that damages foes and heals you.',
        cooldown: 14,
        effect: { shape: 'ranked', kind: 'nova' },
        ranks: [
          { cooldown: 14, stats: { radius: 2.3, dmg: 1.6, heal: 0.15, pillar: 1, motes: 1, tint: 0.16, shake: 6 }, perks: [] },
          {
            cooldown: 14,
            stats: { radius: 2.6, dmg: 2.2, heal: 0.2, zoneTime: 4, zoneDmg: 0.35, zoneHeal: 0.015, pillar: 1.2, motes: 1.5, tint: 0.2, shake: 7 },
            perks: ['Leaves burning holy ground (4s)'],
          },
          {
            cooldown: 12,
            stats: { radius: 3, dmg: 3, heal: 0.25, zoneTime: 7, zoneDmg: 0.5, zoneHeal: 0.02, zoneSlow: 0.3, pillar: 1.5, motes: 2.5, tint: 0.28, shake: 9 },
            perks: ['Ground lasts 7s, slows enemies, heals more'],
          },
        ],
        statRows: [
          { key: 'radius', label: 'Radius', fmt: 'tiles' },
          { key: 'dmg', label: 'Damage', fmt: 'pct' },
          { key: 'heal', label: 'Heal (max HP)', fmt: 'pct' },
          { key: 'zoneTime', label: 'Holy ground', fmt: 'sec' },
          { key: 'zoneDmg', label: 'Ground dmg / tick', fmt: 'pct' },
          { key: 'zoneSlow', label: 'Ground slow', fmt: 'pct' },
        ],
      },
    ],
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    weaponIcon: weaponIcon('mage', 0),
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
    weaponIcon: weaponIcon('archer', 0),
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
