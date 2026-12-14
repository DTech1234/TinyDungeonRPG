import { TILE, type Landmark, type LandmarkKind } from './TileMap';
import type { Room, FountainPlacement } from './DungeonGenerator';
import type { BiomeId } from './Biomes';

function randInt(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min + 1));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface OverworldResult {
  layout: number[][];
  rooms: Room[];
  columns: { col: number; row: number }[];
  fountains: FountainPlacement[];
  traps: { col: number; row: number }[];
  roomEntrances: { col: number; row: number }[];
  landmarks: Landmark[];
  backPoint: { col: number; row: number };
  forwardPoint: { col: number; row: number };
  roadMarkers: { col: number; row: number }[];
}

/**
 * Generates an organic open-area fantasy zone (Plains, Forest, or wide Crystal Caverns)
 * with winding cobblestone/dirt roads connecting West (back to Depth-1) to East (forward to Depth+1),
 * branching side trails, village houses/landmarks, dense tree/bush groves, clearings, and shrines.
 */
export function generateOverworld(depth: number, biome: BiomeId, forceBossArena = false): OverworldResult {
  const mapW = Math.min(88, 58 + Math.floor((depth - 1) * 1.1));
  const mapH = Math.min(64, 44 + Math.floor((depth - 1) * 0.7));

  const layout: number[][] = Array.from({ length: mapH }, () => Array(mapW).fill(TILE.WALL));

  const cx = mapW / 2;
  const cy = mapH / 2;
  const rx = mapW * 0.43;
  const ry = mapH * 0.42;
  const phaseA = Math.random() * Math.PI * 2;
  const phaseB = Math.random() * Math.PI * 2;

  // 1. Carve wide organic irregular clearing framed by natural curving forest/cliff border
  for (let row = 4; row < mapH - 4; row++) {
    for (let col = 4; col < mapW - 4; col++) {
      const dx = (col - cx) / rx;
      const dy = (row - cy) / ry;
      const ang = Math.atan2(dy, dx);
      const wobble =
        1.0 +
        0.12 * Math.sin(ang * 3 + phaseA) +
        0.08 * Math.cos(ang * 5 + phaseB) +
        0.05 * Math.sin(col * 0.25 + row * 0.22);
      // Caves feel slightly more winding/narrower than wide sunny Plains
      const threshold = biome === 'cave' ? 0.92 : 1.02;
      if (Math.hypot(dx, dy) <= threshold * wobble) {
        layout[row][col] = TILE.FLOOR;
      }
    }
  }

  // 2. Define West Entrance (Back Road) and East Exit (Forward Road / Boss Clearing)
  const backRow = clamp(Math.round(cy + randInt(-6, 6)), 10, mapH - 11);
  const forwardRow = clamp(Math.round(cy + randInt(-7, 7)), 10, mapH - 11);
  const backPoint = { col: 7, row: backRow };
  const forwardPoint = { col: mapW - 8, row: forwardRow };

  const carveDisc = (c0: number, r0: number, radius: number, tileType: number = TILE.FLOOR) => {
    const rCeil = Math.ceil(radius);
    for (let dr = -rCeil; dr <= rCeil; dr++) {
      for (let dc = -rCeil; dc <= rCeil; dc++) {
        if (Math.hypot(dc, dr) > radius) continue;
        const c = c0 + dc;
        const r = r0 + dr;
        if (c >= 3 && c < mapW - 3 && r >= 3 && r < mapH - 3) {
          if (tileType === TILE.PATH || layout[r][c] === TILE.WALL) {
            layout[r][c] = tileType;
          }
        }
      }
    }
  };

  // Clear spacious arrival & departure glades
  carveDisc(backPoint.col, backPoint.row, 4.5, TILE.FLOOR);
  carveDisc(forwardPoint.col, forwardPoint.row, forceBossArena ? 8.5 : 5.5, TILE.FLOOR);

  // Track protected road/POI tiles so groves & houses never block main roads
  const roadTiles: { col: number; row: number }[] = [];
  const protectedPts: { col: number; row: number; r: number }[] = [
    { col: backPoint.col, row: backPoint.row, r: 5.5 },
    { col: forwardPoint.col, row: forwardPoint.row, r: forceBossArena ? 9.5 : 6.5 },
  ];

  // 3. Carve winding 3-wide main cobblestone/dirt road from West to East
  const roadAmp = randInt(4, 7) * (Math.random() < 0.5 ? 1 : -1);
  const roadWave2 = randInt(2, 4);
  const roadMarkers: { col: number; row: number }[] = [];
  let prevRoadRow = backPoint.row;

  for (let col = backPoint.col; col <= forwardPoint.col; col++) {
    const t = (col - backPoint.col) / Math.max(1, forwardPoint.col - backPoint.col);
    const baseRow = backPoint.row + (forwardPoint.row - backPoint.row) * t;
    const wave =
      Math.sin(t * Math.PI * 2) * roadAmp * Math.sin(t * Math.PI) +
      Math.sin(t * Math.PI * 3 + phaseA) * roadWave2 * Math.sin(t * Math.PI);
    const r = clamp(Math.round(baseRow + wave), 7, mapH - 8);

    const rLo = Math.min(prevRoadRow, r);
    const rHi = Math.max(prevRoadRow, r);
    for (let rr = rLo; rr <= rHi; rr++) {
      carveDisc(col, rr, 1.45, TILE.PATH);
      roadTiles.push({ col, row: rr });
    }
    // Wayfinding marker spots every ~9 columns along the north side of the main road
    if (col > backPoint.col + 5 && col < forwardPoint.col - 6 && (col - backPoint.col) % 9 === 0) {
      roadMarkers.push({ col, row: clamp(r - 2, 5, mapH - 6) });
    }
    prevRoadRow = r;
  }

  // 4. Pick 5-8 Point-of-Interest clearings (enemy camps, village glades, shrine pockets)
  const rooms: Room[] = [
    { x: backPoint.col - 3, y: backPoint.row - 3, w: 7, h: 7, shape: 'octagon' },
  ];
  const poiCount = forceBossArena ? 4 : Math.min(10, 6 + Math.floor(depth / 3));
  const poiCenters: { col: number; row: number }[] = [];

  for (let attempt = 0; attempt < 90 && poiCenters.length < poiCount; attempt++) {
    const c = randInt(12, mapW - 14);
    const r = randInt(9, mapH - 10);
    if (layout[r][c] === TILE.WALL) continue;
    const tooClose =
      Math.hypot(c - backPoint.col, r - backPoint.row) < 9 ||
      Math.hypot(c - forwardPoint.col, r - forwardPoint.row) < (forceBossArena ? 14 : 9) ||
      poiCenters.some((p) => Math.hypot(p.col - c, p.row - r) < 10);
    if (tooClose) continue;
    poiCenters.push({ col: c, row: r });
    carveDisc(c, r, 4.2, TILE.FLOOR);
    protectedPts.push({ col: c, row: r, r: 4.5 });
    rooms.push({ x: c - 3, y: r - 3, w: 7, h: 7, shape: 'octagon' });
  }

  // Carve branching side paths from first 3 POIs to the nearest main road tile
  for (let i = 0; i < Math.min(3, poiCenters.length); i++) {
    const poi = poiCenters[i];
    let nearest = roadTiles[0];
    let bestD = Infinity;
    for (let j = 0; j < roadTiles.length; j += 3) {
      const d = Math.hypot(roadTiles[j].col - poi.col, roadTiles[j].row - poi.row);
      if (d < bestD) {
        bestD = d;
        nearest = roadTiles[j];
      }
    }
    const steps = Math.max(1, Math.ceil(bestD * 1.4));
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const pc = Math.round(poi.col + (nearest.col - poi.col) * f);
      const pr = Math.round(poi.row + (nearest.row - poi.row) * f);
      carveDisc(pc, pr, 1.05, TILE.PATH);
    }
  }

  // Push the forward clearing / boss courtyard as the final room (rooms[rooms.length - 1])
  const exitRad = forceBossArena ? 7 : 4;
  rooms.push({
    x: forwardPoint.col - exitRad,
    y: forwardPoint.row - exitRad,
    w: exitRad * 2 + 1,
    h: exitRad * 2 + 1,
    shape: 'irregular',
  });

  // 5. Dense vegetation groves & rocky outcrops inside the open area (for cover & exploration!)
  const isNearRoad = (col: number, row: number, minDist: number): boolean => {
    for (let i = 0; i < roadTiles.length; i += 2) {
      if (Math.hypot(roadTiles[i].col - col, roadTiles[i].row - row) < minDist) return true;
    }
    for (const p of protectedPts) {
      if (Math.hypot(p.col - col, p.row - row) < p.r) return true;
    }
    return false;
  };

  const groveTarget = biome === 'cave' ? 14 : biome === 'forest' ? 15 : 11;
  for (let g = 0; g < groveTarget; g++) {
    const gc = randInt(10, mapW - 11);
    const gr = randInt(8, mapH - 9);
    if (layout[gr][gc] !== TILE.FLOOR || isNearRoad(gc, gr, 4.2)) continue;
    const radius = 1.4 + Math.random() * 1.5;
    const rCeil = Math.ceil(radius);
    for (let dr = -rCeil; dr <= rCeil; dr++) {
      for (let dc = -rCeil; dc <= rCeil; dc++) {
        const c = gc + dc;
        const r = gr + dr;
        if (c < 5 || c >= mapW - 5 || r < 5 || r >= mapH - 5) continue;
        if (Math.hypot(dc, dr) <= radius && layout[r][c] === TILE.FLOOR && !isNearRoad(c, r, 3.0)) {
          layout[r][c] = TILE.WALL;
        }
      }
    }
  }

  // 6. Place Village Houses, Wells, Carts & Crossroads Signposts (Plains & Forest ruins)
  const landmarks: Landmark[] = [];
  const canPlaceFootprint = (c0: number, r0: number, fw: number, fh: number): boolean => {
    for (let dr = -1; dr <= fh; dr++) {
      for (let dc = -1; dc <= fw; dc++) {
        const c = c0 + dc;
        const r = r0 + dr;
        if (c < 6 || c >= mapW - 6 || r < 6 || r >= mapH - 6) return false;
        const t = layout[r][c];
        // Footprint itself must be plain FLOOR; 1-tile ring around it must stay walkable so nothing gets sealed
        if (dr >= 0 && dr < fh && dc >= 0 && dc < fw) {
          if (t !== TILE.FLOOR) return false;
        } else {
          if (t !== TILE.FLOOR && t !== TILE.PATH) return false;
        }
      }
    }
    for (const p of protectedPts) {
      if (Math.hypot(p.col - (c0 + fw / 2), p.row - (r0 + fh / 2)) < Math.max(4, p.r * 0.75)) return false;
    }
    return true;
  };

  const stampLandmark = (c0: number, r0: number, fw: number, fh: number, kind: LandmarkKind) => {
    for (let dr = 0; dr < fh; dr++) {
      for (let dc = 0; dc < fw; dc++) {
        layout[r0 + dr][c0 + dc] = TILE.LANDMARK;
      }
    }
    // Anchor drawing at the front-bottom center of the 2x2 footprint
    landmarks.push({ col: c0 + (fw - 1) * 0.5, row: r0 + (fh - 1) * 0.5, kind, footprintW: fw, footprintH: fh });
    protectedPts.push({ col: c0 + fw / 2, row: r0 + fh / 2, r: 4.5 });
  };

  if (biome === 'plains') {
    const houseKinds: LandmarkKind[] = ['house_thatch', 'house_tile', 'house_ruin'];
    const houseCount = forceBossArena ? 2 : randInt(3, 5);
    for (let attempt = 0; attempt < 120 && landmarks.length < houseCount; attempt++) {
      const c = randInt(11, mapW - 14);
      const r = randInt(8, mapH - 11);
      if (canPlaceFootprint(c, r, 2, 2)) {
        stampLandmark(c, r, 2, 2, houseKinds[landmarks.length % houseKinds.length]);
      }
    }
    // Add 1-2 cozy village props (well, cart) near houses/roads
    const villageProps: LandmarkKind[] = ['well', 'cart', 'boulders_berry'];
    for (const propKind of villageProps) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const c = randInt(10, mapW - 12);
        const r = randInt(8, mapH - 10);
        if (canPlaceFootprint(c, r, 1, 1)) {
          stampLandmark(c, r, 1, 1, propKind);
          break;
        }
      }
    }
    // Crossroads signpost near the arrival road
    const signC = backPoint.col + 3;
    const signR = clamp(backPoint.row - 2, 5, mapH - 6);
    if (layout[signR][signC] === TILE.FLOOR) {
      stampLandmark(signC, signR, 1, 1, 'signpost');
    }
  } else if (biome === 'forest') {
    // 1-2 overgrown ruined cottages deep in the woods
    for (let attempt = 0; attempt < 70 && landmarks.length < 2; attempt++) {
      const c = randInt(12, mapW - 14);
      const r = randInt(9, mapH - 11);
      if (canPlaceFootprint(c, r, 2, 2)) {
        stampLandmark(c, r, 2, 2, 'house_ruin');
      }
    }
  }

  // 7. Columns/Monoliths, Crates, Fountains, and occasional Floor Traps on side paths
  const columns: { col: number; row: number }[] = [];
  const fountains: FountainPlacement[] = [];
  const traps: { col: number; row: number }[] = [];
  const roomEntrances: { col: number; row: number }[] = [];

  // Place 1 healing spring/fountain in an open glade
  for (let attempt = 0; attempt < 60 && fountains.length === 0; attempt++) {
    const poi = poiCenters[attempt % Math.max(1, poiCenters.length)];
    if (!poi) break;
    const fc = poi.col + randInt(-1, 1);
    const fr = poi.row + randInt(-1, 1);
    if (layout[fr]?.[fc] === TILE.FLOOR) {
      fountains.push({ wallCol: fc, wallRow: fr - 1, basinCol: fc, basinRow: fr, color: 'blue' });
    }
  }

  // Scatter a few crates/hollow logs/miner barrels and monolith columns in clearings
  const crateTarget = biome === 'cave' ? 8 : 6;
  let cratesPlaced = 0;
  for (let attempt = 0; attempt < 80 && cratesPlaced < crateTarget; attempt++) {
    const c = randInt(10, mapW - 11);
    const r = randInt(8, mapH - 9);
    if (layout[r][c] === TILE.FLOOR && !isNearRoad(c, r, 2.5)) {
      layout[r][c] = TILE.CRATE;
      cratesPlaced++;
    }
  }

  const colTarget = biome === 'cave' ? 7 : 5;
  for (let attempt = 0; attempt < 80 && columns.length < colTarget; attempt++) {
    const c = randInt(10, mapW - 11);
    const r = randInt(8, mapH - 9);
    if (layout[r][c] === TILE.FLOOR && !isNearRoad(c, r, 3.0)) {
      layout[r][c] = TILE.COLUMN;
      columns.push({ col: c, row: r });
    }
  }

  // Gentle floor-spike traps (fewer outdoors on Plains/Forest, more in Caves)
  const trapTarget = biome === 'cave' ? Math.min(7, 2 + Math.floor(depth / 2)) : Math.min(4, 1 + Math.floor(depth / 3));
  for (let attempt = 0; attempt < 80 && traps.length < trapTarget; attempt++) {
    const rt = roadTiles[randInt(6, Math.max(6, roadTiles.length - 8))];
    if (!rt) break;
    if (
      Math.hypot(rt.col - backPoint.col, rt.row - backPoint.row) < 6 ||
      Math.hypot(rt.col - forwardPoint.col, rt.row - forwardPoint.row) < 7 ||
      traps.some((t) => Math.hypot(t.col - rt.col, t.row - rt.row) < 7)
    ) {
      continue;
    }
    traps.push({ col: rt.col, row: rt.row });
  }

  // Warm sunlight/torch pools near landmarks and arrival/exit clearings
  roomEntrances.push(backPoint, forwardPoint);
  for (const lm of landmarks) roomEntrances.push({ col: Math.round(lm.col), row: Math.round(lm.row) });

  // 8. BFS connectivity cleanup: ensure every walkable tile is reachable from backPoint
  const reachable = new Set<string>();
  const q: { col: number; row: number }[] = [backPoint];
  reachable.add(`${backPoint.col},${backPoint.row}`);
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (nc < 0 || nc >= mapW || nr < 0 || nr >= mapH) continue;
      const k = `${nc},${nr}`;
      if (reachable.has(k)) continue;
      const t = layout[nr][nc];
      if (t === TILE.FLOOR || t === TILE.PATH) {
        reachable.add(k);
        q.push({ col: nc, row: nr });
      }
    }
  }
  for (let r = 0; r < mapH; r++) {
    for (let c = 0; c < mapW; c++) {
      const t = layout[r][c];
      if ((t === TILE.FLOOR || t === TILE.PATH) && !reachable.has(`${c},${r}`)) {
        layout[r][c] = TILE.WALL;
      }
    }
  }

  return {
    layout,
    rooms,
    columns,
    fountains,
    traps,
    roomEntrances,
    landmarks,
    backPoint,
    forwardPoint,
    roadMarkers,
  };
}
