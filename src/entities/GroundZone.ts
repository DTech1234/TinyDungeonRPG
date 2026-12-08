import type { Camera } from '../core/Camera';
import { TILE_SIZE } from '../core/Grid';

const TAU = Math.PI * 2;

/** A timed patch of holy ground: enemies inside take damage ticks and/or get slowed, the player inside is healed and/or sped up. */
export interface GroundZone {
  kind: 'hallowed' | 'trail';
  col: number;
  row: number;
  /** Trail only: far end of the strip (the zone is a capsule from col,row to col2,row2). */
  col2: number;
  row2: number;
  /** Disc radius (hallowed) or strip half-width (trail), in tiles. */
  radius: number;
  life: number;
  maxLife: number;
  tickEvery: number;
  tickTimer: number;
  /** Multiplier on rollDamage() per tick; 0 = no damage. */
  dmgMult: number;
  /** Heal per tick for a player standing inside, as a fraction of max HP. */
  healPct: number;
  /** Speed multiplier applied to enemies inside (1 = none). */
  slowMult: number;
  playerMoveBonus: number;
  playerAttackSpeedBonus: number;
  /** Damage multiplier of the blast when the zone fades (0 = none). */
  detonateMult: number;
  rank: number;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

export function zoneContains(z: GroundZone, col: number, row: number): boolean {
  const d = z.kind === 'trail' ? distToSegment(col, row, z.col, z.row, z.col2, z.row2) : Math.hypot(col - z.col, row - z.row);
  return d <= z.radius;
}

/** Pulsing gold disc (hallowed) or glowing strip (trail), drawn on the floor under the entities. */
export function renderZone(ctx: CanvasRenderingContext2D, camera: Camera, z: GroundZone, time: number) {
  const age = z.maxLife - z.life;
  const a = Math.min(1, age / 0.15, z.life / 0.5);
  if (a <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (z.kind === 'trail') {
    const p1 = camera.worldToScreen(z.col, z.row);
    const p2 = camera.worldToScreen(z.col2, z.row2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(255,214,120,${0.16 * a})`;
    ctx.lineWidth = z.radius * 2 * TILE_SIZE;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,244,205,${(0.22 + 0.08 * Math.sin(time * 6)) * a})`;
    ctx.lineWidth = z.radius * 0.8 * TILE_SIZE;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const { x, y } = camera.worldToScreen(z.col, z.row);
  const R = z.radius * TILE_SIZE;
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  const fill = ctx.createRadialGradient(x, y, 0, x, y, R);
  fill.addColorStop(0, `rgba(255,225,140,${(0.16 + 0.1 * pulse) * a})`);
  fill.addColorStop(1, `rgba(255,190,80,${(0.05 + 0.05 * pulse) * a})`);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,222,130,${(0.55 + 0.25 * pulse) * a})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, R * (0.96 + 0.03 * pulse), 0, TAU);
  ctx.stroke();
  if (z.rank >= 3) {
    ctx.strokeStyle = `rgba(255,240,190,${0.6 * a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const ang = time * 0.8 + (i * TAU) / 14;
      ctx.moveTo(x + Math.cos(ang) * R * 0.5, y + Math.sin(ang) * R * 0.5);
      ctx.lineTo(x + Math.cos(ang) * R * 0.62, y + Math.sin(ang) * R * 0.62);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, R * 0.5, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
