/** Draws a layered dark panel with a gold-accented double border - shared chrome for all menu screens. */
export function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();

  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(x + 6, y + 8, w, h);

  const gradient = ctx.createLinearGradient(x, y, x, y + h);
  gradient.addColorStop(0, '#2a2140');
  gradient.addColorStop(1, '#171023');
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = '#4a3f6b';
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

  ctx.strokeStyle = '#c9a84c';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);

  ctx.restore();
}

export function drawPanelTitle(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#000';
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = '#e8c766';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Item rarity color, ARPG-convention: common/white, magic/blue, rare/gold, legendary/orange,
 * mythic/magenta - a depth-gated top tier above legendary that always carries a unique proc
 * effect (see MythicEffectId in Loot.ts) instead of just bigger affix rolls. */
export type Rarity = 'common' | 'magic' | 'rare' | 'legendary' | 'mythic';

export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#c9c9d4',
  magic: '#5b9bd5',
  rare: '#e8c766',
  legendary: '#ff6b35',
  mythic: '#ff3df0',
};

export function drawSlotFrame(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rarity: Rarity, highlighted = false) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = highlighted ? '#ffe082' : RARITY_COLOR[rarity];
  ctx.lineWidth = highlighted ? 3 : 2;
  ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  ctx.restore();
}
