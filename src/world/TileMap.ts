import { TILE_SIZE } from '../core/Grid';
import { Sprites, WallTiles, PropTiles } from '../core/Sprites';
import { drawContained } from '../core/renderUtils';
import type { Camera } from '../core/Camera';
import { generateDungeon, type Room, type FountainPlacement, type SealedDoorTile } from './DungeonGenerator';

export const TILE = {
  FLOOR: 0,
  PATH: 1,
  WALL: 2,
  CRATE: 3,
  COLUMN: 4,
} as const;

const TILE_SPRITE: Record<number, HTMLImageElement> = {
  [TILE.FLOOR]: Sprites.floor,
  [TILE.PATH]: Sprites.path,
  [TILE.CRATE]: Sprites.crate,
};

// Most floor/path tiles use the plain sprite - a handful of positions (picked deterministically
// from their coordinates, not per-frame randomness) get a texture variant instead, so a big room
// doesn't read as one flat tile stamped out identically everywhere. Wall tiles use the same
// position-hash trick for their own texture variety (see wallSprites() below), on top of real
// neighbor-based autotiling.
const FLOOR_VARIANTS = [Sprites.floorB, Sprites.floorC, Sprites.floorD];

export function positionHash(col: number, row: number): number {
  const h = (col * 131 + row * 977) ^ (col * 17);
  return Math.abs(h) % 100;
}

function pick(variants: HTMLImageElement[], col: number, row: number): HTMLImageElement {
  return variants[positionHash(col, row) % variants.length];
}

function tileSprite(col: number, row: number, type: number): HTMLImageElement {
  const hash = positionHash(col, row);
  if (type === TILE.FLOOR && hash < 24) {
    return FLOOR_VARIANTS[hash % FLOOR_VARIANTS.length];
  }
  return TILE_SPRITE[type];
}

// Body row - the flat "roof" of a wall segment, used wherever a wall tile isn't the one
// directly facing a floor/path tile. wall.png (wall_mid.png) doubles as this set's "mid" piece.
const WALL_BODY_VARIANTS = [WallTiles.left, Sprites.wall, WallTiles.right];
// Top-cap row - the "front face" of the wall, used wherever a wall tile's south neighbor is
// floor/path (the tile the player actually walks up to and reads as a vertical surface).
const WALL_CAP_VARIANTS = [WallTiles.topLeft, WallTiles.topMid, WallTiles.topRight];
// Straight vertical side-column pieces, for a wall tile whose only open orthogonal neighbor is
// to one side (a room's west or east border). edgeLeft/edgeRight are confirmed interchangeable
// for either side; edgeMidLeft/edgeMidRight are each correctly sided to the open direction.
const WALL_SIDE_VARIANTS_WEST = [WallTiles.edgeLeft, WallTiles.edgeRight, WallTiles.edgeMidLeft];
const WALL_SIDE_VARIANTS_EAST = [WallTiles.edgeLeft, WallTiles.edgeRight, WallTiles.edgeMidRight];
// Milestone 3 ("Level Dressing & Hazards") - wall banner colors, selected by a second hash.
// Yellow is reserved exclusively for the stairs breadcrumb trail (wayfinding/balance milestone)
// so it never collides with a random decorative banner elsewhere on the floor - the decorative
// pool below is a 3-way pick, not 4.
const DECORATIVE_BANNER_SPRITES = [WallTiles.bannerRed, WallTiles.bannerBlue, WallTiles.bannerGreen];

function isOpenNeighbor(map: TileMap, col: number, row: number): boolean {
  return map.tileAt(col, row) !== TILE.WALL;
}

/**
 * Picks which sprite(s) render a WALL tile, based on which of its neighbors are floor/path
 * (autotiling) - see CREDITS.txt's "Milestone 2 (Autotiled Walls)" section for the full mapping
 * this implements and how it was visually verified. Returns 1-2 layers to draw back-to-front:
 * a fully-opaque body backdrop (always safe to draw first) plus an optional partially-
 * transparent overlay (cap/side/corner trim) that only paints the part of the tile that reads
 * as "facing" a neighboring floor/path tile.
 */
