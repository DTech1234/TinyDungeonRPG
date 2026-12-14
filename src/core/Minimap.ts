import { TILE, type TileMap } from '../world/TileMap';
import type { ClassId } from '../entities/Classes';

const REVEAL_RADIUS = 9;
const CORNER_W = 196;
const CORNER_H = 128;
const PANEL_PAD = 6;
const PANEL_MARGIN = 12;
const CORNER_ISO_SCALE = 0.78;
const ENEMY_DOT_RANGE = 14;

/** Offscreen 2:1 isometric diamond half-extents (pixels per tile). Exact 2:1 ratio matches Camera.worldToScreen. */
const CELL_HW = 4;
const CELL_HH = 2;

const SEEN_FLOOR = 1;
const SEEN_WALL = 2;
const SEEN_OBSTACLE = 3;
const SEEN_PATH = 4;
const SEEN_LANDMARK = 5;

const BIOME_FLOOR_COLOR = {
  plains: '#5a9c52',
  forest: '#3b784c',
  cave: '#5a6c85',
  dungeon: '#82789e',
} as const;

const BIOME_WALL_SIDE = {
  plains: '#1f4424',
  forest: '#163522',
  cave: '#26344a',
  dungeon: '#332b47',
} as const;

const BIOME_WALL_TOP = {
  plains: '#2f6134',
  forest: '#234f34',
  cave: '#3a4c68',
  dungeon: '#4d4269',
} as const;

const COLOR_PATH = '#d8bc82';
const COLOR_OBSTACLE = '#6b647d';
const COLOR_LANDMARK_SIDE = '#964c26';
const COLOR_LANDMARK_TOP = '#e0854a';

const CLASS_COLOR: Record<ClassId, string> = {
  paladin: '#ffd05a',
  mage: '#8c78ff',
  archer: '#6edc82',
};

export interface MinimapMarkers {
  playerCol: number;
  playerRow: number;
  /** Optional world-space facing vector (dCol, dRow) for the directional arrow on the player dot. */
  facingCol?: number;
  facingRow?: number;
  classId: ClassId;
  stairs: { col: number; row: number; locked: boolean };
  backExit?: { col: number; row: number } | null;
  boss: { col: number; row: number } | null;
  enemies: { col: number; row: number }[];
}

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  /** Offscreen isometric-canvas point placed at the inner panel's top-left corner. */
  originX: number;
  originY: number;
}

/**
 * True 2:1 Isometric Fog-of-War Minimap.
 *
 * Uses the exact same (col - row, (col + row) * 0.5) projection as Camera.worldToScreen so
 * pressing W/A/S/D or clicking anywhere on screen moves the player marker in the exact same
 * screen direction on both the corner radar and the expanded (M) full-map overlay.
 */
const MINIMAP_PREF_KEY = 'tiny_rpg_minimap_visible';

