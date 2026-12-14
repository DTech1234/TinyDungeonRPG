import type { Camera } from '../core/Camera';
import { ISO_HALF_W, TILE_SIZE } from '../core/Grid';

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
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(120,210,255,${0.18 * a})`;
    ctx.lineWidth = z.radius * 1.9 * TILE_SIZE;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,226,125,${(0.26 + 0.08 * pulse) * a})`;
    ctx.lineWidth = z.radius * 0.95 * TILE_SIZE;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // Glowing golden rune diamonds spaced along the Charge trail
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const sx = p1.x + (p2.x - p1.x) * frac;
      const sy = p1.y + (p2.y - p1.y) * frac;
      const sz = (7 + 2 * Math.sin(time * 5 + i)) * a;
      ctx.fillStyle = `rgba(255,248,200,${0.65 * a})`;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sz * 0.55);
      ctx.lineTo(sx + sz, sy);
      ctx.lineTo(sx, sy + sz * 0.55);
      ctx.lineTo(sx - sz, sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  const { x, y } = camera.worldToScreen(z.col, z.row);
  // Exact 2:1 isometric projection of a world circle of radius z.radius tiles
  const R = z.radius * ISO_HALF_W * Math.SQRT2;
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  ctx.translate(x, y + 4);
  ctx.scale(1, 0.5);

  // Subtle carved bronze-obsidian trench under the holy sigil so it stays razor-readable on sunlit grass
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = `rgba(38,24,10,${0.42 * a})`;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.98, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.52, 0, TAU);
  ctx.stroke();
  ctx.restore();

  const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  fill.addColorStop(0, `rgba(255,238,165,${(0.28 + 0.1 * pulse) * a})`);
  fill.addColorStop(0.7, `rgba(255,198,85,${(0.13 + 0.05 * pulse) * a})`);
  fill.addColorStop(1, `rgba(255,180,60,${0.04 * a})`);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,232,140,${(0.72 + 0.24 * pulse) * a})`;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, R * (0.97 + 0.02 * pulse), 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,246,200,${0.56 * a})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.84, 0, TAU);
  ctx.stroke();

  // Ornate rotating 8-point carved cathedral rose star (two counter-rotating squares + inner cross)
  ctx.strokeStyle = `rgba(255,242,182,${(z.rank >= 3 ? 0.8 : 0.55) * a})`;
  ctx.lineWidth = 2.2;
  for (let sq = 0; sq < 2; sq++) {
    const rot = time * (sq === 0 ? 0.42 : -0.42) + (sq * Math.PI) / 4;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const ang = rot + (i * TAU) / 4;
      const px = Math.cos(ang) * R * 0.80;
      const py = Math.sin(ang) * R * 0.80;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Carved inner ring + cardinal sanctuary blades
  ctx.strokeStyle = `rgba(255,246,195,${0.62 * a})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.46, 0, TAU);
  for (let i = 0; i < 4; i++) {
    const ang = -time * 0.25 + (i * TAU) / 4;
    ctx.moveTo(Math.cos(ang) * R * 0.14, Math.sin(ang) * R * 0.14);
    ctx.lineTo(Math.cos(ang) * R * 0.82, Math.sin(ang) * R * 0.82);
  }
  ctx.stroke();

  // Rotating perimeter rune ticks (richer at rank 3)
  const runeCount = z.rank >= 3 ? 16 : 12;
  ctx.strokeStyle = `rgba(255,248,210,${(z.rank >= 3 ? 0.82 : 0.52) * a})`;
  ctx.lineWidth = z.rank >= 3 ? 2.5 : 1.8;
  ctx.beginPath();
  for (let i = 0; i < runeCount; i++) {
    const ang = time * 0.65 + (i * TAU) / runeCount;
    ctx.moveTo(Math.cos(ang) * R * 0.84, Math.sin(ang) * R * 0.84);
    ctx.lineTo(Math.cos(ang) * R * 0.96, Math.sin(ang) * R * 0.96);
  }
  ctx.stroke();
  ctx.restore();
}