function wallSprites(map: TileMap, col: number, row: number): HTMLImageElement[] {
  // Literal map edge: outer-boundary pieces are position-based, not neighbor-based, and take
  // priority over everything else. No south-facing outer piece exists in this pack (confirmed
  // gap, see CREDITS.txt), so only the west/east columns and their two north corners get this
  // treatment - the map's south edge falls through to regular body/cap autotiling instead.
  if (col === 0) {
    if (row === 0) return [WallTiles.outerTopLeft];
    return [pick([WallTiles.outerFrontLeft, WallTiles.outerMidLeft], col, row)];
  }
  if (col === map.width - 1) {
    if (row === 0) return [WallTiles.outerTopRight];
    return [pick([WallTiles.outerFrontRight, WallTiles.outerMidRight], col, row)];
  }

  const north = isOpenNeighbor(map, col, row - 1);
  const south = isOpenNeighbor(map, col, row + 1);
  const east = isOpenNeighbor(map, col + 1, row);
  const west = isOpenNeighbor(map, col - 1, row);
  const openCount = (north ? 1 : 0) + (south ? 1 : 0) + (east ? 1 : 0) + (west ? 1 : 0);
  const backdrop = pick(WALL_BODY_VARIANTS, col, row);

  if (openCount === 0) {
    // A literal room corner (e.g. a rectangle's 4 corners) has no orthogonal floor neighbor at
    // all - the floor is only diagonally adjacent - so it needs its own convex-corner check.
    const northEast = isOpenNeighbor(map, col + 1, row - 1);
    const northWest = isOpenNeighbor(map, col - 1, row - 1);
    const southEast = isOpenNeighbor(map, col + 1, row + 1);
    const southWest = isOpenNeighbor(map, col - 1, row + 1);
    if (southEast) return [backdrop, WallTiles.edgeTopLeft];
    if (southWest) return [backdrop, WallTiles.edgeTopRight];
    if (northEast) return [backdrop, WallTiles.edgeBottomLeft];
    if (northWest) return [backdrop, WallTiles.edgeBottomRight];
    return [backdrop];
  }

  if (openCount === 1) {
    if (south) return [backdrop, pick(WALL_CAP_VARIANTS, col, row)];
    if (east) return [backdrop, pick(WALL_SIDE_VARIANTS_WEST, col, row)];
    if (west) return [backdrop, pick(WALL_SIDE_VARIANTS_EAST, col, row)];
    return [backdrop]; // North open only - this pack has no dedicated "back face" piece.
  }

  // openCount >= 2: either a T-junction (a corridor punching into a straight wall run) or an
  // inner/concave room corner (an L-shape or Plus-shape bend). No distinct concave-corner piece
  // exists in this pack (confirmed open question, see CREDITS.txt), so the T-junction pieces
  // double for both roles - verified in-engine to produce no seams either way, only a cosmetic
  // notch-direction choice. Two of the four (tshapeBottomLeft/Right) are only partially opaque
  // (same stub-plus-band footprint as edgeBottomLeft/Right, confirmed by alpha-channel dump, not
  // assumed from the other two being fully opaque), so this always layers them over the body
  // backdrop like every other overlay - an in-engine screenshot caught the transparent gap this
  // produced when first implemented without the backdrop.
  if (!north) return [backdrop, pick([WallTiles.tshapeBottomLeft, WallTiles.tshapeBottomRight], col, row)];
  if (!south) return [backdrop, pick([WallTiles.tshapeLeft, WallTiles.tshapeRight], col, row)];
  if (!east) return [backdrop, WallTiles.tshapeRight];
  return [backdrop, WallTiles.tshapeLeft];
}

/** A WALL tile is a "cap" tile when its south neighbor is open (floor/path) - the front-facing
 * row a player actually walks up to. This is also the only wall-facing this pack's art supports
 * for dressing (no south-facing cap sprite exists), so banners/column_wall/fountains all target
 * this same category. */
function isCapTile(map: TileMap, col: number, row: number): boolean {
  return map.tileAt(col, row) === TILE.WALL && isOpenNeighbor(map, col, row + 1);
}

/** Eligible trail-wall tile (wayfinding/balance milestone, Part A): a WALL cap tile (south
 * neighbor open) whose south neighbor is specifically PATH, not FLOOR - the concrete rule for
 * "only on corridor walls, never inside rooms" - plus the same straight-run-of-3 guard the
 * regular dressing eligibility check above uses, so a trail banner never lands on a corner or
 * T-junction stub. */
