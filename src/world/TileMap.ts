import { ISO_HALF_H, ISO_HALF_W, ISO_TILE_H, ISO_TILE_W } from '../core/Grid';
import { BIOME_SPRITES, drawPropStripFrame, IsoCave, IsoDungeon, IsoForest, IsoPlains, IsoProps } from '../core/IsoSprites';
import type { Camera } from '../core/Camera';
import { generateDungeon, type Room, type FountainPlacement } from './DungeonGenerator';
import { generateOverworld } from './OverworldGenerator';
import { biomeForDepth, biomeIdForDepth, type BiomeId } from './Biomes';

export const TILE = {
  FLOOR: 0,
  PATH: 1,
  WALL: 2,
  CRATE: 3,
  COLUMN: 4,
  LANDMARK: 5,
} as const;

export type LandmarkKind = 'house_thatch' | 'house_tile' | 'house_ruin' | 'signpost' | 'well' | 'cart' | 'boulders_berry';

export interface Landmark {
  col: number;
  row: number;
  kind: LandmarkKind;
  footprintW: number;
  footprintH: number;
}

export function positionHash(col: number, row: number): number {
  const h = (col * 131 + row * 977) ^ (col * 17);
  return Math.abs(h) % 100;
}

function isOpenNeighbor(map: TileMap, col: number, row: number): boolean {
  return map.tileAt(col, row) !== TILE.WALL;
}

function isCapTile(map: TileMap, col: number, row: number): boolean {
  return map.tileAt(col, row) === TILE.WALL && isOpenNeighbor(map, col, row + 1);
}

/** Eligible trail-wall tile: a WALL cap tile bordering a PATH tile on a straight wall run. */
function isTrailEligibleTile(map: TileMap, col: number, row: number): boolean {
  if (!isCapTile(map, col, row)) return false;
  if (map.tileAt(col, row + 1) !== TILE.PATH) return false;
  return isCapTile(map, col - 1, row) && isCapTile(map, col + 1, row);
}

export class TileMap {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly biome: BiomeId;
  readonly landmarks: Landmark[];
  private tiles: number[][];
  private fountainByWall = new Map<string, FountainPlacement>();
  private fountainByTop = new Map<string, FountainPlacement>();
  private fountainByBasin = new Map<string, FountainPlacement>();
  private trail = new Set<string>();

  constructor(layout: number[][], fountains: FountainPlacement[] = [], depth = 1, landmarks: Landmark[] = []) {
    this.tiles = layout;
    this.height = layout.length;
    this.width = layout[0]?.length ?? 0;
    this.depth = depth;
    this.biome = biomeIdForDepth(depth);
    this.landmarks = landmarks;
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
    const t = this.tileAt(col, row);
    return t === TILE.FLOOR || t === TILE.PATH;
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

export interface IsoDrawable {
  depth: number;
  render(ctx: CanvasRenderingContext2D, camera: Camera): void;
}

/** Computes the tight grid bounding box visible inside the current isometric viewport. */
function visibleTileBounds(
  camera: Camera,
  map: TileMap,
  viewW: number,
  viewH: number,
): { minCol: number; maxCol: number; minRow: number; maxRow: number } {
  const pad = 220;
  const corners = [
    camera.screenToWorld(-pad, -pad),
    camera.screenToWorld(viewW + pad, -pad),
    camera.screenToWorld(-pad, viewH + pad),
    camera.screenToWorld(viewW + pad, viewH + pad),
  ];
  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;
  for (const c of corners) {
    if (c.col < minCol) minCol = c.col;
    if (c.col > maxCol) maxCol = c.col;
    if (c.row < minRow) minRow = c.row;
    if (c.row > maxRow) maxRow = c.row;
  }
  return {
    minCol: Math.max(0, Math.floor(minCol) - 1),
    maxCol: Math.min(map.width - 1, Math.ceil(maxCol) + 1),
    minRow: Math.max(0, Math.floor(minRow) - 1),
    maxRow: Math.min(map.height - 1, Math.ceil(maxRow) + 1),
  };
}

function hasOpenNearby(map: TileMap, col: number, row: number, radius = 2): boolean {
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      if (dc === 0 && dr === 0) continue;
      if (map.tileAt(col + dc, row + dr) !== TILE.WALL) return true;
    }
  }
  return false;
}

