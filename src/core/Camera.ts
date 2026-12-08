import { TILE_SIZE } from './Grid';

/** Largest shake offset in CSS pixels, however many shakes overlap. */
const SHAKE_MAX = 6;
/** "Shake fatigue": every shake adds its magnitude here, and it drains at this rate per second.
 * New shakes are scaled down by how much fatigue has built up, so rapid repeated hits (very
 * high attack speed) settle into a light rumble instead of constant violent jitter. */
const SHAKE_FATIGUE_DECAY = 12;
const SHAKE_FATIGUE_SOFTNESS = 6;

export class Camera {
  x = 0;
  y = 0;
  zoom = 1;

  private shakeTime = 0;
  private shakeMag = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private shakeFatigue = 0;

  constructor(private canvas: HTMLCanvasElement) {}

  follow(col: number, row: number, lerp = 0.15) {
    this.x += (col - this.x) * lerp;
    this.y += (row - this.y) * lerp;
  }

  /** Impact feedback - call on hits, crits, taking damage. Call updateShake(dt) once per frame. */
  shake(magnitude: number, duration: number) {
    const damped = Math.min(SHAKE_MAX, magnitude / (1 + this.shakeFatigue / SHAKE_FATIGUE_SOFTNESS));
    this.shakeFatigue += magnitude;
    this.shakeMag = Math.max(this.shakeMag, damped);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  updateShake(dt: number) {
    this.shakeFatigue = Math.max(0, this.shakeFatigue - SHAKE_FATIGUE_DECAY * dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.shakeOffsetX = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeOffsetY = (Math.random() * 2 - 1) * this.shakeMag;
      if (this.shakeTime === 0) this.shakeMag = 0;
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }
  }

  /** Call before drawing world-space content (tiles, entities). Pair with endFrame(). */
  beginFrame(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(
      this.canvas.clientWidth / 2 + this.shakeOffsetX,
      this.canvas.clientHeight / 2 + this.shakeOffsetY,
    );
    ctx.scale(this.zoom, this.zoom);
  }

  endFrame(ctx: CanvasRenderingContext2D) {
    ctx.restore();
  }

  /** World grid position relative to the camera center, in screen pixels. */
  worldToScreen(col: number, row: number): { x: number; y: number } {
    return {
      x: (col - this.x) * TILE_SIZE,
      y: (row - this.y) * TILE_SIZE,
    };
  }

  /** Inverse of worldToScreen - converts a canvas-local (CSS pixel) click position, as
   * reported by a pointer event relative to the canvas's bounding rect, into world tile
   * coordinates. Used for click-to-move/attack targeting. */
  screenToWorld(x: number, y: number): { col: number; row: number } {
    const localX = x - this.canvas.clientWidth / 2 - this.shakeOffsetX;
    const localY = y - this.canvas.clientHeight / 2 - this.shakeOffsetY;
    return {
      col: localX / this.zoom / TILE_SIZE + this.x,
      row: localY / this.zoom / TILE_SIZE + this.y,
    };
  }
}
