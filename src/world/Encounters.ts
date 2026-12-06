import { BASE_ENEMY_SPEED, type EnemyKind } from '../entities/Enemy';

export interface SpawnBlueprint {
  kind: EnemyKind;
  opts: { maxHealth: number; damage: number; xpReward: number; speed: number };
  respawnTime: number;
}

const ELITE_MIN_DEPTH = 3;

/** Chance a given spawn is an Elite variant instead of a plain enemy - starts a few floors
 * in and keeps climbing, giving every floor a shot at a fight that isn't just a reskin. */
export function eliteChance(depth: number): number {
  if (depth < ELITE_MIN_DEPTH) return 0;
  return Math.min(0.35, (depth - ELITE_MIN_DEPTH + 1) * 0.045);
}

interface KindBase {
  kind: EnemyKind;
  maxHealth: number;
  damage: number;
  xpReward: number;
  respawnTime: number;
  speed?: number;
  minDepth: number;
}

/** Base (depth-1) stats per monster kind, and the depth at which it starts appearing -
 * deeper floors introduce new threats instead of just reskinning the same three forever. */
const KIND_BASES: KindBase[] = [
  { kind: 'slime', maxHealth: 16, damage: 3, xpReward: 7, respawnTime: 9, minDepth: 1 },
  { kind: 'goblin', maxHealth: 20, damage: 5, xpReward: 9, respawnTime: 12, minDepth: 1 },
  { kind: 'bat', maxHealth: 11, damage: 4, xpReward: 8, respawnTime: 10, speed: 2.4, minDepth: 2 },
  { kind: 'demon', maxHealth: 28, damage: 6, xpReward: 14, respawnTime: 16, minDepth: 2 },
  { kind: 'spider', maxHealth: 15, damage: 6, xpReward: 11, respawnTime: 12, speed: 2.1, minDepth: 3 },
  { kind: 'ghost', maxHealth: 18, damage: 7, xpReward: 13, respawnTime: 15, speed: 1.9, minDepth: 4 },
  { kind: 'wizard', maxHealth: 16, damage: 10, xpReward: 17, respawnTime: 18, minDepth: 5 },
  { kind: 'knight', maxHealth: 42, damage: 11, xpReward: 26, respawnTime: 24, speed: 1.2, minDepth: 6 },
];

// Compounding (not linear) scaling bases, per the wayfinding/balance milestone: the old
// `1 + k*(depth-1)` curve let player power (which compounds from level + uncapped talents +
// loot) pull away from enemy toughness by late depths, causing one-shots by depth ~10.
const HEALTH_SCALE_BASE = 1.24;
const DAMAGE_SCALE_BASE = 1.17;
const XP_SCALE_PER_DEPTH = 0.3;

/** Exported as a function (not a raw rate) so Trap.ts can reuse the exact same curve for
 * floor-spike trap damage (Part 4 of the level-dressing spec) instead of inventing a new one -
 * a raw per-depth rate can't be shared once the shape itself is exponential, not linear. */
export function damageMult(depth: number): number {
  return Math.pow(DAMAGE_SCALE_BASE, depth - 1);
}

/** Exported alongside damageMult (see that function's note above) so the boss fight milestone
 * can ride the exact same compounding curve for its own base stats instead of a third formula. */
export function healthMult(depth: number): number {
  return Math.pow(HEALTH_SCALE_BASE, depth - 1);
}

/** Deeper floors are busier, not just harder - more concurrent spawn points. Deliberately
 * uncapped-feeling (keeps climbing to 60) rather than plateauing by depth ~10, so going deeper
 * keeps being a visible, escalating change instead of the run flattening out early. */
export function spawnPointCount(depth: number): number {
  return Math.min(60, 10 + Math.floor((depth - 1) * 1.1));
}

/** Respawns get faster the deeper you go too, on top of there being more spawn points -
 * floors stay busy instead of being cleared out and quiet while you explore for stairs. */
const RESPAWN_FLOOR_MULT = 0.45;
function respawnMultiplier(depth: number): number {
  return Math.max(RESPAWN_FLOOR_MULT, 1 - (depth - 1) * 0.025);
}

// --- Boss floors (milestone 4, "A Real Boss Fight") - every 5th depth, per user sign-off on the
// spec's own recommended option. Rides the exact healthMult/damageMult curve above, layered with
// its own base numbers, rather than a third scaling formula. ---
const BOSS_FLOOR_INTERVAL = 5;

export function isBossFloor(depth: number): boolean {
  return depth % BOSS_FLOOR_INTERVAL === 0;
}

const BOSS_BASE_HEALTH = 220;
const BOSS_BASE_XP = 140;
export const BOSS_SLAM_BASE_DAMAGE = 14;
export const BOSS_CHARGE_BASE_DAMAGE = 10;
export const BOSS_VOLLEY_BASE_DAMAGE = 8;

export function bossHealth(depth: number): number {
  return Math.round(BOSS_BASE_HEALTH * healthMult(depth));
}

/** Scales any one of the boss's 3 attack base damages (slam/charge/volley) by the same
 * damageMult curve every other enemy's damage already rides. */
export function bossAttackDamage(depth: number, baseDamage: number): number {
  return Math.round(baseDamage * damageMult(depth));
}

export function bossXP(depth: number): number {
  return Math.round(BOSS_BASE_XP * (1 + (depth - 1) * XP_SCALE_PER_DEPTH));
}

/** Alternates the boss's visual family by depth (user's explicit call: ship both big_demon and
 * big_zombie now and alternate, rather than one fixed theme or deferring the second) - depth
 * 5/15/25... -> demon, depth 10/20/30... -> zombie. Both skins share the identical stat/attack kit. */
export function bossKindForDepth(depth: number): EnemyKind {
  const cycleIndex = Math.floor(depth / BOSS_FLOOR_INTERVAL) - 1;
  return cycleIndex % 2 === 0 ? 'boss_demon' : 'boss_zombie';
}

export function buildSpawnBlueprints(depth: number): SpawnBlueprint[] {
  const unlocked = KIND_BASES.filter((k) => k.minDepth <= depth);
  const healthScale = healthMult(depth);
  const damageScale = damageMult(depth);
  const xpMult = 1 + (depth - 1) * XP_SCALE_PER_DEPTH;
  const respawnMult = respawnMultiplier(depth);

  const count = spawnPointCount(depth);
  const blueprints: SpawnBlueprint[] = [];
  for (let i = 0; i < count; i++) {
    const base = unlocked[i % unlocked.length];
    blueprints.push({
      kind: base.kind,
      opts: {
        maxHealth: Math.round(base.maxHealth * healthScale),
        damage: Math.round(base.damage * damageScale),
        xpReward: Math.round(base.xpReward * xpMult),
        speed: base.speed ?? BASE_ENEMY_SPEED,
      },
      respawnTime: Math.round(base.respawnTime * respawnMult),
    });
  }
  return blueprints;
}
