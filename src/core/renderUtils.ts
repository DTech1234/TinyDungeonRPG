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
