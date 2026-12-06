import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { PropTiles } from '../core/Sprites';
import { TILE_SIZE } from '../core/Grid';
import { damageMult } from '../world/Encounters';

/** Slower-than-default frame time (vs. AnimationClip's 0.13s default) - a 1.6s full cycle,
 * deliberately slow enough for a careful player to read the telegraph and time a crossing.
 * f0 (flat) / f1 (tiny rising tip) = safe, f2 (risen) / f3 (fully extended) = armed - see
 * CREDITS.txt's Milestone 3 correction: f3 is the TALLEST frame of the cycle, not a partial
 * retraction: the loop just resets hard from f3 back to f0. */
const FRAME_TIME = 0.4;
const FRAMES = [PropTiles.spikeF0, PropTiles.spikeF1, PropTiles.spikeF2, PropTiles.spikeF3];
const FIRST_ARMED_FRAME = 2;
const CONTACT_RANGE = 0.55;

export type TrapDamageHook = (col: number, row: number, amount: number) => void;

/** Reuses the existing enemy damage-scale curve rather than inventing a new one (Part 4 of the
 * level-dressing spec, curve updated to compounding by the wayfinding/balance milestone):
 * depth 1 -> 6, depth 5 -> 11, depth 10 -> 25. */
export function trapDamage(depth: number): number {
  return Math.max(1, Math.round(6 * damageMult(depth)));
}

export class Trap {
  col: number;
  row: number;
  private readonly damage: number;
  private animTimer = 0;
  private lastFrameIndex = 0;
  /** Resets the instant the cycle rolls over from f3 back to f0 (same pattern as
   * Chest.opened) - guarantees one hit per armed window, not continuous per-frame damage
   * while the player stands on it through the whole 0.8s armed window. */
  private hasDamagedThisWindow = false;

  constructor(col: number, row: number, depth: number) {
    this.col = col;
    this.row = row;
    this.damage = trapDamage(depth);
  }

  /** Call every frame; fires onDamage the instant it lands a hit (once per armed window). */
  update(dt: number, player: Player, onDamage?: TrapDamageHook) {
    this.animTimer += dt;
    const index = Math.floor(this.animTimer / FRAME_TIME) % FRAMES.length;
    if (index < this.lastFrameIndex) this.hasDamagedThisWindow = false; // cycle rolled f3 -> f0
    this.lastFrameIndex = index;

    if (index < FIRST_ARMED_FRAME || this.hasDamagedThisWindow || !player.isAlive) return;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (dist > CONTACT_RANGE) return;
    player.takeDamage(this.damage, this.col, this.row);
    onDamage?.(this.col, this.row, this.damage);
    this.hasDamagedThisWindow = true;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const index = Math.floor(this.animTimer / FRAME_TIME) % FRAMES.length;
    const sprite = FRAMES[index];
    if (!sprite.complete || sprite.naturalWidth === 0) return;
    ctx.drawImage(sprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
  }
}