function biomeFloorSprite(biome: BiomeId, col: number, row: number, type: number): HTMLImageElement {
  const pack = BIOME_SPRITES[biome];
  if (type === TILE.PATH) return pack.path;
  const h = positionHash(col, row);
  if (pack.floors.length === 4) {
    if (h < 54) return pack.floors[0];
    if (h < 72) return pack.floors[1];
    if (h < 88) return pack.floors[2];
    return pack.floors[3];
  }
  return pack.floors[h < 68 ? 0 : 1 % pack.floors.length];
}

function landmarkSprite(kind: LandmarkKind): { img: HTMLImageElement; width: number; bottomPad: number; shadowRx: number } {
  switch (kind) {
    case 'house_thatch':
      return { img: IsoPlains.houseThatch, width: 205, bottomPad: 44, shadowRx: 78 };
    case 'house_tile':
      return { img: IsoPlains.houseTile, width: 210, bottomPad: 44, shadowRx: 80 };
    case 'house_ruin':
      return { img: IsoPlains.houseRuin, width: 196, bottomPad: 42, shadowRx: 74 };
    case 'well':
      return { img: IsoPlains.well, width: 86, bottomPad: 20, shadowRx: 32 };
    case 'cart':
      return { img: IsoPlains.cart, width: 108, bottomPad: 22, shadowRx: 42 };
    case 'signpost':
      return { img: IsoPlains.signpost, width: 64, bottomPad: 16, shadowRx: 18 };
    case 'boulders_berry':
      return { img: IsoPlains.bouldersBerry, width: 92, bottomPad: 20, shadowRx: 36 };
  }
}

function drawGroundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha = 0.32) {
  ctx.save();
  ctx.fillStyle = `rgba(10, 20, 12, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpriteBottomAnchored(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement,
  x: number,
  bottomY: number,
  targetW: number,
) {
  if (!sprite.complete || sprite.naturalWidth === 0) return;
  const scale = targetW / sprite.naturalWidth;
  const h = sprite.naturalHeight * scale;
  ctx.drawImage(sprite, x - targetW / 2, bottomY - h, targetW, h);
}

/**
 * Pass 1 (flat isometric ground): draws all visible 2:1 diamond floor/path tiles plus
 * biome ground decals and darkened earth beneath border walls, back-to-front.
 */
export function renderIsoGround(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  map: TileMap,
  viewW: number,
  viewH: number,
) {
  const { minCol, maxCol, minRow, maxRow } = visibleTileBounds(camera, map, viewW, viewH);
  const drawW = ISO_TILE_W + 1.5;
  const drawH = ISO_TILE_H + 1.5;
  const biome = map.biome;
  const biomeCfg = biomeForDepth(map.depth);
  const pack = BIOME_SPRITES[biome];

  const minSum = minCol + minRow;
  const maxSum = maxCol + maxRow;
  for (let sum = minSum; sum <= maxSum; sum++) {
    const cStart = Math.max(minCol, sum - maxRow);
    const cEnd = Math.min(maxCol, sum - minRow);
    for (let col = cStart; col <= cEnd; col++) {
      const row = sum - col;
      const type = map.tileAt(col, row);
      const isBorderWall = type === TILE.WALL && hasOpenNearby(map, col, row, 2);
      if (type === TILE.WALL && !isBorderWall) continue;

      const { x, y } = camera.worldToScreen(col, row);
      const floorImg = isBorderWall ? pack.floors[0] : biomeFloorSprite(biome, col, row, type === TILE.LANDMARK ? TILE.FLOOR : type);
      if (floorImg.complete && floorImg.naturalWidth > 0) {
        ctx.drawImage(floorImg, x - drawW / 2, y - drawH / 2, drawW, drawH);
      }

      if (isBorderWall) {
        ctx.fillStyle = biomeCfg.borderShade;
        ctx.beginPath();
        ctx.moveTo(x, y - ISO_HALF_H - 0.5);
        ctx.lineTo(x + ISO_HALF_W + 0.5, y);
        ctx.lineTo(x, y + ISO_HALF_H + 0.5);
        ctx.lineTo(x - ISO_HALF_W - 0.5, y);
        ctx.closePath();
        ctx.fill();
      } else if (type === TILE.FLOOR && !map.fountainAtBasin(col, row)) {
        const decalHash = positionHash(col + 541, row + 877);
        if (decalHash < 6 && pack.decals.length > 0) {
          const decal = pack.decals[decalHash % pack.decals.length];
          drawSpriteBottomAnchored(ctx, decal, x, y + 12, biome === 'forest' ? 52 : 44);
        }
      }
    }
  }
}

/**
 * Collects every visible tall isometric world structure (biome trees/cliffs/castle walls,
 * houses & village landmarks, columns, crates, fountains, and wayfinding banners) as
 * depth-sortable drawables so characters walk cleanly behind and in front of them.
 */
export function collectIsoTileDrawables(
  camera: Camera,
  map: TileMap,
  viewW: number,
  viewH: number,
  playerCol: number,
  playerRow: number,
): IsoDrawable[] {
  const { minCol, maxCol, minRow, maxRow } = visibleTileBounds(camera, map, viewW, viewH);
  const out: IsoDrawable[] = [];
  const playerScreen = camera.worldToScreen(playerCol, playerRow);
  const playerDepth = playerCol + playerRow;
  const biome = map.biome;
  const biomeCfg = biomeForDepth(map.depth);
  const pack = BIOME_SPRITES[biome];

  // Village houses & multi-tile landmarks (depth-sorted cleanly with trees & characters)
  for (const lm of map.landmarks) {
    if (lm.col < minCol - 3 || lm.col > maxCol + 3 || lm.row < minRow - 3 || lm.row > maxRow + 3) continue;
    const spec = landmarkSprite(lm.kind);
    const depth = lm.col + lm.row + (lm.footprintW > 1 ? 0.55 : 0);
    out.push({
      depth,
      render(ctx, cam) {
        const { x, y } = cam.worldToScreen(lm.col, lm.row);
        const blocksPlayer =
          depth > playerDepth &&
          Math.abs(x - playerScreen.x) < spec.width * 0.48 &&
          y > playerScreen.y - 20 &&
          y < playerScreen.y + 170;
        ctx.save();
        if (blocksPlayer) ctx.globalAlpha = 0.4;
        drawGroundShadow(ctx, x, y + spec.bottomPad * 0.45, spec.shadowRx, spec.shadowRx * 0.44, 0.32);
        drawSpriteBottomAnchored(ctx, spec.img, x, y + spec.bottomPad, spec.width);
        ctx.restore();
      },
    });
  }

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const type = map.tileAt(col, row);
      const depth = col + row;

      // Trail wayfinding banner standing beside open-world roads or on dungeon walls
      if (type !== TILE.WALL && map.isTrail(col, row)) {
        out.push({
          depth: depth + 0.1,
          render(ctx, cam) {
            const { x, y } = cam.worldToScreen(col, row);
            drawGroundShadow(ctx, x, y + 10, 14, 7, 0.28);
            drawSpriteBottomAnchored(ctx, IsoProps.bannerYellow, x, y + 12, 58);
          },
        });
      }

      if (type === TILE.WALL) {
        if (!hasOpenNearby(map, col, row, 2)) continue;
        const isTrail = map.isTrail(col, row);
        const isFountainWall = !!map.fountainAtWall(col, row);
        const h = positionHash(col * 3 + 7, row * 5 + 11);
        const isDirectBorder = hasOpenNearby(map, col, row, 1);

        out.push({
          depth,
          render(ctx, cam) {
            const { x, y } = cam.worldToScreen(col, row);
            const blocksPlayer =
              depth > playerDepth &&
              Math.abs(x - playerScreen.x) < 76 &&
              y > playerScreen.y - 16 &&
              y < playerScreen.y + 135;

            ctx.save();
            if (blocksPlayer) ctx.globalAlpha = 0.36;

            if (biome === 'plains') {
              if (isTrail) {
                drawGroundShadow(ctx, x, y + 12, 34, 16, 0.3);
                drawSpriteBottomAnchored(ctx, IsoPlains.wallRuin, x, y + ISO_HALF_H, 86);
                drawSpriteBottomAnchored(ctx, IsoProps.bannerYellow, x, y + 6, 62);
              } else if (isFountainWall) {
                drawSpriteBottomAnchored(ctx, IsoPlains.wallRuin, x, y + ISO_HALF_H, 96);
              } else if (!isDirectBorder) {
                drawGroundShadow(ctx, x, y + 14, 42, 20, 0.34);
                drawSpriteBottomAnchored(ctx, h < 62 ? IsoPlains.wallTree : IsoPlains.wallPine, x, y + ISO_HALF_H + 4, 130);
              } else if (h < 38) {
                drawGroundShadow(ctx, x, y + 14, 40, 18, 0.34);
                drawSpriteBottomAnchored(ctx, IsoPlains.wallTree, x, y + ISO_HALF_H + 4, 124);
              } else if (h < 60) {
                drawGroundShadow(ctx, x, y + 14, 34, 16, 0.32);
                drawSpriteBottomAnchored(ctx, IsoPlains.wallPine, x, y + ISO_HALF_H + 4, 108);
              } else if (h < 78) {
                drawGroundShadow(ctx, x, y + 12, 38, 18, 0.3);
                drawSpriteBottomAnchored(ctx, IsoPlains.bushFlowers, x, y + ISO_HALF_H + 2, 104);
              } else if (h < 90) {
                drawGroundShadow(ctx, x, y + 14, 40, 18, 0.28);
                drawSpriteBottomAnchored(ctx, IsoPlains.wallHedge, x, y + ISO_HALF_H + 2, 98);
              } else {
                drawGroundShadow(ctx, x, y + 14, 42, 20, 0.28);
                drawSpriteBottomAnchored(ctx, IsoPlains.wallRuin, x, y + ISO_HALF_H + 2, 96);
              }
            } else if (biome === 'forest') {
              drawGroundShadow(ctx, x, y + 14, 42, 20, 0.38);
              if (isTrail) {
                drawSpriteBottomAnchored(ctx, IsoForest.wallTree, x, y + ISO_HALF_H + 4, 118);
                drawSpriteBottomAnchored(ctx, IsoProps.bannerYellow, x, y + 12, 58);
              } else if (h < 56) {
                drawSpriteBottomAnchored(ctx, IsoForest.wallTree, x, y + ISO_HALF_H + 4, 132);
              } else if (h < 84) {
                drawSpriteBottomAnchored(ctx, IsoForest.wallWillow, x, y + ISO_HALF_H + 4, 130);
              } else {
                drawSpriteBottomAnchored(ctx, IsoForest.decalFerns, x, y + ISO_HALF_H + 2, 96);
              }
            } else if (biome === 'cave') {
              drawGroundShadow(ctx, x, y + 14, 44, 20, 0.38);
              const caveWall = h < 34 ? IsoCave.wallCrystal : IsoCave.wallCliff;
              drawSpriteBottomAnchored(ctx, caveWall, x, y + ISO_HALF_H + 4, 106);
              if (isTrail) {
                drawSpriteBottomAnchored(ctx, IsoProps.bannerYellow, x, y + 6, 58);
              }
            } else {
              // Dungeon (Ancient Keep)
              drawGroundShadow(ctx, x, y + 14, 44, 20, 0.36);
              const dunWall = isDirectBorder && h < 22 ? IsoDungeon.wallTorch : IsoDungeon.wallBrick;
              drawSpriteBottomAnchored(ctx, dunWall, x, y + ISO_HALF_H + 4, 104);
              if (isTrail) {
                drawSpriteBottomAnchored(ctx, IsoProps.bannerYellow, x, y + 6, 58);
              } else if (isDirectBorder && h === 42) {
                drawSpriteBottomAnchored(ctx, IsoDungeon.banner, x, y + 8, 56);
              }
            }
            ctx.restore();
          },
        });
        continue;
      }

      if (type === TILE.COLUMN) {
        out.push({
          depth,
          render(ctx, cam) {
            const { x, y } = cam.worldToScreen(col, row);
            drawGroundShadow(ctx, x, y + 12, 28, 13, 0.36);
            drawSpriteBottomAnchored(ctx, pack.column, x, y + 18, biome === 'cave' ? 76 : 68);
          },
        });
        continue;
      }

      if (type === TILE.CRATE) {
        out.push({
          depth,
          render(ctx, cam) {
            const { x, y } = cam.worldToScreen(col, row);
            drawGroundShadow(ctx, x, y + 12, 28, 14, 0.34);
            drawSpriteBottomAnchored(ctx, pack.crate, x, y + 18, biome === 'forest' ? 78 : 66);
          },
        });
        continue;
      }

      const fountainBasin = map.fountainAtBasin(col, row);
      if (fountainBasin) {
        out.push({
          depth,
          render(ctx, cam) {
            const { x, y } = cam.worldToScreen(col, row);
            const nowSec = performance.now() / 1000;
            drawGroundShadow(ctx, x, y + 14, 40, 19, 0.34);
            const fIdx = Math.floor(nowSec * 10 + col * 3 + row) % IsoProps.fountain3d.frames;
            const fSize = 104;
            const drew3d = drawPropStripFrame(ctx, IsoProps.fountain3d, fIdx, x - fSize / 2, y + 26 - fSize, fSize, fSize);
            if (!drew3d) {
              drawSpriteBottomAnchored(ctx, pack.fountain, x, y + 20, 92);
            }
            const pulse = 0.5 + 0.5 * Math.sin(nowSec * 3.1 + col);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const grad = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 40);
            grad.addColorStop(0, `rgba(${biomeCfg.fountainGlowRgb}, ${0.22 + pulse * 0.16})`);
            grad.addColorStop(1, `rgba(${biomeCfg.fountainGlowRgb}, 0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.ellipse(x, y - 8, 40, 20, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          },
        });
      }
    }
  }
  return out;
}

