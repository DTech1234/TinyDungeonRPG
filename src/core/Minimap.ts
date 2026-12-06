import { TILE, type TileMap } from '../world/TileMap';
import type { ClassId } from '../entities/Classes';

const REVEAL_RADIUS = 7;
const PANEL_MAX_W = 170;
const PANEL_MAX_H = 130;
const PANEL_PAD = 6;
const PANEL_MARGIN = 12;
const MIN_FIT_SCALE = 2;
const FOLLOW_SCALE = 3;
const ENEMY_DOT_RANGE = 12;

const SEEN_FLOOR = 1;
const SEEN_WALL = 2;
const SEEN_OBSTACLE = 3;

const COLOR_FLOOR = '#8a7aa8';
const COLOR_WALL = '#3b3150';
const COLOR_OBSTACLE = '#55486f';

const CLASS_COLOR: Record<ClassId, string> = {
  paladin: '#ffd05a',
  mage: '#8c78ff',
  archer: '#6edc82',
};

export interface MinimapMarkers {
  playerCol: number;
  playerRow: number;
  classId: ClassId;
  stairs: { col: number; row: number; locked: boolean };
  boss: { col: number; row: number } | null;
  enemies: { col: number; row: number }[];
}

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  /** Tile-space point drawn at the panel's top-left corner. */
  originX: number;
  originY: number;
  follow: boolean;
}

/** Fog-of-war minimap. Explored tiles are painted incrementally (one pixel per tile) onto an
 * offscreen canvas, so rendering a frame is a single scaled drawImage plus a few markers. */
export class Minimap {
  /** Corner minimap shown (N toggles). */
  visible = true;
  /** Big centered full-map overlay shown (M toggles). */
  expanded = false;

  private seen: Uint8Array;
  private off: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private lastTileCol = -999;
  private lastTileRow = -999;
  private insetTop = 0;
  private insetRight = 0;
  private time = 0;

  constructor(private map: TileMap) {
    this.seen = new Uint8Array(map.width * map.height);
    this.off = document.createElement('canvas');
    this.off.width = map.width;
    this.off.height = map.height;
    this.offCtx = this.off.getContext('2d')!;
    this.readSafeAreaInsets();
  }

  private readSafeAreaInsets() {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    this.insetTop = parseFloat(cs.paddingTop) || 0;
    this.insetRight = parseFloat(cs.paddingRight) || 0;
    probe.remove();
  }

  update(dt: number, playerCol: number, playerRow: number) {
    this.time += dt;
    const c = Math.round(playerCol);
    const r = Math.round(playerRow);
    if (c === this.lastTileCol && r === this.lastTileRow) return;
    this.lastTileCol = c;
    this.lastTileRow = r;
    this.reveal(c, r);
  }

  private reveal(pc: number, pr: number) {
    const map = this.map;
    const r2 = REVEAL_RADIUS * REVEAL_RADIUS;
    for (let row = pr - REVEAL_RADIUS; row <= pr + REVEAL_RADIUS; row++) {
      for (let col = pc - REVEAL_RADIUS; col <= pc + REVEAL_RADIUS; col++) {
        if (col < 0 || row < 0 || col >= map.width || row >= map.height) continue;
        if ((col - pc) ** 2 + (row - pr) ** 2 > r2) continue;
        const idx = row * map.width + col;
        if (this.seen[idx] !== 0 && this.seen[idx] !== SEEN_WALL) continue;
        const type = map.tileAt(col, row);
        if (type === TILE.WALL) continue;
        const state = type === TILE.FLOOR || type === TILE.PATH ? SEEN_FLOOR : SEEN_OBSTACLE;
        this.paint(col, row, state);
        if (state === SEEN_FLOOR) this.revealWallsAround(col, row);
      }
    }
  }

