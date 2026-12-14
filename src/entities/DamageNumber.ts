import type { Camera } from '../core/Camera';

const LIFETIME = 0.8; // seconds
const RISE_DISTANCE = 0.9; // tiles

export class DamageNumber {
  col: number;
  row: number;
  private text: string;
  private color: string;
  private age = 0;

  constructor(col: number, row: number, amount: number | string, color = '#ffe082') {
    this.col = col;
    this.row = row;
    this.text = typeof amount === 'string' ? amount : String(Math.round(amount));
    this.color = color;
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
    const y = baseY - 28 - t * RISE_DISTANCE * 48;

    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.fillStyle = '#000';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.text, x + 1, y + 1);
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, x, y);
    ctx.globalAlpha = 1;
  }
}
