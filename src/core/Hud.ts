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
 * Skill badge: crisp full-bleed 64x64 icon (or glowing dark backdrop + 16x16 sprite for
 * legacy class icons) inside a rounded frame with subtle inner sheen.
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
  const radius = size * 0.2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, radius);
  ctx.fillStyle = 'rgba(14,18,32,0.95)';
  ctx.fill();
  ctx.clip();
  if (dim) ctx.globalAlpha = 0.35;

  const isHiRes = img.complete && img.naturalWidth >= 48;
  if (isHiRes) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, x, y, size, size);
    // Subtle top-left glossy fantasy bevel highlight
    const sheen = ctx.createLinearGradient(x, y, x, y + size * 0.45);
    sheen.addColorStop(0, 'rgba(255,250,230,0.22)');
    sheen.addColorStop(1, 'rgba(255,250,230,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, size, size * 0.45);
  } else {
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.62);
    glow.addColorStop(0, `rgba(${CLASS_GLOW[classId]},0.55)`);
    glow.addColorStop(0.6, `rgba(${CLASS_GLOW[classId]},0.16)`);
    glow.addColorStop(1, `rgba(${CLASS_GLOW[classId]},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, size, size);
    drawIcon(ctx, img, cx, cy, Math.max(1, Math.floor((size - 4) / 16)));
  }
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
  const radius = size * 0.2;

  // Crisp outer drop shadow so the skill bar pops cleanly over bright sunlit grass
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
  ctx.beginPath();
  ctx.roundRect(x - 1, y + 2, size + 2, size + 2, radius + 1);
  ctx.fill();
  ctx.restore();

  drawSkillBadge(ctx, icon, classId, x, y, size, locked);

  if (locked) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
    ctx.fillStyle = 'rgba(8,10,18,0.62)';
    ctx.fill();
    ctx.restore();
  } else if (cooldownRatio > 0) {
    // Classic ARPG clockwise radial cooldown sweep
    const cx = x + size / 2;
    const cy = y + size / 2;
    const startAngle = -Math.PI / 2;
    const sweepEnd = startAngle + Math.PI * 2 * Math.min(1, cooldownRatio);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
    ctx.clip();
    ctx.fillStyle = 'rgba(6,10,20,0.74)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, size, startAngle, sweepEnd, false);
    ctx.closePath();
    ctx.fill();
    // Bright sweep edge line
    ctx.strokeStyle = 'rgba(255,232,150,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepEnd) * size, cy + Math.sin(sweepEnd) * size);
    ctx.stroke();
    ctx.restore();
  }

  // Double-beveled fantasy gold/obsidian frame
  ctx.save();
  ctx.strokeStyle = '#141826';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, radius);
  ctx.stroke();

  const frameGrad = ctx.createLinearGradient(x, y, x, y + size);
  if (locked) {
    frameGrad.addColorStop(0, 'rgba(180,158,105,0.45)');
    frameGrad.addColorStop(1, 'rgba(90,78,55,0.45)');
  } else if (cooldownRatio > 0) {
    frameGrad.addColorStop(0, '#9e8452');
    frameGrad.addColorStop(1, '#5d4a2c');
  } else {
    frameGrad.addColorStop(0, '#fff0a8');
    frameGrad.addColorStop(0.45, '#d6a43e');
    frameGrad.addColorStop(1, '#8c5d19');
  }
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, size - 2, size - 2, radius - 0.5);
  ctx.stroke();

  // Keycap pill below the slot
  const pillW = 20;
  const pillH = 14;
  const px = x + size / 2 - pillW / 2;
  const py = y + size + 3;
  ctx.fillStyle = 'rgba(16, 20, 34, 0.88)';
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 4);
  ctx.fill();
  ctx.strokeStyle = locked ? 'rgba(160,140,95,0.4)' : '#c99c3c';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = locked ? '#8d8898' : '#fff2cc';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(keyLabel, x + size / 2, py + pillH / 2 + 0.5);
  ctx.restore();
}