/** Casts a soft shadow from a wall into the floor tile directly below it, so flat tiles
 * read as having depth instead of two flush sprites meeting at a hard seam. */
export function renderWallShadows(ctx: CanvasRenderingContext2D, camera: Camera, map: TileMap) {
  void ctx;
  void camera;
  void map;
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
export function findShortestPath(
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
  backPoint?: { col: number; row: number };
  forwardPoint?: { col: number; row: number };
  roadMarkers?: { col: number; row: number }[];
} {
  const biomeCfg = biomeForDepth(depth);
  if (biomeCfg.isOpenWorld) {
    const ow = generateOverworld(depth, biomeCfg.id, forceBossArena);
    return {
      map: new TileMap(ow.layout, ow.fountains, depth, ow.landmarks),
      rooms: ow.rooms,
      columns: ow.columns,
      fountains: ow.fountains,
      traps: ow.traps,
      roomEntrances: ow.roomEntrances,
      backPoint: ow.backPoint,
      forwardPoint: ow.forwardPoint,
      roadMarkers: ow.roadMarkers,
    };
  }
  const { layout, rooms, columns, fountains, traps, roomEntrances } = generateDungeon(depth, forceBossArena);
  return { map: new TileMap(layout, fountains, depth), rooms, columns, fountains, traps, roomEntrances };
}
