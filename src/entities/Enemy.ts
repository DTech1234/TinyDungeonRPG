import { Entity } from './Entity';
import { findShortestPath, type TileMap } from '../world/TileMap';
import type { Player } from './Player';
import type { Camera } from '../core/Camera';
import { drawHealthBar, drawTelegraphRing } from '../core/renderUtils';
import { getTintedEnemyFrame, ISO_ENEMIES } from '../core/IsoSprites';
import type { EnemyProjectileStyle } from './EnemyProjectile';
import { SFX } from '../core/Audio';
import { ISO_HALF_H, ISO_HALF_W, TILE_SIZE } from '../core/Grid';
import type { DamageHook } from './Player';

export type EnemyFootstepHook = (col: number, row: number, dirX: number, dirY: number, heavy: boolean) => void;

const DETECT_RANGE = 4;
const MELEE_RANGE = 1.0;
const MELEE_WINDUP_TIME = 0.17;
const MELEE_LUNGE_TIME = 0.16;
const BOSS_REPATH_INTERVAL = 0.4;
const BOSS_MAX_PATH_TILES = 25;
export const BASE_ENEMY_SPEED = 1.6;
const ATTACK_COOLDOWN = 1.0;
const DEATH_ANIM_TIME = 0.35;
const HIT_FLASH_TIME = 0.15;
const GROUND_OFFSET = 10; // how far below the tile-center point a character's feet sit

export type EnemyKind =
  | 'slime'
  | 'goblin'
  | 'goblin_archer'
  | 'demon'
  | 'bat'
  | 'spider'
  | 'bone_archer'
  | 'ghost'
  | 'wizard'
  | 'knight'
  | 'boss_demon'
  | 'boss_zombie';

const ENEMY_DISPLAY_NAME: Record<EnemyKind, string> = {
  slime: 'Slime',
  goblin: 'Goblin',
  goblin_archer: 'Goblin Archer',
  demon: 'Imp',
  bat: 'Giant Bat',
  spider: 'Forest Spider',
  bone_archer: 'Frost Marksman',
  ghost: 'Wraith',
  wizard: 'Dark Shaman',
  knight: 'Obsidian Brute',
  boss_demon: 'Demon Lord',
  boss_zombie: 'Rotten Colossus',
};

interface RangedSpec {
  range: number;
  minDist: number;
  windup: number;
  cooldown: number;
  projSpeed: number;
  projRange: number;
  style: EnemyProjectileStyle;
  telegraphColor: string;
}

const RANGED_SPECS: Partial<Record<EnemyKind, RangedSpec>> = {
  goblin_archer: {
    range: 5.6,
    minDist: 2.2,
    windup: 0.55,
    cooldown: 2.3,
    projSpeed: 4.8,
    projRange: 7.5,
    style: 'arrow',
    telegraphColor: '#ffe078',
  },
  bone_archer: {
    range: 6.4,
    minDist: 2.5,
    windup: 0.5,
    cooldown: 1.95,
    projSpeed: 6.0,
    projRange: 8.5,
    style: 'spectral',
    telegraphColor: '#88f0ff',
  },
  wizard: {
    range: 6.2,
    minDist: 2.6,
    windup: 0.6,
    cooldown: 2.35,
    projSpeed: 5.3,
    projRange: 8.5,
    style: 'firebolt',
    telegraphColor: '#ffa84a',
  },
};

function hasLineOfSight(map: TileMap, c0: number, r0: number, c1: number, r1: number): boolean {
  const steps = Math.max(2, Math.ceil(Math.hypot(c1 - c0, r1 - r0) * 2.5));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!map.isWalkable(Math.round(c0 + (c1 - c0) * t), Math.round(r0 + (r1 - r0) * t))) return false;
  }
  return true;
}

/** True for either boss visual family (milestone 4, "A Real Boss Fight") - both share the
 * identical 2-phase attack kit, just a different skin, per the user's call to ship both now
 * rather than defer the second. */
export function isBossKind(kind: EnemyKind): boolean {
  return kind === 'boss_demon' || kind === 'boss_zombie';
}

export type EnemySpawnProjectileHook = (
  dirX: number,
  dirY: number,
  opts: { speed: number; range: number; damage: number; style?: EnemyProjectileStyle },
) => void;
export type BossPhaseTransitionHook = (col: number, row: number) => void;

// --- Boss attack kit (milestone 4) - timings/damage multipliers/radii straight from the design
// spec's grounded numbers table. Base damage for each attack is passed in per-instance (scaled
// by depth via Encounters.ts's bossAttackDamage), not hardcoded here. ---
const BOSS_SLAM_RADIUS = 2.0; // tiles
const BOSS_SLAM_TELEGRAPH = 1.1; // seconds
const BOSS_SLAM_COOLDOWN = 3.5; // seconds

const BOSS_CHARGE_TELEGRAPH = 0.6; // seconds
const BOSS_CHARGE_LENGTH = 6; // tiles
const BOSS_CHARGE_HALF_WIDTH = 0.6; // tiles either side of the lane ("1 tile wide" + a touch of forgiveness)
const BOSS_CHARGE_SPEED = 13; // tiles/second while actually dashing
const BOSS_CHARGE_COOLDOWN = 5; // seconds

const BOSS_VOLLEY_TELEGRAPH = 0.8; // seconds
const BOSS_VOLLEY_COOLDOWN = 4; // seconds
const BOSS_VOLLEY_COUNT = 3;
const BOSS_VOLLEY_SPREAD = 0.3; // radians between adjacent projectiles
const BOSS_VOLLEY_SPEED = 6; // tiles/second
const BOSS_VOLLEY_RANGE = 10; // tiles

const BOSS_PHASE2_HP_RATIO = 0.5;
const BOSS_PHASE2_COOLDOWN_MULT = 0.8; // "fights faster"
const BOSS_PHASE2_SPEED_MULT = 1.15;
const BOSS_STAGGER_TIME = 0.5; // one-time no-attack window on the 100%->50% HP crossing

const BOSS_RENDER_SCALE_MULT = 1.6; // vs. Elite's 1.2 - a bigger, unique, one-per-floor fight

/** A rare, visibly-tinted variant that's tougher and does something extra - the "not just a
 * reskin the deeper you go" fight. Shielded takes less damage, Enraged is faster/harder-hitting,
 * Volatile detonates on death. All three hit harder for noticeably more XP/guaranteed loot. */
export type EliteAffix = 'shielded' | 'enraged' | 'volatile';