function isTrailEligibleTile(map: TileMap, col: number, row: number): boolean {
  if (!isCapTile(map, col, row)) return false;
  if (map.tileAt(col, row + 1) !== TILE.PATH) return false;
  return isCapTile(map, col - 1, row) && isCapTile(map, col + 1, row);
}

/** Shared wall-dressing roll (Part 2): hash < 4% banner (color from a second hash mod 3, the
 * decorative pool), 4% <= hash < 7% column_wall, otherwise no dressing - one roll per tile so a
 * banner and a wall-column never compete for the same spot. */
function wallDressingRoll(
  col: number,
  row: number,
): { kind: 'banner'; colorIndex: number } | { kind: 'columnWall' } | null {
  const hash = positionHash(col, row);
  if (hash < 4) {
    const colorIndex = Math.abs(col * 733 + row * 193) % DECORATIVE_BANNER_SPRITES.length;
    return { kind: 'banner', colorIndex };
  }
  if (hash < 7) return { kind: 'columnWall' };
  return null;
}

/** Eligibility + minimum-spacing guard for the shared wall-dressing roll above, plus the
 * stairs-trail override (wayfinding/balance milestone): the tile must be a cap tile that's part
 * of a straight run (west/east neighbors also cap tiles, keeping dressing off
 * corners/T-junctions/corridor-punch stubs). If this tile is a trail breadcrumb, it always wins
 * with a forced yellow banner regardless of what the normal roll would have produced; otherwise
 * neither neighbor may have already rolled dressing of its own (recomputed on the fly, no stored
 * state needed). */
function wallDressing(
  map: TileMap,
  col: number,
  row: number,
): { kind: 'banner'; sprite: HTMLImageElement } | { kind: 'columnWall' } | null {
  if (!isCapTile(map, col, row) || !isCapTile(map, col - 1, row) || !isCapTile(map, col + 1, row)) return null;
  if (map.isTrail(col, row)) return { kind: 'banner', sprite: WallTiles.bannerYellow };
  const roll = wallDressingRoll(col, row);
  if (!roll) return null;
  if (wallDressingRoll(col - 1, row) || wallDressingRoll(col + 1, row)) return null;
  if (roll.kind === 'columnWall') return roll;
  return { kind: 'banner', sprite: DECORATIVE_BANNER_SPRITES[roll.colorIndex] };
}

// Native pixel footprint of column.png/column_wall.png - 16x48 (3 tiles tall), confirmed via
// CREDITS.txt's Milestone 3 art verification, not a flat single-tile sprite like every other
// prop in this file. Drawn bottom-anchored, same tall-sprite technique already used for
// knight_m/ogre in Enemy.ts/Player.ts.
const COLUMN_NATIVE_W = 16;
const COLUMN_NATIVE_H = 48;
const COLUMN_DRAW_SCALE = TILE_SIZE / COLUMN_NATIVE_W;

/** Draws a 3-tile-tall prop (column.png or column_wall.png) bottom-anchored on the tile at
 * screen position (x,y) - its bottom edge sits flush with this tile's bottom edge and it
 * extends upward over the 2 tiles north of it. column_wall uses this to fully replace (not
 * overlay) the cap tile's normal autotiled render plus the 2 wall-body tiles above it - it
 * bakes its own full wall backdrop in, so drawing both would show two stone textures stacked. */
function drawTallProp(ctx: CanvasRenderingContext2D, sprite: HTMLImageElement, x: number, y: number) {
  if (!sprite.complete || sprite.naturalWidth === 0) return;
  const w = COLUMN_NATIVE_W * COLUMN_DRAW_SCALE;
  const h = COLUMN_NATIVE_H * COLUMN_DRAW_SCALE;
  ctx.drawImage(sprite, x - w / 2, y + TILE_SIZE / 2 - h, w, h);
}