export function getMinimapDefaultVisible(): boolean {
  try {
    const raw = localStorage.getItem(MINIMAP_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setMinimapDefaultVisible(visible: boolean) {
  try {
    localStorage.setItem(MINIMAP_PREF_KEY, visible ? '1' : '0');
  } catch {
    // ignore storage errors in private browsing
  }
}

export class Minimap {
  /** Corner minimap shown (N toggles). */
  visible = getMinimapDefaultVisible();
  /** Big centered full-map overlay shown (M toggles). */
  expanded = false;

  private seen: Uint8Array;
  private off: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private offW: number;
  private offH: number;
  private lastTileCol = -999;
  private lastTileRow = -999;
  private insetTop = 0;
  private insetRight = 0;
  private time = 0;

  constructor(private map: TileMap) {
    this.seen = new Uint8Array(map.width * map.height);
    this.offW = (map.width + map.height) * CELL_HW + 8;
    this.offH = (map.width + map.height) * CELL_HH + 10;
    this.off = document.createElement('canvas');
    this.off.width = this.offW;
    this.off.height = this.offH;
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

  /** Converts world tile coordinates (col, row) to offscreen 2:1 isometric canvas pixels. */
  private tileToOff(col: number, row: number): { x: number; y: number } {
    return {
      x: (col - row + this.map.height) * CELL_HW + 4,
      y: (col + row) * CELL_HH + 5,
    };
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
        const state =
          type === TILE.PATH
            ? SEEN_PATH
            : type === TILE.FLOOR
              ? SEEN_FLOOR
              : type === TILE.LANDMARK
                ? SEEN_LANDMARK
                : SEEN_OBSTACLE;
        this.paint(col, row, state);
        if (state === SEEN_FLOOR || state === SEEN_PATH) this.revealWallsAround(col, row);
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

  private drawOffDiamond(cx: number, cy: number, hw: number, hh: number, fill: string) {
    const c = this.offCtx;
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(cx, cy - hh);
    c.lineTo(cx + hw, cy);
    c.lineTo(cx, cy + hh);
    c.lineTo(cx - hw, cy);
    c.closePath();
    c.fill();
  }

  private paint(col: number, row: number, state: number) {
    this.seen[row * this.map.width + col] = state;
    const b = this.map.biome;
    const { x, y } = this.tileToOff(col + 0.5, row + 0.5);
    const hw = CELL_HW + 0.55;
    const hh = CELL_HH + 0.35;

    if (state === SEEN_WALL) {
      // Subtle 2.5D raised isometric wall/tree relief
      this.drawOffDiamond(x, y, hw, hh, BIOME_WALL_SIDE[b]);
      this.drawOffDiamond(x, y - 1.5, hw * 0.92, hh * 0.9, BIOME_WALL_TOP[b]);
      return;
    }
    if (state === SEEN_LANDMARK) {
      // Raised warm terracotta roof diamond for cottages & major landmarks
      this.drawOffDiamond(x, y, hw, hh, COLOR_LANDMARK_SIDE);
      this.drawOffDiamond(x, y - 1.8, hw * 0.94, hh * 0.92, COLOR_LANDMARK_TOP);
      return;
    }

    const fill =
      state === SEEN_PATH
        ? COLOR_PATH
        : state === SEEN_FLOOR
          ? BIOME_FLOOR_COLOR[b]
          : COLOR_OBSTACLE;
    this.drawOffDiamond(x, y, hw, hh, fill);
  }

  private isRevealed(col: number, row: number): boolean {
    const c = Math.round(col);
    const r = Math.round(row);
    if (c < 0 || r < 0 || c >= this.map.width || r >= this.map.height) return false;
    return this.seen[r * this.map.width + c] !== 0;
  }

  private cornerView(w: number, m: MinimapMarkers): View {
    const pw = CORNER_W;
    const ph = CORNER_H;
    const x = w - this.insetRight - PANEL_MARGIN - pw - PANEL_PAD * 2;
    const y = this.insetTop + PANEL_MARGIN;
    const scale = CORNER_ISO_SCALE;
    const pOff = this.tileToOff(m.playerCol + 0.5, m.playerRow + 0.5);
    return {
      x,
      y,
      w: pw,
      h: ph,
      scale,
      originX: pOff.x - pw / (2 * scale),
      originY: pOff.y - ph / (2 * scale),
    };
  }

  private expandedView(w: number, h: number): View {
    const scale = Math.min(2.6, Math.min((w * 0.88) / this.offW, (h * 0.74) / this.offH));
    const pw = Math.round(this.offW * scale);
    const ph = Math.round(this.offH * scale);
    return {
      x: Math.round((w - pw) / 2) - PANEL_PAD,
      y: Math.round((h - ph) / 2) - PANEL_PAD,
      w: pw,
      h: ph,
      scale,
      originX: 0,
      originY: 0,
    };
  }

  /** True if a canvas-local point lands on the corner minimap panel (only while visible and collapsed). */
  hitTestCorner(px: number, py: number, canvasW: number): boolean {
    if (!this.visible || this.expanded) return false;
    const v = this.cornerView(canvasW, { playerCol: 0, playerRow: 0 } as MinimapMarkers);
    return px >= v.x && px <= v.x + v.w + PANEL_PAD * 2 && py >= v.y && py <= v.y + v.h + PANEL_PAD * 2;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, m: MinimapMarkers) {
    if (this.expanded) {
      ctx.fillStyle = 'rgba(4,6,14,0.68)';
      ctx.fillRect(0, 0, w, h);
      const v = this.expandedView(w, h);
      this.drawPanel(ctx, v, m, false);

      ctx.save();
      ctx.fillStyle = '#f5e6c8';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Isometric World Map — M / Esc / tap to close', w / 2, Math.max(18, v.y - 10));

      // Compact legend below expanded map
      const ly = Math.min(h - 16, v.y + v.h + PANEL_PAD * 2 + 18);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = '#d8ccb2';
      ctx.fillText('Gold Diamond: Forward Exit   •   Cyan Diamond: Return Road   •   Red Orb: Boss', w / 2, ly);
      ctx.restore();
    } else if (this.visible) {
      this.drawPanel(ctx, this.cornerView(w, m), m, true);
    }
  }

  private drawPanel(ctx: CanvasRenderingContext2D, v: View, m: MinimapMarkers, corner: boolean) {
    const outerW = v.w + PANEL_PAD * 2;
    const outerH = v.h + PANEL_PAD * 2;
    ctx.save();

    // Ornate obsidian + beveled gold frame matching the HUD skill bar
    ctx.beginPath();
    ctx.roundRect(v.x, v.y, outerW, outerH, 10);
    ctx.fillStyle = corner ? 'rgba(10,12,22,0.76)' : 'rgba(10,12,22,0.88)';
    ctx.fill();
    ctx.strokeStyle = '#141826';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(214,174,78,0.82)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const ix = v.x + PANEL_PAD;
    const iy = v.y + PANEL_PAD;
    ctx.beginPath();
    ctx.roundRect(ix, iy, v.w, v.h, 6);
    ctx.clip();

    const toScreen = (col: number, row: number) => {
      const o = this.tileToOff(col + 0.5, row + 0.5);
      return {
        x: ix + (o.x - v.originX) * v.scale,
        y: iy + (o.y - v.originY) * v.scale,
      };
    };

    // Subtle faint isometric diamond outline showing the zone's world boundary
    const bTop = toScreen(0, 0);
    const bRight = toScreen(this.map.width, 0);
    const bBottom = toScreen(this.map.width, this.map.height);
    const bLeft = toScreen(0, this.map.height);
    ctx.beginPath();
    ctx.moveTo(bTop.x, bTop.y);
    ctx.lineTo(bRight.x, bRight.y);
    ctx.lineTo(bBottom.x, bBottom.y);
    ctx.lineTo(bLeft.x, bLeft.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(18, 22, 36, 0.5)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 168, 76, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Draw pre-painted 2:1 isometric terrain offscreen canvas
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      this.off,
      ix - v.originX * v.scale,
      iy - v.originY * v.scale,
      this.offW * v.scale,
      this.offH * v.scale,
    );

    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
    const slow = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    const unit = corner ? 1 : Math.max(1, Math.min(1.8, v.scale * 0.85));

    // Nearby revealed enemies
    if (corner) {
      for (const e of m.enemies) {
        if (Math.hypot(e.col - m.playerCol, e.row - m.playerRow) > ENEMY_DOT_RANGE) continue;
        if (!this.isRevealed(e.col, e.row)) continue;
        const p = toScreen(e.col, e.row);
        ctx.fillStyle = 'rgba(255, 98, 98, 0.9)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Return gate marker (West / previous zone)
    if (m.backExit && this.isRevealed(m.backExit.col, m.backExit.row)) {
      const bp = toScreen(m.backExit.col, m.backExit.row);
      const r = (4 + slow * 1.1) * unit;
      ctx.beginPath();
      ctx.moveTo(bp.x, bp.y - r * 0.72);
      ctx.lineTo(bp.x + r, bp.y);
      ctx.lineTo(bp.x, bp.y + r * 0.72);
      ctx.lineTo(bp.x - r, bp.y);
      ctx.closePath();
      ctx.fillStyle = '#5ee2ff';
      ctx.fill();
      ctx.strokeStyle = '#0c3648';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Boss marker
    if (m.boss && this.isRevealed(m.boss.col, m.boss.row)) {
      const bp = toScreen(m.boss.col, m.boss.row);
      ctx.fillStyle = '#ff3b3b';
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, (3.8 + pulse * 1.2) * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffe294';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Forward exit gate (or edge directional pointer in exact isometric screen direction!)
    const sp = toScreen(m.stairs.col, m.stairs.row);
    const inView = sp.x >= ix + 4 && sp.x <= ix + v.w - 4 && sp.y >= iy + 4 && sp.y <= iy + v.h - 4;
    const stairsColor = m.stairs.locked ? '#ff5252' : '#ffd740';
    if (inView) {
      const r = (5 + slow * 1.4) * unit;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - r * 0.75);
      ctx.lineTo(sp.x + r, sp.y);
      ctx.lineTo(sp.x, sp.y + r * 0.75);
      ctx.lineTo(sp.x - r, sp.y);
      ctx.closePath();
      ctx.fillStyle = stairsColor;
      ctx.fill();
      ctx.strokeStyle = m.stairs.locked ? '#4a0d0d' : '#5a4208';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      const cx = ix + v.w / 2;
      const cy = iy + v.h / 2;
      const ang = Math.atan2(sp.y - cy, sp.x - cx);
      const reach = Math.min(
        (v.w / 2 - 10) / Math.max(0.01, Math.abs(Math.cos(ang))),
        (v.h / 2 - 10) / Math.max(0.01, Math.abs(Math.sin(ang))),
      );
      const ax = cx + Math.cos(ang) * reach;
      const ay = cy + Math.sin(ang) * reach;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.globalAlpha = 0.7 + slow * 0.3;
      ctx.fillStyle = stairsColor;
      ctx.fill();
      ctx.strokeStyle = '#1a1326';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }

    // Player marker + exact isometric facing chevron
    const pp = toScreen(m.playerCol, m.playerRow);
    const pr = (3.0 + pulse * 0.8) * unit;
    if (m.facingCol !== undefined && m.facingRow !== undefined) {
      // Project world facing (dCol, dRow) into the exact same 2:1 isometric screen angle!
      const sfx = m.facingCol - m.facingRow;
      const sfy = (m.facingCol + m.facingRow) * 0.5;
      if (Math.hypot(sfx, sfy) > 0.01) {
        const ang = Math.atan2(sfy, sfx);
        ctx.save();
        ctx.translate(pp.x, pp.y);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(pr + 5.5 * unit, 0);
        ctx.lineTo(pr + 0.5 * unit, -3.2 * unit);
        ctx.lineTo(pr + 0.5 * unit, 3.2 * unit);
        ctx.closePath();
        ctx.fillStyle = '#fff5cc';
        ctx.fill();
        ctx.strokeStyle = 'rgba(10,12,22,0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, pr + 1.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, pr, 0, Math.PI * 2);
    ctx.fillStyle = CLASS_COLOR[m.classId] ?? '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Soft inner vignette so the corner radar sits cleanly inside its frame
    if (corner) {
      const vig = ctx.createRadialGradient(
        ix + v.w / 2,
        iy + v.h / 2,
        Math.min(v.w, v.h) * 0.38,
        ix + v.w / 2,
        iy + v.h / 2,
        Math.max(v.w, v.h) * 0.65,
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(6,8,16,0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(ix, iy, v.w, v.h);
    }

    ctx.restore();
  }
}