export const ELITE_HEALTH_MULT = 2.4;
export const ELITE_DAMAGE_MULT = 1.5;
export const ELITE_XP_MULT = 3;
const ELITE_SHIELDED_REDUCTION = 0.4;
const ELITE_ENRAGED_SPEED_MULT = 1.45;
export const ELITE_EXPLOSION_RADIUS = 1.7;
export const ELITE_EXPLOSION_DAMAGE_MULT = 1.4;

export const ELITE_COLOR: Record<EliteAffix, string> = {
  shielded: '#5aa0ff',
  enraged: '#ff4646',
  volatile: '#ffa032',
};

const OUTLINE_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7],
];
const silhouetteCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

/** Solid-color copy of a sprite frame (alpha preserved), built once per frame+color and reused
 * every render - the outline glow is just this drawn offset in several directions. */
function getSilhouette(img: HTMLImageElement | HTMLCanvasElement, color: string): HTMLCanvasElement {
  let byColor = silhouetteCache.get(img);
  if (!byColor) {
    byColor = new Map();
    silhouetteCache.set(img, byColor);
  }
  let canvas = byColor.get(color);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
    canvas.height = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = color;
    c.fillRect(0, 0, canvas.width, canvas.height);
    byColor.set(color, canvas);
  }
  return canvas;
}

export const ELITE_LABEL: Record<EliteAffix, string> = {
  shielded: 'Shielded',
  enraged: 'Enraged',
  volatile: 'Volatile',
};

/** Native pixel size of each kind's source sprite (they aren't all the same shape/size),
 * scaled up for rendering - preserves aspect ratio instead of stretching into a fixed box. */
const SPRITE_SCALE = 2.6;
const NATIVE_SIZE: Record<EnemyKind, { w: number; h: number }> = {
  slime: { w: 16, h: 23 },
  goblin: { w: 16, h: 16 },
  goblin_archer: { w: 16, h: 16 },
  demon: { w: 16, h: 16 },
  bat: { w: 16, h: 16 },
  spider: { w: 16, h: 23 },
  bone_archer: { w: 16, h: 23 },
  ghost: { w: 16, h: 23 },
  wizard: { w: 16, h: 23 },
  knight: { w: 32, h: 36 },
  boss_demon: { w: 32, h: 36 },
  boss_zombie: { w: 32, h: 36 },
};

/** Shortest distance from point (px,py) to the segment a->b - used to check whether the player
 * was standing in Charge's final travel lane when the boss arrived. */
function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}

export class Enemy extends Entity {
  health: number;
  maxHealth: number;
  damage: number;
  xpReward: number;
  kind: EnemyKind;
  readonly elite?: EliteAffix;

  private attackTimer = 0;
  private knockbackX = 0;
  private knockbackY = 0;
  private facingLeft = false;
  /** 8-direction index matching 3D-to-2D atlas rows: 0:S, 1:SW, 2:W, 3:NW, 4:N, 5:NE, 6:E, 7:SE. */
  private dirIndex8 = 0;
  /** Ranged monster telegraph wind-up timer (>0 while aiming a shot). */
  private rangedWindup = 0;
  private rangedTargetX = 0;
  private rangedTargetY = 0;
  /** Melee anticipation coil & forward strike lunge so monsters visibly strike instead of bumping. */
  private meleeWindup = 0;
  private meleeLungeTimer = 0;
  private meleeDirX = 0;
  private meleeDirY = 0;
  private hitFlashTimer = 0;
  private deathTimer = 0;
  private walkTimer = 0;
  private walkDistance = 0;
  private lastStepPhase = 0;
  /** Always advancing (unlike walkTimer, which freezes while idle) so idle animations keep
   * playing their breathe-loop even while the enemy stands still. */
  private animTimer = 0;
  private isMoving = false;
  private speed: number;

  // --- Status effects (stun / slow / bleed). Elites and bosses get reduced durations/strengths. ---
  private stunTimer = 0;
  private slowTimer = 0;
  private slowMult = 1;
  private bleed: { dps: number; time: number; tick: number; heal: number } | null = null;

  // --- Boss-only state (milestone 4) - unused/inert for every non-boss kind. ---
  private bossPhase: 1 | 2 = 1;
  private bossStaggerTimer = 0;
  private bossSlamCooldown = 0;
  private bossChargeCooldown = 0;
  private bossVolleyCooldown = 0;
  private bossLastAttack: 'slam' | 'charge' | 'volley' | null = null;
  private bossAttackState: 'none' | 'slamTelegraph' | 'chargeTelegraph' | 'charging' | 'volleyTelegraph' = 'none';
  private bossAttackElapsed = 0;
  private bossChargeDirX = 0;
  private bossChargeDirY = 0;
  private bossChargeStartCol = 0;
  private bossChargeStartRow = 0;
  private bossChargeEndCol = 0;
  private bossChargeEndRow = 0;
  private bossChargeDuration = 0.1;
  private bossPath: { col: number; row: number }[] = [];
  private bossPathIdx = 0;
  private bossRepathTimer = 0;
  private readonly bossSlamDamage: number;
  private readonly bossChargeDamage: number;
  private readonly bossVolleyDamage: number;
  /** Distance at which this enemy starts chasing; Dark Descent hordes raise it so they aggro at once. */
  detectRange = DETECT_RANGE;

  constructor(
    col: number,
    row: number,
    opts: {
      maxHealth?: number;
      damage?: number;
      xpReward?: number;
      kind?: EnemyKind;
      speed?: number;
      elite?: EliteAffix;
      slamDamage?: number;
      chargeDamage?: number;
      volleyDamage?: number;
    } = {},
  ) {
    super(col, row);
    this.elite = opts.elite;
    const eliteHealthMult = this.elite ? ELITE_HEALTH_MULT : 1;
    const eliteDamageMult = this.elite ? ELITE_DAMAGE_MULT : 1;
    const eliteXpMult = this.elite ? ELITE_XP_MULT : 1;
    const eliteSpeedMult = this.elite === 'enraged' ? ELITE_ENRAGED_SPEED_MULT : 1;
    this.maxHealth = Math.round((opts.maxHealth ?? 18) * eliteHealthMult);
    this.health = this.maxHealth;
    this.damage = Math.round((opts.damage ?? 4) * eliteDamageMult);
    this.xpReward = Math.round((opts.xpReward ?? 8) * eliteXpMult);
    this.kind = opts.kind ?? 'slime';
    this.speed = (opts.speed ?? BASE_ENEMY_SPEED) * eliteSpeedMult;
    this.bossSlamDamage = opts.slamDamage ?? 0;
    this.bossChargeDamage = opts.chargeDamage ?? 0;
    this.bossVolleyDamage = opts.volleyDamage ?? 0;
  }

  get isBoss(): boolean {
    return isBossKind(this.kind);
  }

