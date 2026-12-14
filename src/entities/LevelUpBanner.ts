import type { Camera } from '../core/Camera';

const LIFETIME = 1.4; // seconds
const POP_IN_TIME = 0.3;
const FADE_START = 0.75;

export class LevelUpBanner {
  col: number;
  row: number;
  private age = 0;

  constructor(col: number, row: number) {
    this.col = col;
    this.row = row;
  }

  get isDone() {
    return this.age >= LIFETIME;
  }

  update(dt: number) {
    this.age += dt;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const t = this.age / LIFETIME;
    const { x, y: baseY } = camera.worldToScreen(this.col, this.row);
    const y = baseY - 76 - t * 18;

    const popProgress = Math.min(this.age / POP_IN_TIME, 1);
    const scale = 1 + Math.sin(popProgress * Math.PI) * 0.25;
    const alpha = t < FADE_START ? 1 : Math.max(0, 1 - (t - FADE_START) / (1 - FADE_START));

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#000';
    ctx.fillText('LEVEL UP!', 2, 2);
    ctx.fillStyle = '#ffd54f';
    ctx.fillText('LEVEL UP!', 0, 0);
    ctx.restore();
  }
}