  private revealWallsAround(col: number, row: number) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || r < 0 || c >= this.map.width || r >= this.map.height) continue;
        if (this.map.tileAt(c, r) !== TILE.WALL) continue;
        if (this.seen[r * this.map.width + c] === SEEN_WALL) continue;
        this.paint(c, r, SEEN_WALL);
      }
    }
  }

  private paint(col: number, row: number, state: number) {
    this.seen[row * this.map.width + col] = state;
    this.offCtx.fillStyle = state === SEEN_FLOOR ? COLOR_FLOOR : state === SEEN_WALL ? COLOR_WALL : COLOR_OBSTACLE;
    this.offCtx.fillRect(col, row, 1, 1);
  }

  private isRevealed(col: number, row: number): boolean {
    const c = Math.round(col);
    const r = Math.round(row);
    if (c < 0 || r < 0 || c >= this.map.width || r >= this.map.height) return false;
    return this.seen[r * this.map.width + c] !== 0;
  }

  private cornerView(w: number, player: MinimapMarkers): View {
    const mw = this.map.width;
    const mh = this.map.height;
    const fit = Math.min(PANEL_MAX_W / mw, PANEL_MAX_H / mh);
    const follow = fit < MIN_FIT_SCALE;
    const scale = follow ? FOLLOW_SCALE : fit;
    const pw = follow ? PANEL_MAX_W : Math.round(mw * scale);
    const ph = follow ? PANEL_MAX_H : Math.round(mh * scale);
    const x = w - this.insetRight - PANEL_MARGIN - pw - PANEL_PAD * 2;
    const y = this.insetTop + PANEL_MARGIN;
    return {
      x,
      y,
      w: pw,
      h: ph,
      scale,
      originX: follow ? player.playerCol + 0.5 - pw / 2 / scale : 0,
      originY: follow ? player.playerRow + 0.5 - ph / 2 / scale : 0,
      follow,
    };
  }

  private expandedView(w: number, h: number): View {
    const mw = this.map.width;
    const mh = this.map.height;
    const scale = Math.min(12, Math.min((w * 0.88) / mw, (h * 0.78) / mh));
    const pw = Math.round(mw * scale);
    const ph = Math.round(mh * scale);
    return {
      x: Math.round((w - pw) / 2) - PANEL_PAD,
      y: Math.round((h - ph) / 2) - PANEL_PAD,
      w: pw,
      h: ph,
      scale,
      originX: 0,
      originY: 0,
      follow: false,
    };
  }

  /** True if a canvas-local point lands on the corner minimap panel (only while it is visible and collapsed). */
  hitTestCorner(px: number, py: number, canvasW: number): boolean {
    if (!this.visible || this.expanded) return false;
    const v = this.cornerView(canvasW, { playerCol: 0, playerRow: 0 } as MinimapMarkers);
    return px >= v.x && px <= v.x + v.w + PANEL_PAD * 2 && py >= v.y && py <= v.y + v.h + PANEL_PAD * 2;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, m: MinimapMarkers) {
    if (this.expanded) {
      ctx.fillStyle = 'rgba(4,2,8,0.6)';
      ctx.fillRect(0, 0, w, h);
      const v = this.expandedView(w, h);
      this.drawPanel(ctx, v, m, false);
      ctx.fillStyle = '#f5e6c8';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Map - M / Esc / tap to close', w / 2, Math.max(18, v.y - 10));
    } else if (this.visible) {
      this.drawPanel(ctx, this.cornerView(w, m), m, true);
    }
  }

  private drawPanel(ctx: CanvasRenderingContext2D, v: View, m: MinimapMarkers, corner: boolean) {
    const outerW = v.w + PANEL_PAD * 2;
    const outerH = v.h + PANEL_PAD * 2;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(v.x, v.y, outerW, outerH, 8);
    ctx.fillStyle = corner ? 'rgba(10,7,18,0.62)' : 'rgba(10,7,18,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,168,76,0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const ix = v.x + PANEL_PAD;
    const iy = v.y + PANEL_PAD;
    ctx.beginPath();
    ctx.rect(ix, iy, v.w, v.h);
    ctx.clip();

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.off, ix - v.originX * v.scale, iy - v.originY * v.scale, this.map.width * v.scale, this.map.height * v.scale);

    const toX = (col: number) => ix + (col + 0.5 - v.originX) * v.scale;
    const toY = (row: number) => iy + (row + 0.5 - v.originY) * v.scale;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
    const slow = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    const unit = corner ? 1 : Math.max(1, Math.min(2.5, v.scale / 3));

    if (corner) {
      ctx.fillStyle = 'rgba(255,120,120,0.7)';
      for (const e of m.enemies) {
        if (Math.hypot(e.col - m.playerCol, e.row - m.playerRow) > ENEMY_DOT_RANGE) continue;
        if (!this.isRevealed(e.col, e.row)) continue;
        ctx.fillRect(Math.round(toX(e.col)) - 1, Math.round(toY(e.row)) - 1, 2, 2);
      }
    }

    if (m.boss && this.isRevealed(m.boss.col, m.boss.row)) {
      ctx.fillStyle = '#ff3b3b';
      ctx.beginPath();
      ctx.arc(toX(m.boss.col), toY(m.boss.row), (3.5 + pulse) * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2a0808';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const sx = toX(m.stairs.col);
    const sy = toY(m.stairs.row);
    const inView = sx >= ix && sx <= ix + v.w && sy >= iy && sy <= iy + v.h;
    const stairsColor = m.stairs.locked ? '#ff5252' : '#ffd740';
    if (inView) {
      const r = (4.5 + slow * 1.5) * unit;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fillStyle = stairsColor;
      ctx.fill();
      ctx.strokeStyle = m.stairs.locked ? '#4a0d0d' : '#5a4208';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (m.stairs.locked) {
        ctx.fillStyle = '#4a0d0d';
        ctx.fillRect(sx - 1 * unit, sy - 1.5 * unit, 2 * unit, 3 * unit);
      }
    } else {
      const cx = ix + v.w / 2;
      const cy = iy + v.h / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const reach = Math.min((v.w / 2 - 8) / Math.max(0.01, Math.abs(Math.cos(ang))), (v.h / 2 - 8) / Math.max(0.01, Math.abs(Math.sin(ang))));
      const ax = cx + Math.cos(ang) * reach;
      const ay = cy + Math.sin(ang) * reach;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.globalAlpha = 0.6 + slow * 0.4;
      ctx.fillStyle = stairsColor;
      ctx.fill();
      ctx.strokeStyle = '#1a1326';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    const pr = (2.6 + pulse * 1.2) * unit;
    const px = toX(m.playerCol);
    const py = toY(m.playerRow);
    ctx.beginPath();
    ctx.arc(px, py, pr + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = CLASS_COLOR[m.classId] ?? '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }
}
