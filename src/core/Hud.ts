import type { ClassId } from '../entities/Classes';
import { drawIcon } from './Icons';

export function drawOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  ratio: number,
  fillColor: string,
  emptyColor: string,
) {
  const clamped = Math.max(0, Math.min(1, ratio));

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = emptyColor;
  ctx.fill();
  ctx.clip();

  const fillHeight = r * 2 * clamped;
  ctx.fillStyle = fillColor;
  ctx.fillRect(cx - r, cy + r - fillHeight, r * 2, fillHeight);

  // subtle highlight
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  ctx.strokeStyle = '#1a1326';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#c9a84c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.stroke();
}

const CLASS_GLOW: Record<ClassId, string> = {
  paladin: '255,208,90',
  mage: '140,120,255',
  archer: '110,220,130',
};

/**
 * Skill badge: dark rounded backdrop + soft class-colored radial glow + the 16x16 sprite at an
 * integer scale. The glow and backdrop are what make an item-style icon read as an ability.
 */
export function drawSkillBadge(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  classId: ClassId,
  x: number,
  y: number,
  size: number,
  dim = false,
) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.22);
  ctx.fillStyle = 'rgba(14,10,22,0.92)';
  ctx.fill();
  ctx.clip();
  if (dim) ctx.globalAlpha = 0.3;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.62);
  glow.addColorStop(0, `rgba(${CLASS_GLOW[classId]},0.55)`);
  glow.addColorStop(0.6, `rgba(${CLASS_GLOW[classId]},0.16)`);
  glow.addColorStop(1, `rgba(${CLASS_GLOW[classId]},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, size, size);
  drawIcon(ctx, img, cx, cy, Math.max(1, Math.floor((size - 4) / 16)));
  ctx.restore();
}

export function drawAbilitySlot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  classId: ClassId,
  icon: HTMLImageElement,
  cooldownRatio: number,
  keyLabel: string,
  locked = false,
) {
  drawSkillBadge(ctx, icon, classId, x, y, size, locked);

  const radius = size * 0.22;
  if (locked) {
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
  } else if (cooldownRatio > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(x, y, size, size * cooldownRatio);
    ctx.restore();
  }

  ctx.strokeStyle = locked ? 'rgba(201,168,76,0.4)' : '#c9a84c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, size - 2, size - 2, radius);
  ctx.stroke();

  ctx.fillStyle = '#f5e6c8';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(keyLabel, x + size / 2, y + size + 12);
}