  /** 1 or 2 - only meaningful for a boss kind, read by GameplayScene/render for the phase label. */
  get phase(): 1 | 2 {
    return this.bossPhase;
  }

  /** True for a Volatile elite that just died - GameplayScene checks this once (it's only
   * meaningful the instant isAlive flips false) to trigger its death-burst AoE. */
  get isVolatile(): boolean {
    return this.elite === 'volatile';
  }

  get isAlive() {
    return this.health > 0;
  }

  get isStunned() {
    return this.stunTimer > 0;
  }

  private get moveFactor(): number {
    return this.slowTimer > 0 ? this.slowMult : 1;
  }

  /** Stops the enemy acting for `seconds` (elite x0.5, boss x0.25 - bosses can't be stun-locked). */
  applyStun(seconds: number) {
    const scale = this.isBoss ? 0.25 : this.elite ? 0.5 : 1;
    this.stunTimer = Math.max(this.stunTimer, seconds * scale);
  }

  /** Multiplies move speed by `mult` (0.6 = 40% slower) for `seconds`. Strongest wins, timer refreshes; bosses get half the strength. */
  applySlow(mult: number, seconds: number) {
    const m = this.isBoss ? 1 - (1 - mult) * 0.5 : mult;
    if (this.slowTimer <= 0 || m <= this.slowMult) this.slowMult = m;
    this.slowTimer = Math.max(this.slowTimer, seconds);
  }

  /** Bleed damage over time (ticks every 0.5s); re-applying refreshes it with the stronger dps. `heal` = fraction of each tick returned to the player. */
  applyBleed(dps: number, seconds: number, heal = 0) {
    if (this.bleed) {
      this.bleed.dps = Math.max(this.bleed.dps, dps);
      this.bleed.time = Math.max(this.bleed.time, seconds);
      this.bleed.heal = Math.max(this.bleed.heal, heal);
    } else {
      this.bleed = { dps, time: seconds, tick: 0.5, heal };
    }
  }

  /** Counts statuses down and applies bleed ticks. Call once per frame before update(). */
  tickStatuses(dt: number, onBleedTick?: (enemy: Enemy, amount: number, healFraction: number) => void) {
    if (!this.isAlive) return;
    this.stunTimer = Math.max(0, this.stunTimer - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.slowTimer === 0) this.slowMult = 1;
    const bleed = this.bleed;
    if (!bleed) return;
    bleed.time -= dt;
    bleed.tick -= dt;
    while (bleed.tick <= 0 && this.isAlive) {
      bleed.tick += 0.5;
      const amount = Math.max(1, Math.round(bleed.dps * 0.5));
      this.takeDamage(amount, undefined, undefined, true);
      onBleedTick?.(this, amount, bleed.heal);
    }
    if (bleed.time <= 0) this.bleed = null;
  }

  /** Instantly moves the enemy by (dx,dy) tiles, stopping at walls; shows it as a quick slide. Bosses are immune, elites move half as far. Returns tiles moved. */
  displace(dx: number, dy: number, map: TileMap): number {
    if (this.isBoss) return 0;
    const f = this.elite ? 0.5 : 1;
    const len = Math.hypot(dx, dy) * f;
    if (len < 0.01) return 0;
    const ux = (dx * f) / len;
    const uy = (dy * f) / len;
    const startCol = this.col;
    const startRow = this.row;
    const steps = Math.max(1, Math.ceil(len / 0.2));
    for (let i = 1; i <= steps; i++) {
      const t = (len * i) / steps;
      const nc = startCol + ux * t;
      const nr = startRow + uy * t;
      if (!map.isWalkable(Math.round(nc), Math.round(nr))) break;
      this.col = nc;
      this.row = nr;
    }
    const moved = Math.hypot(this.col - startCol, this.row - startRow);
    this.knockbackX += (startCol - this.col) * TILE_SIZE;
    this.knockbackY += (startRow - this.row) * TILE_SIZE;
    return moved;
  }

  /** Pulls the enemy toward a point until it is `toDist` tiles from it (never past it). */
  pullToward(col: number, row: number, toDist: number, map: TileMap) {
    const dx = col - this.col;
    const dy = row - this.row;
    const d = Math.hypot(dx, dy);
    if (d <= toDist || d < 0.01) return;
    const move = d - toDist;
    this.displace((dx / d) * move, (dy / d) * move, map);
  }

  /** Pushes the enemy `dist` tiles directly away from a point. */
  pushFrom(col: number, row: number, dist: number, map: TileMap) {
    const dx = this.col - col;
    const dy = this.row - row;
    const d = Math.hypot(dx, dy) || 1;
    this.displace((dx / d) * dist, (dy / d) * dist, map);
  }

  /** True while the death-fade animation is still playing, so a corpse keeps rendering briefly. */
  get isVisible() {
    return this.isAlive || this.deathTimer < DEATH_ANIM_TIME;
  }

