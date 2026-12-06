import type { Camera } from '../core/Camera';
import { Sprites } from '../core/Sprites';
import type { Player } from './Player';

const SPRITE_SIZE = 20;
const HIT_RADIUS = 0.55;

export type PlayerDamageHook = (col: number, row: number, amount: number) => void;

/** A boss-fired bolt (Phase 2's Volley attack, milestone 4) - straight line, damages the player
 * once on contact then expires. Mirrors Projectile (the player-fired equivalent) but targets the
 * player instead of the enemy list, which is why it's a separate small class rather than a
 * union-typed variant of Projectile. */
export class EnemyProjectile {
  col: number;
  row: number;
  private dirX: number;
  private dirY: number;
  private speed: number;
  private traveled = 0;
  private range: number;
  private damage: number;
  private hasHit = false;
  dead = false;

  constructor(
    col: number,
    row: number,
    dirX: number,
    dirY: number,
    opts: { speed: number; range: number; damage: number },
  ) {
    this.col = col;
    this.row = row;
    const len = Math.hypot(dirX, dirY) || 1;
    this.dirX = dirX / len;
    this.dirY = dirY / len;
    this.speed = opts.speed;
    this.range = opts.range;
    this.damage = opts.damage;
  }

  update(dt: number, player: Player, onHit?: PlayerDamageHook) {
    const step = this.speed * dt;
    this.col += this.dirX * step;
    this.row += this.dirY * step;
    this.traveled += step;
    if (this.traveled >= this.range) {
      this.dead = true;
      return;
    }
    if (this.hasHit || !player.isAlive) return;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (dist <= HIT_RADIUS) {
      player.takeDamage(this.damage, this.col, this.row);
      onHit?.(player.col, player.row, this.damage);
      this.hasHit = true;
      this.dead = true;
    }
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(this.dirY, this.dirX) + Math.PI / 4);
    ctx.drawImage(Sprites.arrow, -SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
    // Red tint distinguishes a boss bolt from the player's own arrow sprite - same
    // composite-fill tint technique used throughout (hit-flash, Elite rings, etc).
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,60,60,0.65)';
    ctx.fillRect(-SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
    ctx.restore();
  }
}