const FOUNTAIN_FRAME_TIME = 0.13; // AnimationClip's default cadence - no custom timing needed.
const FOUNTAIN_MID_FRAMES: Record<'blue' | 'red', HTMLImageElement[]> = {
  blue: [WallTiles.fountainMidBlueF0, WallTiles.fountainMidBlueF1, WallTiles.fountainMidBlueF2],
  red: [WallTiles.fountainMidRedF0, WallTiles.fountainMidRedF1, WallTiles.fountainMidRedF2],
};
const FOUNTAIN_BASIN_FRAMES: Record<'blue' | 'red', HTMLImageElement[]> = {
  blue: [WallTiles.fountainBasinBlueF0, WallTiles.fountainBasinBlueF1, WallTiles.fountainBasinBlueF2],
  red: [WallTiles.fountainBasinRedF0, WallTiles.fountainBasinRedF1, WallTiles.fountainBasinRedF2],
};

/** Fountains animate continuously regardless of game state (purely cosmetic, never gameplay-
 * synced), so this ticks off wall-clock time instead of threading a dt-accumulated timer through
 * the tile-render call chain - same reasoning as the torch-flicker effect in GameplayScene. */
function fountainFrame(frames: HTMLImageElement[]): HTMLImageElement {
  const elapsed = performance.now() / 1000;
  return frames[Math.floor(elapsed / FOUNTAIN_FRAME_TIME) % frames.length];
}

/** Skull decals (Part 5): 3% of eligible FLOOR tiles at depth 1-2, ramping to 6% by depth 6+. */
function skullDensity(depth: number): number {
  if (depth <= 2) return 3;
  return Math.min(6, 3 + (depth - 2) * 0.75);
}

function shouldDrawSkull(col: number, row: number, depth: number): boolean {
  // Different offset than the plain positionHash(col,row) used for floor-texture variants above,
  // so skull placement doesn't correlate with which floor variant a tile happens to use.
  const hash = positionHash(col + 541, row + 877);
  return hash < skullDensity(depth);
}

export class TileMap {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  private tiles: number[][];
  private fountainByWall = new Map<string, FountainPlacement>();
  private fountainByTop = new Map<string, FountainPlacement>();
  private fountainByBasin = new Map<string, FountainPlacement>();
  private trail = new Set<string>();
  // --- Boss-arena seal (milestone 4) - inert (acts like a normal corridor) until armDoors()
  // is called, so the door only appears/blocks once the player actually enters the arena. ---
  private sealedDoors = new Map<string, SealedDoorTile['side']>();
  private doorFrames = new Map<string, 'left' | 'right' | 'top'>();
  private doorsArmed = false;
  private doorsOpen = false;

  constructor(layout: number[][], fountains: FountainPlacement[] = [], depth = 1) {
    this.tiles = layout;
    this.height = layout.length;
    this.width = layout[0]?.length ?? 0;
    this.depth = depth;
    for (const f of fountains) {
      this.fountainByWall.set(`${f.wallCol},${f.wallRow}`, f);
      this.fountainByTop.set(`${f.wallCol},${f.wallRow - 1}`, f);
      this.fountainByBasin.set(`${f.basinCol},${f.basinRow}`, f);
    }
  }

  tileAt(col: number, row: number): number {
    if (row < 0 || row >= this.height || col < 0 || col >= this.width) return TILE.WALL;
    return this.tiles[row][col];
  }

  isWalkable(col: number, row: number): boolean {
    if (this.doorsArmed && !this.doorsOpen && this.sealedDoors.has(`${col},${row}`)) return false;
    const t = this.tileAt(col, row);
    return t === TILE.FLOOR || t === TILE.PATH;
  }

  /** Registers the boss arena's corridor-connection tile(s) (milestone 4) - inert until
   * `armDoors()`, see that method's doc comment. */
  setSealedDoors(tiles: SealedDoorTile[]) {
    this.sealedDoors.clear();
    this.doorFrames.clear();
    for (const t of tiles) {
      this.sealedDoors.set(`${t.col},${t.row}`, t.side);
      // A door in a horizontal wall (the room's north/south edge) gets vertical jamb posts to
      // its left/right; a door in a vertical wall (east/west edge) gets a lintel cap above it -
      // this pack has no equivalent "side" piece for that orientation.
      if (t.side === 'north' || t.side === 'south') {
        this.doorFrames.set(`${t.col - 1},${t.row}`, 'left');
        this.doorFrames.set(`${t.col + 1},${t.row}`, 'right');
      } else {
        this.doorFrames.set(`${t.col},${t.row - 1}`, 'top');
      }
    }
  }