  update(
    dt: number,
    player: Player,
    map: TileMap,
    onDamageDealt?: DamageHook,
    onSpawnProjectile?: EnemySpawnProjectileHook,
    onPhaseTransition?: BossPhaseTransitionHook,
    onFootstep?: EnemyFootstepHook,
  ) {
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.meleeLungeTimer = Math.max(0, this.meleeLungeTimer - dt);
    this.animTimer += dt;
    const kbDecay = Math.max(0, 1 - dt * 10);
    this.knockbackX *= kbDecay;
    this.knockbackY *= kbDecay;

    const prevCol = this.col;
    const prevRow = this.row;

    if (!this.isAlive) {
      this.deathTimer = Math.min(DEATH_ANIM_TIME, this.deathTimer + dt);
      return;
    }
    if (!player.isAlive) return;

    if (this.stunTimer > 0) {
      this.isMoving = false;
      this.rangedWindup = 0;
      this.meleeWindup = 0;
      return;
    }

    const emitFootsteps = () => {
      const movedDist = Math.hypot(this.col - prevCol, this.row - prevRow);
      if (movedDist > 0.0005) {
        this.walkDistance += movedDist;
        const isoClip = ISO_ENEMIES[this.kind];
        const loco = isoClip?.locomotion ?? 'walk';
        if (loco !== 'fly') {
          const strideLen = loco === 'heavy' ? 1.15 : loco === 'hop' ? 0.95 : 0.85;
          const phase = (this.walkDistance / strideLen) % 1;
          const crossedA = this.lastStepPhase < 0.25 && phase >= 0.25;
          const crossedB = this.lastStepPhase < 0.75 && phase >= 0.75;
          if ((crossedA || crossedB) && (loco === 'heavy' || this.isBoss || loco === 'hop' || Math.random() < 0.45)) {
            onFootstep?.(this.col, this.row, this.col - prevCol, this.row - prevRow, loco === 'heavy' || this.isBoss);
          }
          this.lastStepPhase = phase;
        }
      }
    };

    const updateFacingDir = (vx: number, vy: number) => {
      const isoX = vx - vy;
      const isoY = vx + vy;
      if (Math.abs(isoX) > 0.08) this.facingLeft = isoX < 0;
      if (Math.hypot(isoX, isoY) > 0.05) {
        const ang = Math.atan2(isoY, isoX);
        const rawOct = (((ang - Math.PI / 2) / (Math.PI / 4)) % 8 + 8) % 8;
        let delta = rawOct - this.dirIndex8;
        if (delta > 4) delta -= 8;
        if (delta < -4) delta += 8;
        if (Math.abs(delta) > 0.58) {
          this.dirIndex8 = Math.round(rawOct) % 8;
        }
      }
    };

    if (this.isBoss) {
      this.updateBoss(dt, player, map, onDamageDealt, onSpawnProjectile, onPhaseTransition);
      const mdx = this.col - prevCol;
      const mdy = this.row - prevRow;
      if (Math.hypot(mdx, mdy) > 0.001) updateFacingDir(mdx, mdy);
      else updateFacingDir(player.col - this.col, player.row - this.row);
      emitFootsteps();
      return;
    }

    const dx = player.col - this.col;
    const dy = player.row - this.row;
    const dist = Math.hypot(dx, dy);
    updateFacingDir(dx, dy);

    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.isMoving = false;

    const ranged = RANGED_SPECS[this.kind];
    if (ranged && onSpawnProjectile) {
      // Currently winding up a telegraphed ranged shot
      if (this.rangedWindup > 0) {
        this.rangedWindup -= dt;
        if (this.rangedWindup <= 0) {
          onSpawnProjectile(this.rangedTargetX, this.rangedTargetY, {
            speed: ranged.projSpeed,
            range: ranged.projRange,
            damage: this.damage,
            style: ranged.style,
          });
          this.attackTimer = ranged.cooldown;
        }
        return;
      }

      const detectR = Math.max(this.detectRange, ranged.range + 1.2);
      if (dist <= ranged.range && dist > 0.01 && hasLineOfSight(map, this.col, this.row, player.col, player.row)) {
        if (this.attackTimer === 0) {
          this.rangedWindup = ranged.windup;
          this.rangedTargetX = dx / dist;
          this.rangedTargetY = dy / dist;
          return;
        }
        // Gently backstep while reloading if the player gets right up close
        if (dist < ranged.minDist) {
          const bx = -dx / dist;
          const by = -dy / dist;
          const nextCol = this.col + bx * this.speed * 0.65 * this.moveFactor * dt;
          const nextRow = this.row + by * this.speed * 0.65 * this.moveFactor * dt;
          let moved = false;
          if (map.isWalkable(Math.round(nextCol), Math.round(this.row))) {
            this.col = nextCol;
            moved = true;
          }
          if (map.isWalkable(Math.round(this.col), Math.round(nextRow))) {
            this.row = nextRow;
            moved = true;
          }
          this.isMoving = moved;
          if (moved) this.walkTimer += dt;
          emitFootsteps();
        }
        return;
      }

      if (dist <= detectR && dist > 0.01) {
        const dirX = dx / dist;
        const dirY = dy / dist;
        const nextCol = this.col + dirX * this.speed * this.moveFactor * dt;
        const nextRow = this.row + dirY * this.speed * this.moveFactor * dt;
        let moved = false;
        if (map.isWalkable(Math.round(nextCol), Math.round(this.row))) {
          this.col = nextCol;
          moved = true;
        }
        if (map.isWalkable(Math.round(this.col), Math.round(nextRow))) {
          this.row = nextRow;
          moved = true;
        }
        this.isMoving = moved;
        if (moved) this.walkTimer += dt;
        emitFootsteps();
      }
      return;
    }

    // Active melee wind-up anticipation: brief visible coil before lunging forward to strike
    if (this.meleeWindup > 0) {
      this.meleeWindup -= dt;
      if (this.meleeWindup <= 0) {
        this.meleeLungeTimer = MELEE_LUNGE_TIME;
        if (dist <= MELEE_RANGE * 1.45) {
          player.takeDamage(this.damage, this.col, this.row);
          onDamageDealt?.(player.col, player.row, this.damage);
          player.applyThorns(this);
        }
        this.attackTimer = ATTACK_COOLDOWN;
      }
      return;
    }

    if (dist <= MELEE_RANGE) {
      if (this.attackTimer === 0) {
        this.meleeWindup = MELEE_WINDUP_TIME;
        const len = dist || 1;
        this.meleeDirX = dx / len;
        this.meleeDirY = dy / len;
      }
      return;
    }

    if (dist <= this.detectRange && dist > 0.01) {
      const dirX = dx / dist;
      const dirY = dy / dist;
      const nextCol = this.col + dirX * this.speed * this.moveFactor * dt;
      const nextRow = this.row + dirY * this.speed * this.moveFactor * dt;
      let moved = false;
      if (map.isWalkable(Math.round(nextCol), Math.round(this.row))) {
        this.col = nextCol;
        moved = true;
      }
      if (map.isWalkable(Math.round(this.col), Math.round(nextRow))) {
        this.row = nextRow;
        moved = true;
      }
      this.isMoving = moved;
      if (moved) this.walkTimer += dt;
      emitFootsteps();
    }
  }

