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

type IconDrawer = (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) => void;

export type AbilityShapeIcon = 'dash' | 'guard' | 'nova' | 'projectile' | 'speedToggle';

export const AbilityIcons: Record<AbilityShapeIcon, IconDrawer> = {
  dash: (ctx, cx, cy, size) => {
    ctx.fillStyle = '#8ad7ff';
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.3, cy - size * 0.35);
    ctx.lineTo(cx + size * 0.35, cy);
    ctx.lineTo(cx - size * 0.3, cy + size * 0.35);
    ctx.lineTo(cx - size * 0.1, cy);
    ctx.closePath();
    ctx.fill();
  },
  nova: (ctx, cx, cy, size) => {
    ctx.strokeStyle = '#ffb066';
    ctx.lineWidth = Math.max(2, size * 0.1);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * size * 0.15, cy + Math.sin(angle) * size * 0.15);
      ctx.lineTo(cx + Math.cos(angle) * size * 0.4, cy + Math.sin(angle) * size * 0.4);
      ctx.stroke();
    }
  },
  guard: (ctx, cx, cy, size) => {
    ctx.fillStyle = '#9bb0ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.38);
    ctx.lineTo(cx + size * 0.3, cy - size * 0.22);
    ctx.lineTo(cx + size * 0.3, cy + size * 0.1);
    ctx.quadraticCurveTo(cx + size * 0.3, cy + size * 0.35, cx, cy + size * 0.42);
    ctx.quadraticCurveTo(cx - size * 0.3, cy + size * 0.35, cx - size * 0.3, cy + size * 0.1);
    ctx.lineTo(cx - size * 0.3, cy - size * 0.22);
    ctx.closePath();
    ctx.fill();
  },
  projectile: (ctx, cx, cy, size) => {
    ctx.fillStyle = '#ff9e6b';
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.35, cy);
    ctx.lineTo(cx - size * 0.05, cy - size * 0.18);
    ctx.lineTo(cx - size * 0.3, cy);
    ctx.lineTo(cx - size * 0.05, cy + size * 0.18);
    ctx.closePath();
    ctx.fill();
  },
  speedToggle: (ctx, cx, cy, size) => {
    ctx.strokeStyle = '#8bffa8';
    ctx.lineWidth = Math.max(2, size * 0.08);
    ctx.lineCap = 'round';
    [-0.18, 0, 0.18].forEach((dy, i) => {
      const len = size * (0.4 - i * 0.08);
      ctx.beginPath();
      ctx.moveTo(cx - len / 2, cy + dy * size);
      ctx.lineTo(cx + len / 2, cy + dy * size);
      ctx.stroke();
    });
  },
};

export function drawAbilitySlot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  icon: IconDrawer,
  cooldownRatio: number,
  keyLabel: string,
  locked = false,
) {
  ctx.fillStyle = 'rgba(20,15,30,0.85)';
  ctx.fillRect(x, y, size, size);

  ctx.save();
  if (locked) ctx.globalAlpha = 0.3;
  icon(ctx, x + size / 2, y + size / 2, size);
  ctx.restore();

  if (locked) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, size, size);
  } else if (cooldownRatio > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, size, size);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(x, y, size, size * cooldownRatio);
    ctx.restore();
  }

  ctx.strokeStyle = locked ? 'rgba(201,168,76,0.4)' : '#c9a84c';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);

  ctx.fillStyle = '#f5e6c8';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(keyLabel, x + size / 2, y + size + 12);
}
