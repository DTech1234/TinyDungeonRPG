/** Draws a sprite centered in a box, scaled to fit without distortion - the source art
 * (DungeonTilesetII) isn't uniformly square, so stretching it into a fixed icon box warps it. */
export function drawContained(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement,
  x: number,
  y: number,
  boxW: number,
  boxH: number,
) {
  if (!sprite.complete || sprite.naturalWidth === 0) return;
  const scale = Math.min(boxW / sprite.naturalWidth, boxH / sprite.naturalHeight);
  const w = sprite.naturalWidth * scale;
  const h = sprite.naturalHeight * scale;
  ctx.drawImage(sprite, x + (boxW - w) / 2, y + (boxH - h) / 2, w, h);
}

/** Shared telegraph-ring draw helper (an expanding/fading stroked circle) - generalized out of
 * Player's ability-cast ring so Enemy's boss attack telegraphs (Milestone 4) can draw the exact
 * same "this is about to happen" shape instead of duplicating the stroke/arc code. */
export function drawTelegraphRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  lineWidth = 3,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ratio: number,
  width = 36,
  height = 5,
) {
  const clamped = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(x - width / 2, y, width, height);
  ctx.fillStyle = clamped > 0.3 ? '#4caf50' : '#e53935';
  ctx.fillRect(x - width / 2, y, width * clamped, height);
}

const tintedSilhouetteCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

/**
 * Returns a cached solid-color silhouette matching the exact alpha mask of `img`.
 * Safe to draw directly over the live canvas (zero rectangular box bleed!).
 */
export function getTintedSilhouette(
  img: HTMLImageElement | HTMLCanvasElement,
  color: string,
): HTMLCanvasElement | null {
  const srcW = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const srcH = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  if ((img instanceof HTMLImageElement && !img.complete) || srcW === 0 || srcH === 0) return null;
  let byColor = tintedSilhouetteCache.get(img);
  if (!byColor) {
    byColor = new Map();
    tintedSilhouetteCache.set(img, byColor);
  }
  let canvas = byColor.get(color);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = srcW;
    canvas.height = srcH;
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = color;
    c.fillRect(0, 0, srcW, srcH);
    byColor.set(color, canvas);
  }
  return canvas;
}

/** Splits text into lines no wider than maxWidth (using the context's current font). */
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}