  /** Boss-only AI branch (milestone 4) - entirely separate from the plain melee-chase AI above,
   * not a bolt-on to it. Always aware of the player (the arena is sealed anyway, so there's no
   * "sneak past" case), alternates Ground Slam and Charge in phase 1, adds Volley plus a speed/
   * cooldown buff once health crosses the 50% threshold into phase 2. */
  private updateBoss(
    dt: number,
    player: Player,
    map: TileMap,
    onDamageDealt?: DamageHook,
    onSpawnProjectile?: EnemySpawnProjectileHook,
    onPhaseTransition?: BossPhaseTransitionHook,
  ) {
    if (this.bossPhase === 1 && this.health <= this.maxHealth * BOSS_PHASE2_HP_RATIO) {
      this.bossPhase = 2;
      this.bossStaggerTimer = BOSS_STAGGER_TIME;
      this.bossAttackState = 'none';
      onPhaseTransition?.(this.col, this.row);
    }

    if (this.bossStaggerTimer > 0) {
      this.bossStaggerTimer = Math.max(0, this.bossStaggerTimer - dt);
      this.isMoving = false;
      return;
    }

    const cooldownMult = this.bossPhase === 2 ? BOSS_PHASE2_COOLDOWN_MULT : 1;
    const speedMult = this.bossPhase === 2 ? BOSS_PHASE2_SPEED_MULT : 1;
    this.bossSlamCooldown = Math.max(0, this.bossSlamCooldown - dt);
    this.bossChargeCooldown = Math.max(0, this.bossChargeCooldown - dt);
    this.bossVolleyCooldown = Math.max(0, this.bossVolleyCooldown - dt);

    if (this.bossAttackState !== 'none') {
      // Idle-pose during a telegraph (planted, winding up) - 'charging' overrides this back to
      // true itself, below, since that's the one sub-state that's actually moving.
      this.isMoving = this.bossAttackState === 'charging';
      this.bossAttackElapsed += dt;
      this.resolveBossAttack(dt, player, map, cooldownMult, onDamageDealt, onSpawnProjectile);
      return;
    }

    // Idle/chase - close distance like a normal enemy whenever no attack is currently active.
    const dx = player.col - this.col;
    const dy = player.row - this.row;
    const dist = Math.hypot(dx, dy);
    const isoFaceX = dx - dy;
    if (Math.abs(isoFaceX) > 0.12) this.facingLeft = isoFaceX < 0;
    this.isMoving = false;
    this.bossRepathTimer -= dt;
    if (this.bossRepathTimer <= 0) {
      this.bossRepathTimer = BOSS_REPATH_INTERVAL;
      const path = findShortestPath(
        map,
        { col: Math.round(this.col), row: Math.round(this.row) },
        { col: Math.round(player.col), row: Math.round(player.row) },
      );
      // Too far (or unreachable): wait in place instead of marching across the whole map.
      this.bossPath = path.length > BOSS_MAX_PATH_TILES ? [] : path;
      this.bossPathIdx = 1;
    }
    while (this.bossPathIdx < this.bossPath.length) {
      const wp = this.bossPath[this.bossPathIdx];
      if (Math.hypot(wp.col - this.col, wp.row - this.row) > 0.12) break;
      this.bossPathIdx++;
    }
    const wp = this.bossPath[this.bossPathIdx];
    if (dist > MELEE_RANGE && dist > 0.01 && wp) {
      const wdx = wp.col - this.col;
      const wdy = wp.row - this.row;
      const wlen = Math.hypot(wdx, wdy) || 1;
      const dirX = wdx / wlen;
      const dirY = wdy / wlen;
      const step = Math.min(this.speed * speedMult * this.moveFactor * dt, wlen);
      let moved = false;
      if (map.isWalkable(Math.round(this.col + dirX * step), Math.round(this.row))) {
        this.col += dirX * step;
        moved = true;
      }
      if (map.isWalkable(Math.round(this.col), Math.round(this.row + dirY * step))) {
        this.row += dirY * step;
        moved = true;
      }
      this.isMoving = moved;
      if (moved) this.walkTimer += dt;
    }

    const canSlam = this.bossSlamCooldown === 0;
    const canCharge = this.bossChargeCooldown === 0;
    const canVolley = this.bossPhase === 2 && this.bossVolleyCooldown === 0;

    if (canVolley && this.bossLastAttack !== 'volley' && Math.random() < 0.34) {
      this.startBossAttack('volley', player);
    } else if (canSlam && (this.bossLastAttack !== 'slam' || !canCharge)) {
      this.startBossAttack('slam', player);
    } else if (canCharge) {
      this.startBossAttack('charge', player);
    } else if (canVolley) {
      this.startBossAttack('volley', player);
    }
  }

  /** Locks in the attack's telegraph - for Charge, the direction is captured right now ("the
   * player's position at the moment the telegraph starts", per the spec), not re-aimed later. */
  private startBossAttack(kind: 'slam' | 'charge' | 'volley', player: Player) {
    this.bossLastAttack = kind;
    this.bossAttackElapsed = 0;
    if (kind === 'slam') {
      this.bossAttackState = 'slamTelegraph';
    } else if (kind === 'charge') {
      this.bossAttackState = 'chargeTelegraph';
      const dx = player.col - this.col;
      const dy = player.row - this.row;
      const len = Math.hypot(dx, dy) || 1;
      this.bossChargeDirX = dx / len;
      this.bossChargeDirY = dy / len;
    } else {
      this.bossAttackState = 'volleyTelegraph';
    }
  }

  private resolveBossAttack(
    dt: number,
    player: Player,
    map: TileMap,
    cooldownMult: number,
    onDamageDealt?: DamageHook,
    onSpawnProjectile?: EnemySpawnProjectileHook,
  ) {
    switch (this.bossAttackState) {
      case 'slamTelegraph':
        if (this.bossAttackElapsed >= BOSS_SLAM_TELEGRAPH) {
          const dist = Math.hypot(player.col - this.col, player.row - this.row);
          if (dist <= BOSS_SLAM_RADIUS) {
            player.takeDamage(this.bossSlamDamage, this.col, this.row);
            onDamageDealt?.(player.col, player.row, this.bossSlamDamage);
            player.applyThorns(this);
          }
          this.bossSlamCooldown = BOSS_SLAM_COOLDOWN * cooldownMult;
          this.bossAttackState = 'none';
        }
        break;

      case 'chargeTelegraph':
        if (this.bossAttackElapsed >= BOSS_CHARGE_TELEGRAPH) {
          const resolved = this.resolveChargePath(map);
          this.bossChargeStartCol = this.col;
          this.bossChargeStartRow = this.row;
          this.bossChargeEndCol = resolved.endCol;
          this.bossChargeEndRow = resolved.endRow;
          this.bossChargeDuration = Math.max(0.12, resolved.distance / BOSS_CHARGE_SPEED);
          this.bossAttackState = 'charging';
          this.bossAttackElapsed = 0;
        }
        break;

      case 'charging': {
        const t = Math.min(1, this.bossAttackElapsed / this.bossChargeDuration);
        this.col = this.bossChargeStartCol + (this.bossChargeEndCol - this.bossChargeStartCol) * t;
        this.row = this.bossChargeStartRow + (this.bossChargeEndRow - this.bossChargeStartRow) * t;
        this.isMoving = true;
        this.walkTimer += dt;
        if (t >= 1) {
          const dist = pointToSegmentDistance(
            player.col,
            player.row,
            this.bossChargeStartCol,
            this.bossChargeStartRow,
            this.bossChargeEndCol,
            this.bossChargeEndRow,
          );
          if (dist <= BOSS_CHARGE_HALF_WIDTH) {
            player.takeDamage(this.bossChargeDamage, this.col, this.row);
            onDamageDealt?.(player.col, player.row, this.bossChargeDamage);
            player.applyThorns(this);
          }
          this.bossChargeCooldown = BOSS_CHARGE_COOLDOWN * cooldownMult;
          this.bossAttackState = 'none';
        }
        break;
      }

      case 'volleyTelegraph':
        if (this.bossAttackElapsed >= BOSS_VOLLEY_TELEGRAPH) {
          const dx = player.col - this.col;
          const dy = player.row - this.row;
          const baseAngle = Math.atan2(dy, dx);
          for (let i = 0; i < BOSS_VOLLEY_COUNT; i++) {
            const offset = (i - (BOSS_VOLLEY_COUNT - 1) / 2) * BOSS_VOLLEY_SPREAD;
            const angle = baseAngle + offset;
            onSpawnProjectile?.(Math.cos(angle), Math.sin(angle), {
              speed: BOSS_VOLLEY_SPEED,
              range: BOSS_VOLLEY_RANGE,
              damage: this.bossVolleyDamage,
            });
          }
          this.bossVolleyCooldown = BOSS_VOLLEY_COOLDOWN * cooldownMult;
          this.bossAttackState = 'none';
        }
        break;
    }
  }

