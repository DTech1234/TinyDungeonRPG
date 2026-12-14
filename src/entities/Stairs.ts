import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { BIOME_SPRITES, IsoPlains, IsoProps } from '../core/IsoSprites';
import { biomeForDepth, type BiomeId } from '../world/Biomes';

const STAIRS_W = 94;
const GATE_W = 108;
const SIGN_W = 68;
const TRIGGER_RANGE = 0.85;

/** A forward-to-next-zone archway/road exit (East edge on open-world zones, stairs in dungeons).
 * Also supports 'back' mode for the West return road back to the previous depth! */
export class Stairs {
  col: number;
  row: number;
  readonly biome: BiomeId;
  readonly direction: 'forward' | 'back';
  readonly targetDepth: number;

  constructor(
    col: number,
    row: number,
    depth = 1,
    direction: 'forward' | 'back' = 'forward',
  ) {
    this.col = col;
    this.row = row;
    this.biome = biomeForDepth(depth).id;
    this.direction = direction;
    this.targetDepth = direction === 'forward' ? depth + 1 : Math.max(1, depth - 1);
  }

  /** Boss zones: a closed iron gate blocks the forward exit until the boss dies. */
  locked = false;

  isPlayerOnIt(player: Player): boolean {
    return Math.hypot(player.col - this.col, player.row - this.row) <= TRIGGER_RANGE;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 360);

    if (this.direction === 'back') {
      // Soft cool azure return-road glow + Crossroads Signpost so backtracking is unmistakable
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createRadialGradient(x, y + 4, 4, x, y + 4, 44);
      grad.addColorStop(0, `rgba(120, 210, 255, ${0.26 + pulse * 0.12})`);
      grad.addColorStop(1, 'rgba(90, 175, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y + 4, 44, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const sign = IsoPlains.signpost;
      if (sign.complete && sign.naturalWidth > 0) {
        const sh = (sign.naturalHeight / sign.naturalWidth) * SIGN_W;
        ctx.drawImage(sign, x - SIGN_W / 2, y + 18 - sh, SIGN_W, sh);
      }

      ctx.save();
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = `← Back to Zone ${this.targetDepth}`;
      const lw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(10, 16, 28, 0.78)';
      ctx.fillRect(x - lw / 2, y - 62, lw, 16);
      ctx.strokeStyle = '#7cd4ff';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - lw / 2 + 0.5, y - 61.5, lw - 1, 15);
      ctx.fillStyle = '#cbeeff';
      ctx.fillText(label, x, y - 50);
      ctx.restore();
      return;
    }

    const cfg = biomeForDepth(this.targetDepth - 1);
    const sprite = BIOME_SPRITES[this.biome].stairs;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(x, y + 4, 4, x, y + 4, 54);
    grad.addColorStop(0, `rgba(${cfg.portalGlowRgb}, ${this.locked ? 0.14 : 0.36 + pulse * 0.16})`);
    grad.addColorStop(1, `rgba(${cfg.portalGlowRgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 54, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (sprite.complete && sprite.naturalWidth > 0) {
      const h = (sprite.naturalHeight / sprite.naturalWidth) * STAIRS_W;
      ctx.drawImage(sprite, x - STAIRS_W / 2, y + 22 - h, STAIRS_W, h);
    }

    if (this.locked) {
      const gate = IsoProps.gateClosed;
      if (gate.complete && gate.naturalWidth > 0) {
        const gh = (gate.naturalHeight / gate.naturalWidth) * GATE_W;
        ctx.drawImage(gate, x - GATE_W / 2, y + 26 - gh, GATE_W, gh);
      }
    } else {
      ctx.save();
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const nextBiome = biomeForDepth(this.targetDepth);
      const label = `Zone ${this.targetDepth}: ${nextBiome.name} →`;
      const lw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(14, 12, 20, 0.78)';
      ctx.fillRect(x - lw / 2, y - 78, lw, 16);
      ctx.strokeStyle = '#ffd56b';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - lw / 2 + 0.5, y - 77.5, lw - 1, 15);
      ctx.fillStyle = '#fff0b3';
      ctx.fillText(label, x, y - 66);
      ctx.restore();
    }
  }
}
