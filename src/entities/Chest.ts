import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { drawPropStripFrame, IsoProps } from '../core/IsoSprites';
import type { PickupKind } from './Pickup';

const CHEST_W = 58;
const CHEST_3D_SIZE = 74;
const OPEN_RANGE = 1.2;
const OPEN_ANIM_DURATION = 0.46;

export class Chest {
  col: number;
  row: number;
  loot: PickupKind;
  opened = false;
  private openAnim = 0;

  constructor(col: number, row: number, loot: PickupKind) {
    this.col = col;
    this.row = row;
    this.loot = loot;
  }

  update(dt: number) {
    if (this.opened && this.openAnim < 1) {
      this.openAnim = Math.min(1, this.openAnim + dt / OPEN_ANIM_DURATION);
    }
  }

  /** Call every frame; returns the loot kind the instant it opens, null otherwise. */
  tryOpen(player: Player): PickupKind | null {
    if (this.opened) return null;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (dist > OPEN_RANGE) return null;
    this.opened = true;
    this.openAnim = 0.01;
    return this.loot;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);

    ctx.save();
    ctx.fillStyle = 'rgba(10, 20, 12, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x, y + 11, 25, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const strip = IsoProps.chest3d;
    const frame = !this.opened
      ? 0
      : this.openAnim >= 1
        ? strip.frames - 1
        : Math.min(strip.frames - 1, Math.floor(this.openAnim * strip.frames));

    const drew3d = drawPropStripFrame(
      ctx,
      strip,
      frame,
      x - CHEST_3D_SIZE / 2,
      y + 20 - CHEST_3D_SIZE,
      CHEST_3D_SIZE,
      CHEST_3D_SIZE,
    );

    if (!drew3d) {
      const sprite = this.opened ? IsoProps.chestOpen : IsoProps.chestClosed;
      if (!sprite.complete || sprite.naturalWidth === 0) return;
      const h = (sprite.naturalHeight / sprite.naturalWidth) * CHEST_W;
      ctx.drawImage(sprite, x - CHEST_W / 2, y + 16 - h, CHEST_W, h);
    }

    // Subtle idle treasure glint while closed, or radiant burst flash while opening
    if (!this.opened) {
      const cycle = ((performance.now() / 1000) * 0.75 + this.col * 0.37 + this.row * 0.61) % 2.4;
      if (cycle < 0.45) {
        const g = Math.sin((cycle / 0.45) * Math.PI);
        const gx = x + 6;
        const gy = y - 16;
        const r = 6.5 * g;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255, 244, 175, ${0.9 * g})`;
        ctx.beginPath();
        ctx.moveTo(gx, gy - r);
        ctx.lineTo(gx + r * 0.28, gy - r * 0.28);
        ctx.lineTo(gx + r, gy);
        ctx.lineTo(gx + r * 0.28, gy + r * 0.28);
        ctx.lineTo(gx, gy + r);
        ctx.lineTo(gx - r * 0.28, gy + r * 0.28);
        ctx.lineTo(gx - r, gy);
        ctx.lineTo(gx - r * 0.28, gy - r * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (this.openAnim > 0.12 && this.openAnim < 0.85) {
      const f = Math.sin(((this.openAnim - 0.12) / 0.73) * Math.PI);
      const rad = 18 + f * 22;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createRadialGradient(x, y - 10, 2, x, y - 10, rad);
      grad.addColorStop(0, `rgba(255, 248, 195, ${0.75 * f})`);
      grad.addColorStop(0.55, `rgba(255, 205, 85, ${0.35 * f})`);
      grad.addColorStop(1, 'rgba(255, 190, 60, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y - 10, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
