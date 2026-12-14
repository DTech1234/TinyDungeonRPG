import type { Camera } from '../core/Camera';
import { Sprites } from '../core/Sprites';
import type { Enemy } from './Enemy';

const SPRITE_SIZE = 20;
const HIT_RADIUS = 0.55;

export type DamageHook = (col: number, row: number, amount: number, isCrit?: boolean) => void;

/** A player-cast bolt (Fireball, Power Shot, Piercing Shot) - travels in a straight line,
 * damages the first `pierce + 1` enemies it touches, then expires at its range or on impact. */
export class Projectile {
  col: number;
  row: number;
  private dirX: number;
  private dirY: number;
  private speed: number;
  private traveled = 0;
  private range: number;
  private damage: number;
  private isCrit: boolean;
  private pierceLeft: number;
  private hitEnemies = new Set<Enemy>();
  dead = false;

  constructor(
    col: number,
    row: number,
    dirX: number,
    dirY: number,
    opts: { speed: number; range: number; damage: number; isCrit: boolean; pierce: number },
  ) {
    this.col = col;
    this.row = row;
    const len = Math.hypot(dirX, dirY) || 1;
    this.dirX = dirX / len;
    this.dirY = dirY / len;
    this.speed = opts.speed;
    this.range = opts.range;
    this.damage = opts.damage;
    this.isCrit = opts.isCrit;
    this.pierceLeft = opts.pierce;
  }

  update(dt: number, enemies: Enemy[], onHit?: DamageHook) {
    const step = this.speed * dt;
    this.col += this.dirX * step;
    this.row += this.dirY * step;
    this.traveled += step;
    if (this.traveled >= this.range) {
      this.dead = true;
      return;
    }

    for (const enemy of enemies) {
      if (!enemy.isAlive || this.hitEnemies.has(enemy)) continue;
      const dist = Math.hypot(enemy.col - this.col, enemy.row - this.row);
      if (dist <= HIT_RADIUS) {
        enemy.takeDamage(this.damage, this.col, this.row);
        onHit?.(enemy.col, enemy.row, this.damage, this.isCrit);
        this.hitEnemies.add(enemy);
        if (this.pierceLeft <= 0) {
          this.dead = true;
          return;
        }
        this.pierceLeft--;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const sd = camera.worldDirToScreen(this.dirX, this.dirY);
    ctx.save();
    ctx.translate(x, y - 16);
    ctx.rotate(Math.atan2(sd.y, sd.x) + Math.PI / 4);
    ctx.drawImage(Sprites.arrow, -SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
    ctx.restore();
  }
}
