import { Entity } from './Entity';
import type { TileMap } from '../world/TileMap';
import type { Player } from './Player';
import type { Camera } from '../core/Camera';
import { drawHealthBar } from '../core/renderUtils';
import { Sprites } from '../core/Sprites';
import { ENEMY_ANIM } from '../core/Animation';
import { SFX } from '../core/Audio';
import type { DamageHook } from './Player';

const DETECT_RANGE = 4;
const MELEE_RANGE = 1.0;
export const BASE_ENEMY_SPEED = 1.6;
const ATTACK_COOLDOWN = 1.0;
const DEATH_ANIM_TIME = 0.35;
const HIT_FLASH_TIME = 0.15;
const GROUND_OFFSET = 10; // how far below the tile-center point a character's feet sit

export type EnemyKind = 'slime' | 'goblin' | 'demon' | 'bat' | 'spider' | 'ghost' | 'wizard' | 'knight';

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

export const ELITE_TINT: Record<EliteAffix, string> = {
  shielded: 'rgba(90,160,255,0.55)',
  enraged: 'rgba(255,70,70,0.55)',
  volatile: 'rgba(255,160,50,0.55)',
};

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
  demon: { w: 16, h: 16 },
  bat: { w: 16, h: 16 },
  spider: { w: 16, h: 23 },
  ghost: { w: 16, h: 23 },
  wizard: { w: 16, h: 23 },
  knight: { w: 32, h: 36 },
};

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
  private hitFlashTimer = 0;
  private deathTimer = 0;
  private walkTimer = 0;
  /** Always advancing (unlike walkTimer, which freezes while idle) so idle animations keep
   * playing their breathe-loop even while the enemy stands still. */
  private animTimer = 0;
  private isMoving = false;
  private speed: number;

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
  }

  /** True for a Volatile elite that just died - GameplayScene checks this once (it's only
   * meaningful the instant isAlive flips false) to trigger its death-burst AoE. */
  get isVolatile(): boolean {
    return this.elite === 'volatile';
  }

  get isAlive() {
    return this.health > 0;
  }

  /** True while the death-fade animation is still playing, so a corpse keeps rendering briefly. */
  get isVisible() {
    return this.isAlive || this.deathTimer < DEATH_ANIM_TIME;
  }

  update(dt: number, player: Player, map: TileMap, onDamageDealt?: DamageHook) {
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.animTimer += dt;
    const kbDecay = Math.max(0, 1 - dt * 10);
    this.knockbackX *= kbDecay;
    this.knockbackY *= kbDecay;

    if (!this.isAlive) {
      this.deathTimer = Math.min(DEATH_ANIM_TIME, this.deathTimer + dt);
      return;
    }
    if (!player.isAlive) return;

    const dx = player.col - this.col;
    const dy = player.row - this.row;
    const dist = Math.hypot(dx, dy);

    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.isMoving = false;

    if (dist <= MELEE_RANGE) {
      if (this.attackTimer === 0) {
        player.takeDamage(this.damage, this.col, this.row);
        onDamageDealt?.(player.col, player.row, this.damage);
        player.applyThorns(this);
        this.attackTimer = ATTACK_COOLDOWN;
      }
      return;
    }

    if (dist <= DETECT_RANGE && dist > 0.01) {
      const dirX = dx / dist;
      const dirY = dy / dist;
      const nextCol = this.col + dirX * this.speed * dt;
      const nextRow = this.row + dirY * this.speed * dt;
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
    }
  }

  takeDamage(amount: number, fromCol?: number, fromRow?: number) {
    const wasAlive = this.isAlive;
    const reduced = this.elite === 'shielded' ? amount * (1 - ELITE_SHIELDED_REDUCTION) : amount;
    this.health = Math.max(0, this.health - reduced);
    this.hitFlashTimer = HIT_FLASH_TIME;
    if (fromCol !== undefined && fromRow !== undefined) {
      const dx = this.col - fromCol;
      const dy = this.row - fromRow;
      const dist = Math.hypot(dx, dy) || 1;
      this.knockbackX += (dx / dist) * 12;
      this.knockbackY += (dy / dist) * 12;
    }
    if (wasAlive && !this.isAlive) SFX.enemyDeath();
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    if (!this.isVisible) return;
    const { x: baseX, y: baseY } = camera.worldToScreen(this.col, this.row);
    const bob = this.isAlive && this.isMoving ? Math.sin(this.walkTimer * 9) * 2 : 0;
    const x = baseX + this.knockbackX;
    const y = baseY + this.knockbackY + bob + GROUND_OFFSET;

    const native = NATIVE_SIZE[this.kind];
    const eliteScale = this.elite ? 1.2 : 1;
    const w = native.w * SPRITE_SCALE * eliteScale;
    const h = native.h * SPRITE_SCALE * eliteScale;

    if (!this.isAlive) {
      const t = this.deathTimer / DEATH_ANIM_TIME;
      const sink = t * 6; // settles a few pixels into the ground as the corpse fades
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.translate(x, y + sink);
      ctx.scale(1 + t * 0.4, Math.max(0.15, 1 - t * 0.85));
      ctx.drawImage(Sprites[this.kind], -w / 2, -h, w, h);
      // Desaturate toward gray as the death animation plays, same composite-fill technique
      // as the hit-flash/elite tint below (cheaper than ctx.filter and keeps things at 60fps).
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(128,128,128,${Math.min(0.85, t * 0.85)})`;
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.restore();
      return;
    }

    if (this.elite) {
      ctx.save();
      ctx.strokeStyle = ELITE_TINT[this.elite];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - h / 2, Math.max(w, h) / 2 + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const anim = ENEMY_ANIM[this.kind];
    const frameImg = (this.isMoving ? anim.run : anim.idle).frameAt(this.animTimer);

    ctx.save();
    ctx.translate(x, y);
    ctx.drawImage(frameImg, -w / 2, -h, w, h);
    if (this.elite) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = ELITE_TINT[this.elite];
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.hitFlashTimer > 0) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(255,255,255,${(this.hitFlashTimer / HIT_FLASH_TIME) * 0.75})`;
      ctx.fillRect(-w / 2, -h, w, h);
    }
    ctx.restore();

    if (this.elite) {
      ctx.save();
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ELITE_TINT[this.elite].replace('0.55', '1');
      ctx.fillText(ELITE_LABEL[this.elite], x, y - h - 20);
      ctx.restore();
    }

    drawHealthBar(ctx, x, y - h - 8, this.health / this.maxHealth, 30, 4);
  }
}