  /** Same step-by-step, no-corner-cutting, wall-respecting technique as Player.performDash -
   * walks up to BOSS_CHARGE_LENGTH tiles along the locked-in direction and stops at the last
   * valid tile, so the boss's own Charge travel can't clip through walls either. */
  private resolveChargePath(map: TileMap): { endCol: number; endRow: number; distance: number } {
    const steps = 24;
    let col = this.col;
    let row = this.row;
    let traveled = 0;
    for (let i = 1; i <= steps; i++) {
      const t = (BOSS_CHARGE_LENGTH * i) / steps;
      const testCol = this.col + this.bossChargeDirX * t;
      const testRow = this.row + this.bossChargeDirY * t;
      const targetCol = Math.round(testCol);
      const targetRow = Math.round(testRow);
      if (!map.isWalkable(targetCol, targetRow)) break;

      const prevCol = Math.round(col);
      const prevRow = Math.round(row);
      if (targetCol !== prevCol && targetRow !== prevRow) {
        if (!map.isWalkable(targetCol, prevRow) || !map.isWalkable(prevCol, targetRow)) break;
      }
      col = testCol;
      row = testRow;
      traveled = t;
    }
    return { endCol: col, endRow: row, distance: Math.max(0.5, traveled) };
  }

  /** `silent` (damage over time) skips the white hit-flash. */
  takeDamage(amount: number, fromCol?: number, fromRow?: number, silent = false) {
    const wasAlive = this.isAlive;
    const reduced = this.elite === 'shielded' ? amount * (1 - ELITE_SHIELDED_REDUCTION) : amount;
    this.health = Math.max(0, this.health - reduced);
    if (!silent) this.hitFlashTimer = HIT_FLASH_TIME;
    if (fromCol !== undefined && fromRow !== undefined) {
      const dx = this.col - fromCol;
      const dy = this.row - fromRow;
      const sx = (dx - dy) * ISO_HALF_W;
      const sy = (dx + dy) * ISO_HALF_H;
      const sdist = Math.hypot(sx, sy) || 1;
      this.knockbackX += (sx / sdist) * 12;
      this.knockbackY += (sy / sdist) * 12;
    }
    if (wasAlive && !this.isAlive) SFX.enemyDeath();
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    if (!this.isVisible) return;
    const { x: baseX, y: baseY } = camera.worldToScreen(this.col, this.row);
    const isoClip = ISO_ENEMIES[this.kind];
    const bob = !isoClip && this.isAlive && this.isMoving ? Math.sin(this.walkTimer * 9) * 2 : 0;
    const x = baseX + this.knockbackX;
    const y = baseY + this.knockbackY + bob + GROUND_OFFSET;
    const eliteScale = this.elite ? 1.2 : this.isBoss && !isoClip ? BOSS_RENDER_SCALE_MULT : 1;
    let w: number;
    let h: number;
    if (isoClip) {
      h = isoClip.heightPx * eliteScale;
      w = h;
    } else {
      const native = NATIVE_SIZE[this.kind];
      w = native.w * SPRITE_SCALE * eliteScale;
      h = native.h * SPRITE_SCALE * eliteScale;
    }

    // Distance-synced stride + melee wind-up coil / forward lunge + gentle idle breathing
    const loco = isoClip?.locomotion ?? 'walk';
    const atlas = isoClip?.atlas;
    const atlasReady =
      !!atlas &&
      atlas.idle.image.complete &&
      atlas.idle.image.naturalWidth > 0 &&
      atlas.run.image.complete &&
      atlas.run.image.naturalWidth > 0;

    let runFrameIndex = 0;
    let atlasSheet = atlas?.idle;
    let atlasFrame = 0;
    if (atlasReady && atlas) {
      if (this.isMoving) {
        atlasSheet = atlas.run;
        const strideLen = loco === 'heavy' ? 1.35 : loco === 'hop' ? 1.05 : 1.0;
        const distFrames = Math.floor((this.walkDistance / strideLen) * atlas.run.frames);
        const timeFrames = Math.floor(this.walkTimer * 14);
        atlasFrame = (loco === 'fly' ? timeFrames : distFrames) % atlas.run.frames;
        runFrameIndex = atlasFrame;
      } else {
        atlasSheet = atlas.idle;
        atlasFrame = Math.floor(this.animTimer * 8) % atlas.idle.frames;
      }
    }

    const pickFrame = (): HTMLImageElement => {
      if (this.isMoving) {
        const strideLen = loco === 'heavy' ? 1.15 : loco === 'hop' ? 0.95 : 0.85;
        const distFrames = Math.floor((this.walkDistance / strideLen) * isoClip.run.length);
        const timeFrames = Math.floor(this.walkTimer / isoClip.runCadence);
        runFrameIndex = (loco === 'fly' ? timeFrames : distFrames) % isoClip.run.length;
        return isoClip.run[runFrameIndex];
      }
      return isoClip.idle[Math.floor(this.animTimer / 0.32) % isoClip.idle.length];
    };

    const frameImg = atlasReady ? atlas!.idle.image : pickFrame();

    // Melee anticipation offset & squash-stretch
    let meleeOffX = 0;
    let meleeOffY = 0;
    let squashX = 1;
    let squashY = 1;
    if (this.isAlive) {
      if (this.meleeWindup > 0) {
        const wt = 1 - this.meleeWindup / MELEE_WINDUP_TIME;
        const sf = camera.worldDirToScreen(this.meleeDirX, this.meleeDirY);
        const sl = Math.hypot(sf.x, sf.y) || 1;
        // Coil back slightly & squash before striking
        meleeOffX = -(sf.x / sl) * wt * 6;
        meleeOffY = -(sf.y / sl) * wt * 4;
        squashX = 1 + wt * 0.12;
        squashY = 1 - wt * 0.11;
      } else if (this.meleeLungeTimer > 0) {
        const lt = Math.sin((this.meleeLungeTimer / MELEE_LUNGE_TIME) * Math.PI);
        const sf = camera.worldDirToScreen(this.meleeDirX, this.meleeDirY);
        const sl = Math.hypot(sf.x, sf.y) || 1;
        meleeOffX = (sf.x / sl) * lt * 12;
        meleeOffY = (sf.y / sl) * lt * 8;
        squashX = 1 - lt * 0.08;
        squashY = 1 + lt * 0.1;
      } else if (!this.isMoving && loco !== 'fly') {
        // Gentle idle breathing so standing monsters feel alive
        const br = Math.sin(this.animTimer * 3.6 + this.col * 1.7);
        squashX = 1 - br * 0.018;
        squashY = 1 + br * 0.022;
      }
    }

    // Per-locomotion physical bounce, hover, or scuttle tilt (subtle for 3D atlases that already animate physically)
    let extraY = 0;
    let tiltRad = 0;
    let shadowScale = 1;
    if (this.isAlive) {
      const distPhase = this.walkDistance * Math.PI * 2;
      if (atlasReady) {
        if (loco === 'fly') {
          const hover = Math.sin(this.animTimer * 5.2 + this.col) * 3.0;
          extraY = -5 + hover;
          shadowScale = 0.78 - hover * 0.02;
        } else if (loco === 'hop' && this.isMoving && atlasSheet) {
          const hopP = atlasFrame / atlasSheet.frames;
          const air = hopP > 0.12 && hopP < 0.68 ? Math.sin(((hopP - 0.12) / 0.56) * Math.PI) : 0;
          shadowScale = 1 - air * 0.32;
        } else if (this.isMoving) {
          const st = Math.abs(Math.cos(distPhase));
          shadowScale = 1 - st * 0.1;
        }
      } else if (loco === 'fly') {
        const hover = Math.sin(this.animTimer * 5.2 + this.col) * 4.5;
        extraY = -6 + hover;
        shadowScale = 0.8 - hover * 0.025;
      } else if (loco === 'hop' && this.isMoving) {
        shadowScale = runFrameIndex === 2 ? 0.68 : runFrameIndex === 3 ? 1.18 : 0.95;
      } else if (loco === 'scuttle' && this.isMoving) {
        const sc = Math.sin(distPhase * 2.2);
        tiltRad = sc * 0.085;
        extraY = -Math.abs(sc) * 2.5;
      } else if (loco === 'heavy' && this.isMoving) {
        const st = Math.abs(Math.sin(distPhase * 0.9));
        extraY = -st * 5;
        tiltRad = Math.sin(distPhase * 0.9) * 0.04;
        shadowScale = 1 - st * 0.1;
      } else if (this.isMoving) {
        const st = Math.abs(Math.sin(distPhase * 1.2));
        extraY = -st * 3.5;
        tiltRad = Math.sin(distPhase * 1.2) * 0.05;
        shadowScale = 1 - st * 0.12;
      }
    }

    if (!this.isAlive) {
      const t = this.deathTimer / DEATH_ANIM_TIME;
      const sink = t * 6; // settles a few pixels into the ground as the corpse fades
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.translate(x, y + sink);
      if (!atlasReady && this.facingLeft) ctx.scale(-1, 1);
      ctx.scale(1 + t * 0.4, Math.max(0.15, 1 - t * 0.85));
      if (atlasReady && atlas) {
        const fw = atlas.idle.frameW;
        const fh = atlas.idle.frameH;
        ctx.drawImage(atlas.idle.image, 0, this.dirIndex8 * fh, fw, fh, -w / 2, -h + 6, w, h);
        const sil = getSilhouette(atlas.idle.image, '#585866');
        ctx.globalAlpha = Math.max(0, 1 - t) * Math.min(0.6, t * 0.6);
        ctx.drawImage(sil, 0, this.dirIndex8 * fh, fw, fh, -w / 2, -h + 6, w, h);
      } else {
        const deathImg = getTintedEnemyFrame(isoClip.idle[0], isoClip.tint);
        if (deathImg instanceof HTMLCanvasElement || (deathImg.complete && deathImg.naturalWidth > 0)) {
          ctx.drawImage(deathImg, -w / 2, -h, w, h);
          const sil = getSilhouette(deathImg, '#585866');
          ctx.globalAlpha = Math.max(0, 1 - t) * Math.min(0.6, t * 0.6);
          ctx.drawImage(sil, -w / 2, -h, w, h);
        }
      }
      ctx.restore();
      return;
    }

    if (this.isBoss) this.renderBossTelegraph(ctx, baseX, baseY, h);

    // Subtle ground contact shadow anchors monsters onto the sunlit isometric ground
    ctx.save();
    ctx.fillStyle = 'rgba(10, 20, 12, 0.34)';
    ctx.beginPath();
    const shadowR = (this.isBoss ? 44 : this.kind === 'slime' ? 19 : 20 * eliteScale) * shadowScale;
    ctx.ellipse(baseX + this.knockbackX, baseY + this.knockbackY + GROUND_OFFSET - 1, shadowR, shadowR * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const volleyFlash =
      this.isBoss && this.bossAttackState === 'volleyTelegraph'
        ? 0.35 + 0.35 * Math.sin(this.bossAttackElapsed * 25)
        : 0;

    const drawImg = atlasReady && atlasSheet ? atlasSheet.image : getTintedEnemyFrame(frameImg, isoClip.tint);
    const drawReady = drawImg instanceof HTMLCanvasElement || (drawImg.complete && drawImg.naturalWidth > 0);
    ctx.save();
    ctx.translate(x + meleeOffX, y + meleeOffY + extraY);
    if (!atlasReady && this.facingLeft) ctx.scale(-1, 1);
    if (tiltRad !== 0) ctx.rotate(tiltRad);
    if (squashX !== 1 || squashY !== 1) ctx.scale(squashX, squashY);
    if (atlasReady && atlasSheet) {
      const sx = atlasFrame * atlasSheet.frameW;
      const sy = this.dirIndex8 * atlasSheet.frameH;
      const footBias = this.isBoss ? 12 : 6;
      if (this.elite && drawReady) {
        const sil = getSilhouette(atlasSheet.image, ELITE_COLOR[this.elite]);
        const pulse = 0.5 + 0.5 * Math.sin(this.animTimer * 2.4);
        const r = 1.5 + pulse * 1.0;
        ctx.globalAlpha = 0.55 + pulse * 0.4;
        for (const [odx, ody] of OUTLINE_DIRS) {
          ctx.drawImage(sil, sx, sy, atlasSheet.frameW, atlasSheet.frameH, -w / 2 + odx * r, -h + footBias + ody * r, w, h);
        }
        ctx.globalAlpha = 1;
      }
      if (drawReady) {
        ctx.drawImage(atlasSheet.image, sx, sy, atlasSheet.frameW, atlasSheet.frameH, -w / 2, -h + footBias, w, h);
      }
    } else {
      if (this.elite && drawReady) {
        const sil = getSilhouette(drawImg, ELITE_COLOR[this.elite]);
        const pulse = 0.5 + 0.5 * Math.sin(this.animTimer * 2.4);
        const r = 1.5 + pulse * 1.0;
        ctx.globalAlpha = 0.55 + pulse * 0.4;
        for (const [dx, dy] of OUTLINE_DIRS) ctx.drawImage(sil, -w / 2 + dx * r, -h + dy * r, w, h);
        ctx.globalAlpha = 1;
      }
      if (drawReady) {
        ctx.drawImage(drawImg, -w / 2, -h, w, h);
      }
    }
    const drawOverlayTint = (color: string, alpha: number) => {
      if (!drawReady || alpha <= 0.01) return;
      const sil = getSilhouette(drawImg, color);
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha);
      if (atlasReady && atlasSheet) {
        const sx = atlasFrame * atlasSheet.frameW;
        const sy = this.dirIndex8 * atlasSheet.frameH;
        const footBias = this.isBoss ? 12 : 6;
        ctx.drawImage(sil, sx, sy, atlasSheet.frameW, atlasSheet.frameH, -w / 2, -h + footBias, w, h);
      } else {
        ctx.drawImage(sil, -w / 2, -h, w, h);
      }
      ctx.restore();
    };
    if (this.hitFlashTimer > 0 || volleyFlash > 0) {
      const alpha = Math.max((this.hitFlashTimer / HIT_FLASH_TIME) * 0.78, volleyFlash);
      drawOverlayTint('#ffffff', alpha);
    }
    if (this.slowTimer > 0) drawOverlayTint('#5a96ff', 0.3);
    if (this.bleed) drawOverlayTint('#d21e28', 0.2 + 0.12 * Math.sin(this.animTimer * 8));
    if (this.stunTimer > 0) drawOverlayTint('#fff078', 0.24);
    ctx.restore();

    // Crisp aiming glint / charging orb above ranged monsters during their pre-shot windup
    const rangedSpec = RANGED_SPECS[this.kind];
    if (rangedSpec && this.rangedWindup > 0) {
      const progress = 1 - this.rangedWindup / rangedSpec.windup;
      const gx = x + (this.facingLeft ? -14 : 14);
      const gy = y + extraY - h * 0.58;
      const r = 4 + progress * 9;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rangedSpec.telegraphColor;
      ctx.globalAlpha = 0.45 + progress * 0.5;
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(gx, gy - r * 1.4);
      ctx.lineTo(gx + r * 0.3, gy - r * 0.3);
      ctx.lineTo(gx + r * 1.4, gy);
      ctx.lineTo(gx + r * 0.3, gy + r * 0.3);
      ctx.lineTo(gx, gy + r * 1.4);
      ctx.lineTo(gx - r * 0.3, gy + r * 0.3);
      ctx.lineTo(gx - r * 1.4, gy);
      ctx.lineTo(gx - r * 0.3, gy - r * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (this.stunTimer > 0) {
      ctx.save();
      ctx.fillStyle = '#ffe45c';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const ang = this.animTimer * 6 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * 14, y - h + 2 + Math.sin(ang) * 5, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.elite) {
      ctx.save();
      const color = ELITE_COLOR[this.elite];
      const name = ENEMY_DISPLAY_NAME[this.kind];
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const title = `${ELITE_LABEL[this.elite]} ${name}`;
      const plateW = ctx.measureText(title).width + 10;
      ctx.fillStyle = 'rgba(8,5,14,0.75)';
      ctx.fillRect(x - plateW / 2, y - h - 29, plateW, 15);
      ctx.fillStyle = color;
      ctx.fillText(title, x, y - h - 18);
      ctx.restore();
    }

    if (this.isBoss) {
      ctx.save();
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff6b35';
      const label = this.kind === 'boss_demon' ? 'Demon Lord' : 'Rotten Colossus';
      ctx.fillText(`${label} - Phase ${this.bossPhase}`, x, y - h - 22);
      ctx.restore();
    }

    drawHealthBar(ctx, x, y - h - 8, this.health / this.maxHealth, this.isBoss ? 60 : 30, this.isBoss ? 6 : 4);
  }

  /** Draws the active boss attack's telegraph, if any - a red expanding ring for Ground Slam
   * (same drawTelegraphRing helper Player's ability cast ring uses) and a flashing highlighted
   * lane along the locked-in Charge direction. Volley's own telegraph (a body flash) is handled
   * inline in render() instead, since it reuses the hit-flash composite directly on the sprite. */
  private renderBossTelegraph(ctx: CanvasRenderingContext2D, x: number, y: number, _h: number) {
    if (this.bossAttackState === 'slamTelegraph') {
      const t = Math.min(1, this.bossAttackElapsed / BOSS_SLAM_TELEGRAPH);
      const radiusPx = t * BOSS_SLAM_RADIUS * ISO_HALF_W * Math.SQRT2;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.5);
      drawTelegraphRing(ctx, 0, 0, radiusPx, `rgba(255,60,60,${0.35 + t * 0.55})`, 4);
      ctx.restore();
    } else if (this.bossAttackState === 'chargeTelegraph') {
      const flash = 0.35 + 0.35 * Math.sin(this.bossAttackElapsed * 30);
      const sx = (this.bossChargeDirX - this.bossChargeDirY) * ISO_HALF_W;
      const sy = (this.bossChargeDirX + this.bossChargeDirY) * ISO_HALF_H;
      const stepLen = Math.hypot(sx, sy) || TILE_SIZE;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(sy, sx));
      ctx.fillStyle = `rgba(255,210,80,${Math.max(0.2, flash)})`;
      ctx.fillRect(0, -TILE_SIZE * BOSS_CHARGE_HALF_WIDTH * 0.7, BOSS_CHARGE_LENGTH * stepLen, TILE_SIZE * BOSS_CHARGE_HALF_WIDTH * 1.4);
      ctx.restore();
    }
  }
}