  /** Seals the registered door tiles shut (non-walkable, rendered as doors_leaf_closed) - called
   * once, the frame the player first crosses into the boss arena's bounds. */
  armDoors() {
    this.doorsArmed = true;
  }

  /** Unseals the door (walkable again, rendered as doors_leaf_open) - called once, on boss death. */
  openDoors() {
    this.doorsOpen = true;
  }

  /** Render-only lookup for a sealed-door tile - undefined before armDoors() so an un-entered
   * arena's corridor still renders as a plain, unremarkable path. */
  sealedDoorAt(col: number, row: number): { open: boolean } | undefined {
    if (!this.doorsArmed || !this.sealedDoors.has(`${col},${row}`)) return undefined;
    return { open: this.doorsOpen };
  }

  /** Render-only lookup for a door-frame overlay tile (a WALL tile immediately beside a sealed
   * door) - same armed-gating as sealedDoorAt above. */
  doorFrameAt(col: number, row: number): 'left' | 'right' | 'top' | undefined {
    if (!this.doorsArmed) return undefined;
    return this.doorFrames.get(`${col},${row}`);
  }

  fountainAtWall(col: number, row: number): FountainPlacement | undefined {
    return this.fountainByWall.get(`${col},${row}`);
  }

  fountainAtTop(col: number, row: number): FountainPlacement | undefined {
    return this.fountainByTop.get(`${col},${row}`);
  }

  fountainAtBasin(col: number, row: number): FountainPlacement | undefined {
    return this.fountainByBasin.get(`${col},${row}`);
  }

  /** Sets the stairs breadcrumb trail (wayfinding/balance milestone, Part A) - a set of WALL
   * tile positions that render a forced yellow banner, computed once per floor load by
   * `computeStairsTrail` below. */
  setTrail(trail: Set<string>) {
    this.trail = trail;
  }

  isTrail(col: number, row: number): boolean {
    return this.trail.has(`${col},${row}`);
  }

  /** Visits every tile with its grid position and type, in no particular order. */
  forEachTile(visit: (col: number, row: number, type: number) => void) {
    for (let row = 0; row < this.height; row++) {
      for (let col = 0; col < this.width; col++) {
        visit(col, row, this.tiles[row][col]);
      }
    }
  }
}

/** Draws one flat tile, centered on the camera's projected (col,row) point. Wall tiles need the
 * full map to pick their autotiled sprite(s) from their neighbors; every other tile type is
 * self-contained. */
