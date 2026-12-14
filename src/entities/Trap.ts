import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { drawPropStripFrame, IsoProps } from '../core/IsoSprites';
import { ISO_HALF_H, ISO_TILE_W } from '../core/Grid';
import { SFX } from '../core/Audio';
import { damageMult } from '../world/Encounters';

/** Full 1.6s mechanical cycle across 12 crisp 3D frames:
 * f0..f2 safe retracted, f3..f5 telegraph peek+rattle, f6..f9 ARMED snapped up, f10..f11 retracting. */
const CYCLE_TIME = 1.6;
const FRAME_COUNT = IsoProps.trap3d.frames;
const FRAME_TIME = CYCLE_TIME / FRAME_COUNT;
const FIRST_ARMED_FRAME = 6;
const LAST_ARMED_FRAME = 9;
const CONTACT_RANGE = 0.55;
const TRAP_W = ISO_TILE_W * 0.84;
const TRAP_3D_SIZE = 94;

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
  /** Resets the instant the cycle leaves the armed window - guarantees one hit per armed window,
   * not continuous per-frame damage while the player stands on it. */
  private hasDamagedThisWindow = false;

  constructor(col: number, row: number, depth: number) {
    this.col = col;
    this.row = row;
    this.damage = trapDamage(depth);
  }

  /** Call every frame; fires onDamage the instant it lands a hit (once per armed window). */
  update(dt: number, player: Player, onDamage?: TrapDamageHook) {
    this.animTimer += dt;
    const index = Math.floor(this.animTimer / FRAME_TIME) % FRAME_COUNT;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (index === FIRST_ARMED_FRAME && this.lastFrameIndex < FIRST_ARMED_FRAME && dist < 6.5) {
      SFX.trapSnap();
    }
    if (index < FIRST_ARMED_FRAME && this.lastFrameIndex >= FIRST_ARMED_FRAME) {
      this.hasDamagedThisWindow = false;
    }
    this.lastFrameIndex = index;

    if (index < FIRST_ARMED_FRAME || index > LAST_ARMED_FRAME || this.hasDamagedThisWindow || !player.isAlive) {
      return;
    }
    if (dist > CONTACT_RANGE) return;
    player.takeDamage(this.damage, this.col, this.row);
    onDamage?.(this.col, this.row, this.damage);
    this.hasDamagedThisWindow = true;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const index = Math.floor(this.animTimer / FRAME_TIME) % FRAME_COUNT;

    const drew3d = drawPropStripFrame(
      ctx,
      IsoProps.trap3d,
      index,
      x - TRAP_3D_SIZE / 2,
      y + ISO_HALF_H * 0.92 - TRAP_3D_SIZE * 0.72,
      TRAP_3D_SIZE,
      TRAP_3D_SIZE,
    );
    if (drew3d) return;

    const fallbackIdx = Math.min(IsoProps.spikes.length - 1, Math.floor((index / FRAME_COUNT) * IsoProps.spikes.length));
    const sprite = IsoProps.spikes[fallbackIdx];
    if (!sprite.complete || sprite.naturalWidth === 0) return;
    const h = (sprite.naturalHeight / sprite.naturalWidth) * TRAP_W;
    ctx.drawImage(sprite, x - TRAP_W / 2, y + ISO_HALF_H * 0.85 - h, TRAP_W, h);
  }
}