export function renderTileAt(ctx: CanvasRenderingContext2D, camera: Camera, map: TileMap, col: number, row: number, type: number) {
  const { x, y } = camera.worldToScreen(col, row);

  // Boss-arena sealed door (milestone 4) - takes priority over this tile's normal FLOOR/PATH
  // render once armed, same "overlay replaces the plain tile" approach as the fountain pieces.
  const door = map.sealedDoorAt(col, row);
  if (door) {
    const underlying = tileSprite(col, row, type);
    if (underlying && underlying.complete && underlying.naturalWidth > 0) {
      ctx.drawImage(underlying, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
    }
    const leaf = door.open ? PropTiles.doorLeafOpen : PropTiles.doorLeafClosed;
    if (leaf.complete && leaf.naturalWidth > 0) {
      ctx.drawImage(leaf, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
    }
    return;
  }

  if (type === TILE.WALL) {
    // Fountain overlays (Part 3) take priority over everything else on a WALL tile - the
    // mid/top frames fully replace the normal autotiled render at their exact position.
    const fountainTop = map.fountainAtTop(col, row);
    if (fountainTop) {
      ctx.drawImage(WallTiles.fountainTop1, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
      return;
    }
    const fountainMid = map.fountainAtWall(col, row);
    if (fountainMid) {
      const sprite = fountainFrame(FOUNTAIN_MID_FRAMES[fountainMid.color]);
      ctx.drawImage(sprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
      return;
    }

    const dressing = wallDressing(map, col, row);
    if (dressing?.kind === 'columnWall') {
      // Replaces rather than overlays - column_wall bakes its own full wall-body backdrop in
      // (see CREDITS.txt), so the normal wallSprites() draw below is skipped entirely here.
      drawTallProp(ctx, PropTiles.columnWall, x, y);
      return;
    }

    for (const sprite of wallSprites(map, col, row)) {
      if (sprite && sprite.complete && sprite.naturalWidth > 0) {
        ctx.drawImage(sprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
      }
    }
    if (dressing?.kind === 'banner') {
      const banner = dressing.sprite;
      if (banner.complete && banner.naturalWidth > 0) {
        ctx.drawImage(banner, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
      }
    }
    // Boss-arena door frame (milestone 4) - an overlay on top of this wall tile's normal
    // autotiled render (not a replacement), so it needs no special-case in wallSprites() above.
    const doorFrame = map.doorFrameAt(col, row);
    if (doorFrame) {
      const frameSprite =
        doorFrame === 'left' ? PropTiles.doorFrameLeft : doorFrame === 'right' ? PropTiles.doorFrameRight : PropTiles.doorFrameTop;
      if (frameSprite.complete && frameSprite.naturalWidth > 0) {
        ctx.drawImage(frameSprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
      }
    }
    return;
  }

  if (type === TILE.COLUMN) {
    // Column art is taller than a flat floor tile (a real prop, not ground texture), same
    // approach as CRATE below - draw the floor underneath first, then the tall column on top.
    const floorSprite = tileSprite(col, row, TILE.FLOOR);
    if (floorSprite.complete && floorSprite.naturalWidth > 0) {
      ctx.drawImage(floorSprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
    }
    drawTallProp(ctx, PropTiles.column, x, y);
    return;
  }

  const sprite = tileSprite(col, row, type);
  if (!sprite || !sprite.complete || sprite.naturalWidth === 0) return;
  if (type === TILE.CRATE) {
    // Crate art is taller than a flat floor tile (a real prop, not ground texture), so
    // draw the floor underneath first, then contain-fit the crate anchored at the bottom.
    const floorSprite = tileSprite(col, row, TILE.FLOOR);
    if (floorSprite.complete && floorSprite.naturalWidth > 0) {
      ctx.drawImage(floorSprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
    }
    drawContained(ctx, sprite, x - TILE_SIZE / 2, y - TILE_SIZE * 1.3, TILE_SIZE, TILE_SIZE * 1.3);
    return;
  }
  ctx.drawImage(sprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);

  const fountainBasin = map.fountainAtBasin(col, row);
  if (fountainBasin) {
    const basinSprite = fountainFrame(FOUNTAIN_BASIN_FRAMES[fountainBasin.color]);
    ctx.drawImage(basinSprite, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
  } else if (type === TILE.FLOOR && shouldDrawSkull(col, row, map.depth)) {
    // Floor tiles only, never PATH (Part 5) - keeps corridors visually clean so a trap's
    // telegraph animation never competes with ground clutter. Anchored low/small (~60% tile
    // size) so it reads as ground detritus, not a floating prop.
    drawContained(ctx, PropTiles.skull, x - TILE_SIZE * 0.3, y - TILE_SIZE * 0.1, TILE_SIZE * 0.6, TILE_SIZE * 0.6);
  }
}

/** Casts a soft shadow from a wall into the floor tile directly below it, so flat tiles
 * read as having depth instead of two flush sprites meeting at a hard seam. */
export function renderWallShadows(ctx: CanvasRenderingContext2D, camera: Camera, map: TileMap) {
  map.forEachTile((col, row, type) => {
    if (type === TILE.WALL) return;
    if (map.tileAt(col, row - 1) !== TILE.WALL) return;
    const { x, y } = camera.worldToScreen(col, row);
    const top = y - TILE_SIZE / 2;
    const shadowHeight = TILE_SIZE * 0.45;
    const grad = ctx.createLinearGradient(x, top, x, top + shadowHeight);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - TILE_SIZE / 2, top, TILE_SIZE, shadowHeight);
  });
}

/** Finds the closest walkable tile to (col,row), spiralling outward ring by ring. Used as a
 * defense-in-depth guard for spawn/stairs placement - the dungeon generator already keeps
 * obstacles off room centers, but this ensures a bad roll can never place something solid
 * under the player or the stairs. */
export function findNearestWalkable(map: TileMap, col: number, row: number): { col: number; row: number } {
  if (map.isWalkable(col, row)) return { col, row };
  for (let radius = 1; radius <= 8; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const c = col + dx;
        const r = row + dy;
        if (map.isWalkable(c, r)) return { col: c, row: r };
      }
    }
  }
  return { col, row };
}

/** BFS shortest path (4-directional, over walkable FLOOR+PATH tiles) from `start` to `end`,
 * returning the tile-by-tile path inclusive of both endpoints, or an empty array if no path
 * exists. Shared infrastructure for the stairs breadcrumb trail below - the same kind of graph
 * walk the corridor-connectivity rework also reasons about, just run once per floor load. */
function findShortestPath(
  map: TileMap,
  start: { col: number; row: number },
  end: { col: number; row: number },
): { col: number; row: number }[] {
  const key = (c: number, r: number) => `${c},${r}`;
  const startKey = key(start.col, start.row);
  const endKey = key(end.col, end.row);
  const parent = new Map<string, string>();
  const visited = new Set<string>([startKey]);
  const queue: { col: number; row: number }[] = [start];
  let found = startKey === endKey;

  for (let qi = 0; qi < queue.length && !found; qi++) {
    const cur = queue[qi];
    const neighbors = [
      { col: cur.col + 1, row: cur.row },
      { col: cur.col - 1, row: cur.row },
      { col: cur.col, row: cur.row + 1 },
      { col: cur.col, row: cur.row - 1 },
    ];
    for (const next of neighbors) {
      const nextKey = key(next.col, next.row);
      if (visited.has(nextKey) || !map.isWalkable(next.col, next.row)) continue;
      visited.add(nextKey);
      parent.set(nextKey, key(cur.col, cur.row));
      queue.push(next);
      if (nextKey === endKey) {
        found = true;
        break;
      }
    }
  }

  if (!found) return [];
  const path: { col: number; row: number }[] = [end];
  let curKey = endKey;
  while (curKey !== startKey) {
    const prevKey = parent.get(curKey);
    if (!prevKey) break;
    const [c, r] = prevKey.split(',').map(Number);
    path.push({ col: c, row: r });
    curKey = prevKey;
  }
  path.reverse();
  return path;
}

// How far along the path (in tiles) a breadcrumb search window looks on either side of its
// target interval point - "a couple of tiles" per the milestone doc.
const TRAIL_SEARCH_WINDOW = 2;
// Place a breadcrumb every 4 tiles of path distance, per the milestone doc.
const TRAIL_INTERVAL = 4;

/** Computes the stairs breadcrumb trail (wayfinding/balance milestone, Part A): runs the
 * shortest-path walk above from the player's spawn tile to the stairs tile, then every 4 tiles
 * of path distance looks for the nearest eligible trail-wall tile within a couple of tiles of
 * that point and marks it. Skips a breadcrumb interval entirely if no eligible tile is found
 * nearby, rather than forcing a placement that breaks the cap-tile/straight-run rule. Call once
 * per floor load (not per frame) and feed the result into `TileMap.setTrail`. */
export function computeStairsTrail(
  map: TileMap,
  start: { col: number; row: number },
  end: { col: number; row: number },
): Set<string> {
  const path = findShortestPath(map, start, end);
  const trail = new Set<string>();
  if (!path.length) return trail;

  for (let targetIdx = TRAIL_INTERVAL; targetIdx < path.length; targetIdx += TRAIL_INTERVAL) {
    const lo = Math.max(0, targetIdx - TRAIL_SEARCH_WINDOW);
    const hi = Math.min(path.length - 1, targetIdx + TRAIL_SEARCH_WINDOW);
    for (let i = lo; i <= hi; i++) {
      const tile = path[i];
      const wallRow = tile.row - 1;
      if (isTrailEligibleTile(map, tile.col, wallRow)) {
        trail.add(`${tile.col},${wallRow}`);
        break;
      }
    }
  }
  return trail;
}

export function createDungeonMap(depth = 1, forceBossArena = false): {
  map: TileMap;
  rooms: Room[];
  columns: { col: number; row: number }[];
  fountains: FountainPlacement[];
  traps: { col: number; row: number }[];
  roomEntrances: { col: number; row: number }[];
  bossArenaDoors: SealedDoorTile[];
} {
  const { layout, rooms, columns, fountains, traps, roomEntrances, bossArenaDoors } = generateDungeon(depth, forceBossArena);
  return { map: new TileMap(layout, fountains, depth), rooms, columns, fountains, traps, roomEntrances, bossArenaDoors };
}
