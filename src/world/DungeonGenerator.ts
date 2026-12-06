import { TILE } from './TileMap';

const MAP_W = 64;
const MAP_H = 48;
const ROOM_ATTEMPTS = 32;
const MIN_ROOM = 5;
const MAX_ROOM = 9;
const OCTAGON_MIN = 7;
const OCTAGON_MAX = 9;
const COMPLEX_MIN = 8;
const COMPLEX_MAX = 13;
const PLUS_MIN = 9;
const IRREGULAR_MAX_W = 16;
const IRREGULAR_MAX_H = 12;
const PADDING = 2;
const CORRIDOR_HALF_WIDTH = 1; // corridor is (2*half+1) tiles wide
// Every leg/arm of a non-rectangular room must stay at least this wide, or it stops reading as
// "a room you can fight in" and starts reading as "a corridor" (game-designer's hard rule).
const MIN_LEG = 4;
// How many times a complex (non-rectangular) archetype re-rolls a fresh position/size before
// this attempt gives up on it and falls back to a plain rectangle instead of losing the room.
const PLACEMENT_RETRIES = 4;

export type RoomShape = 'rectangle' | 'octagon' | 'lshape' | 'plus' | 'irregular';

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: RoomShape;
}

/** A fountain set-piece (Part 3 of the level-dressing spec): a 1-wide x 2-tall wall-mounted
 * mid+basin assembly, color-paired (never mix blue mid with red basin or vice versa). */
export interface FountainPlacement {
  wallCol: number;
  wallRow: number;
  basinCol: number;
  basinRow: number;
  color: 'blue' | 'red';
}

/** A corridor tile that connects the forced boss-arena room (milestone 4) to the rest of the
 * floor - the exact tile(s) GameplayScene seals shut with a door once the player enters the
 * arena. `side` is which of the room's 4 bounding-box edges this tile sits on, used to pick which
 * of the 3 door-frame sprites dresses the tile(s) beside it. */
export interface SealedDoorTile {
  col: number;
  row: number;
  side: 'north' | 'south' | 'east' | 'west';
}

export function roomCenter(r: Room): { col: number; row: number } {
  return { col: Math.floor(r.x + r.w / 2), row: Math.floor(r.y + r.h / 2) };
}

function overlaps(a: Room, b: Room, padding: number): boolean {
  return (
    a.x - padding < b.x + b.w &&
    a.x + a.w + padding > b.x &&
    a.y - padding < b.y + b.h &&
    a.y + a.h + padding > b.y
  );
}

function randInt(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min + 1));
}

/** Depth-tiered relative weights for the 4 regular archetypes (great halls are rolled
 * separately, see rollArchetype) - deeper floors lean further away from plain rectangles,
 * matching how map size/room count/monster density already scale with depth elsewhere. Only
 * the ratio between these 4 numbers matters, not their total. */
function shapeWeightsForDepth(depth: number): { rectangle: number; octagon: number; lshape: number; plus: number } {
  if (depth <= 2) return { rectangle: 60, octagon: 20, lshape: 10, plus: 5 };
  if (depth <= 5) return { rectangle: 45, octagon: 20, lshape: 15, plus: 10 };
  return { rectangle: 35, octagon: 15, lshape: 20, plus: 15 };
}

/** Large-irregular "great hall" rooms are rolled independently, before the other 4 shapes,
 * with a depth-scaled chance (same depth-scaling shape as the existing loot-rarity curves in
 * Loot.ts's rollRarity - a Math.min-capped linear ramp) rather than a fixed weight-table slice,
 * per user sign-off: ~1% at depth 1 ramping up to a 50% cap on deep floors. */
function rollArchetype(depth: number): RoomShape {
  const greatHallChance = Math.min(50, 1 + (depth - 1) * 5);
  if (Math.random() * 100 < greatHallChance) return 'irregular';

  const weights = shapeWeightsForDepth(depth);
  const total = weights.rectangle + weights.octagon + weights.lshape + weights.plus;
  let roll = Math.random() * total;
  if ((roll -= weights.rectangle) < 0) return 'rectangle';
  if ((roll -= weights.octagon) < 0) return 'octagon';
  if ((roll -= weights.lshape) < 0) return 'lshape';
  return 'plus';
}

function rollSize(shape: RoomShape): { w: number; h: number } {
  switch (shape) {
    case 'octagon':
      return { w: randInt(OCTAGON_MIN, OCTAGON_MAX), h: randInt(OCTAGON_MIN, OCTAGON_MAX) };
    case 'lshape':
      return { w: randInt(COMPLEX_MIN, COMPLEX_MAX), h: randInt(COMPLEX_MIN, COMPLEX_MAX) };
    case 'plus':
      return { w: randInt(PLUS_MIN, COMPLEX_MAX), h: randInt(PLUS_MIN, COMPLEX_MAX) };
    case 'irregular':
      return { w: randInt(COMPLEX_MIN, IRREGULAR_MAX_W), h: randInt(COMPLEX_MIN, IRREGULAR_MAX_H) };
    default:
      return { w: randInt(MIN_ROOM, MAX_ROOM), h: randInt(MIN_ROOM, MAX_ROOM) };
  }
}

/** Deeper floors are bigger and busier - a concrete, visible reward for pushing further.
 * These caps are raised well past where monster density (see Encounters.ts) now keeps
 * climbing, so a deep floor actually has room to spread its extra enemies across instead of
 * cramming them into a map that stopped growing years of depth earlier. */
export function generateDungeon(
  depth = 1,
  forceBossArena = false,
): {
  layout: number[][];
  rooms: Room[];
  columns: { col: number; row: number }[];
  fountains: FountainPlacement[];
  traps: { col: number; row: number }[];
  roomEntrances: { col: number; row: number }[];
  bossArenaDoors: SealedDoorTile[];
} {
  const mapW = Math.min(140, MAP_W + (depth - 1) * 3);
  const mapH = Math.min(100, MAP_H + (depth - 1) * 2);
  const roomAttempts = Math.min(60, ROOM_ATTEMPTS + (depth - 1) * 2);

  const layout: number[][] = Array.from({ length: mapH }, () => Array(mapW).fill(TILE.WALL));
  const rooms: Room[] = [];

  for (let i = 0; i < roomAttempts; i++) {
    const shape = rollArchetype(depth);
    const placed = tryPlaceRoom(layout, rooms, mapW, mapH, shape);
    // Complex shape didn't fit anywhere after its retries - fall back to a plain rectangle
    // attempt instead of losing the room entirely (plain rectangles are the safety net).
    if (!placed && shape !== 'rectangle') tryPlaceRoom(layout, rooms, mapW, mapH, 'rectangle');
  }

  // --- Boss arena (milestone 4, "A Real Boss Fight") - a forced, near-max-size "great hall"
  // pushed in last (after every normal room-attempt), so it naturally becomes rooms[rooms.length
  // - 1] - the same slot GameplayScene's existing stairs-room pick already reads from, with zero
  // change to that logic. It still goes through the normal MST connection pass below like any
  // other room, so it gets a real corridor (sealed later by GameplayScene/TileMap). ---
  const bossArenaRoom = forceBossArena ? placeForcedArenaRoom(layout, rooms, mapW, mapH) : undefined;

  // Each segment's own straight "spine" (the single-file center line the corridor was walked
  // along, before CORRIDOR_HALF_WIDTH widens it) is kept around for floor-spike trap placement
  // below - a trap needs the exact center tile of the cross-section, never a flanking tile. Each
  // spine is tagged with the room-index edge it came from so the trap loop below can still
  // exclude corridors touching the spawn room (index 0) without assuming array/insertion order.
  const connections = buildRoomConnections(rooms);
  const corridorSpines: { edge: RoomEdge; spine: { col: number; row: number }[] }[] = connections.map((edge) => ({
    edge,
    spine: carveCorridor(layout, roomCenter(rooms[edge.a]), roomCenter(rooms[edge.b]), mapW, mapH),
  }));

  // One glow anchor per room, at roughly the tile where its corridor first meets it (Part 6's
  // "room entrances" torch light) - a plain post-carve scan of each room's border ring for the
  // first/middle adjoining PATH tile, decoupled from the corridor-carving logic above.
  const roomEntrances = rooms
    .map((r) => findRoomEntrance(layout, r, mapW, mapH))
    .filter((e): e is { col: number; row: number } => !!e);

  // Obstacles are deliberately sparse and never allowed near a room's center - that tile is
  // what the player spawns on, what the stairs sit on, and what loot chests anchor to, so a
  // crate landing there used to be able to wedge the player inside solid geometry the instant
  // a new floor loaded.
  const CRATE_CENTER_CLEARANCE = 1.6;
  for (const room of rooms) {
    // Keep the boss arena's floor clear of random clutter - it needs open room for Charge's
    // 6-tile lane, and columns (below) already give it its one deliberate obstacle type.
    if (room === bossArenaRoom) continue;
    if (room.w * room.h < 36) continue;
    if (Math.random() > 0.5) continue;
    const center = roomCenter(room);
    const cx = randInt(room.x + 1, room.x + room.w - 2);
    const cy = randInt(room.y + 1, room.y + room.h - 2);
    if (Math.hypot(cx - center.col, cy - center.row) < CRATE_CENTER_CLEARANCE) continue;
    // Non-rectangular rooms can leave WALL tiles inside their own bounding box (a removed
    // L-shape quadrant, a plus-shape's cut corners) - this check already keeps crates off those.
    if (layout[cy][cx] === TILE.FLOOR) layout[cy][cx] = TILE.CRATE;
  }

  // --- Freestanding columns (Part 1) - symmetric flanking pairs in big-enough rooms only,
  // depth-tiered spawn chance. No new collision code needed - isWalkable() only allows
  // FLOOR/PATH, so a COLUMN tile is automatically solid for free, same as CRATE. ---
  const COLUMN_MIN_AREA = 48;
  const COLUMN_CENTER_CLEARANCE = 2.2;
  const columnChance = depth <= 2 ? 0.35 : depth <= 5 ? 0.45 : 0.55;
  const columns: { col: number; row: number }[] = [];
  for (const room of rooms) {
    if (room.w * room.h < COLUMN_MIN_AREA) continue;
    if (Math.random() > columnChance) continue;
    const maxDx = Math.floor(room.w / 2) - 1;
    const maxDy = Math.floor(room.h / 2) - 1;
    if (maxDx < 1 || maxDy < 1) continue;
    const center = roomCenter(room);
    const offCol = randInt(1, maxDx) * (Math.random() < 0.5 ? 1 : -1);
    const offRow = randInt(1, maxDy) * (Math.random() < 0.5 ? 1 : -1);
    if (Math.hypot(offCol, offRow) < COLUMN_CENTER_CLEARANCE) continue;
    const colA = center.col + offCol;
    const rowA = center.row + offRow;
    const colB = center.col - offCol;
    const rowB = center.row - offRow;
    // Place the pair only if both mirrored tiles are plain FLOOR (not a chamfer/L-cut/plus-cut
    // WALL, not already a crate) - skip the pair entirely rather than placing a lone column.
    if (layout[rowA]?.[colA] !== TILE.FLOOR || layout[rowB]?.[colB] !== TILE.FLOOR) continue;
    layout[rowA][colA] = TILE.COLUMN;
    layout[rowB][colB] = TILE.COLUMN;
    columns.push({ col: colA, row: rowA }, { col: colB, row: rowB });
  }

  // --- Fountains (Part 3) - gated to "great hall" (irregular) rooms, 65% chance each. ---
  const fountains: FountainPlacement[] = [];
  for (const room of rooms) {
    if (room.shape !== 'irregular') continue;
    if (Math.random() > 0.65) continue;
    const run = findNorthWallRun(layout, room);
    if (!run) continue;
    const basinRow = room.y;
    const basinCol = run.col;
    if (layout[basinRow]?.[basinCol] !== TILE.FLOOR) continue;
    const color: 'blue' | 'red' = Math.random() < 0.5 ? 'blue' : 'red';
    fountains.push({ wallCol: run.col, wallRow: run.row, basinCol, basinRow, color });
  }

  // --- Floor-spike traps (Part 4, plus the user's room-interior override - traps aren't
  // corridor-only, since they stay walkable and so can never wall off a room's only path the
  // way an unvalidated obstacle placement could). ---
  const TRAP_ROOM_CENTER_EXCLUSION = 3;
  const TRAP_MIN_SPACING = 6;
  const TRAP_ROOM_CENTER_CLEARANCE = 1.6;
  const trapCandidates: { col: number; row: number }[] = [];
  // Boss arena floors deliberately skip floor-spikes entirely (Part 4 of the boss-fight spec) -
  // one new hazard timer competing with 3 new attack telegraphs in the player's first boss fight
  // risks visual noise. rooms.length - 1 is stable here since the arena room (if any) was pushed
  // once, before buildRoomConnections ran, and nothing reorders `rooms` afterward.
  const bossArenaIndex = bossArenaRoom ? rooms.length - 1 : -1;

  // Corridor-center candidates: the exact middle of each segment's own straight spine, skipping
  // every corridor that touches the spawn room (index 0, whichever edges those happen to be
  // under the MST-plus-loops connectivity below) or the boss arena room so the player's first
  // steps - and the arena's own approach corridor - stay hazard-free, and skipping any point
  // within 3 tiles of any room's center (keeps traps out of doorway thresholds).
  for (const { edge, spine } of corridorSpines) {
    if (edge.a === 0 || edge.b === 0 || edge.a === bossArenaIndex || edge.b === bossArenaIndex) continue;
    const mid = spine[Math.floor(spine.length / 2)];
    if (!mid || layout[mid.row]?.[mid.col] !== TILE.PATH) continue;
    const tooCloseToRoom = rooms.some((r) => {
      const c = roomCenter(r);
      return Math.hypot(mid.col - c.col, mid.row - c.row) <= TRAP_ROOM_CENTER_EXCLUSION;
    });
    if (tooCloseToRoom) continue;
    trapCandidates.push(mid);
  }

  // Room-interior candidates - same safety logic as the crate-obstacle loop above (never on
  // the room's center/spawn tile, must land on plain floor not already another obstacle) -
  // skips the start room so the player's spawn room also stays hazard-free.
  for (const room of rooms.slice(1)) {
    if (room === bossArenaRoom) continue;
    if (room.w * room.h < 36) continue;
    const center = roomCenter(room);
    const cx = randInt(room.x + 1, room.x + room.w - 2);
    const cy = randInt(room.y + 1, room.y + room.h - 2);
    if (Math.hypot(cx - center.col, cy - center.row) < TRAP_ROOM_CENTER_CLEARANCE) continue;
    if (layout[cy]?.[cx] !== TILE.FLOOR) continue;
    trapCandidates.push({ col: cx, row: cy });
  }

  // Shuffle so the final count cap below doesn't systematically favor corridor candidates
  // just because they were pushed into the array first.
  for (let i = trapCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [trapCandidates[i], trapCandidates[j]] = [trapCandidates[j], trapCandidates[i]];
  }

  const desiredTrapCount = Math.min(10, 2 + Math.floor((depth - 1) * 0.9));
  const traps: { col: number; row: number }[] = [];
  for (const candidate of trapCandidates) {
    if (traps.length >= desiredTrapCount) break;
    const tooCloseToTrap = traps.some((t) => Math.hypot(t.col - candidate.col, t.row - candidate.row) < TRAP_MIN_SPACING);
    if (tooCloseToTrap) continue;
    traps.push(candidate);
  }

  const bossArenaDoors = bossArenaRoom ? findRoomBoundaryPathTiles(layout, bossArenaRoom, mapW, mapH) : [];

  return { layout, rooms, columns, fountains, traps, roomEntrances, bossArenaDoors };
}

/** Forces one room onto the map as a near-max-size "great hall" (milestone 4's boss arena) -
 * same placement/overlap logic as tryPlaceRoom, but with deterministic sizes (shrinking from
 * IRREGULAR_MAX_W/H down to COMPLEX_MIN rather than a fresh random roll each retry) so it reaches
 * for the biggest size that actually fits instead of gambling on one random roll. */
function placeForcedArenaRoom(layout: number[][], rooms: Room[], mapW: number, mapH: number): Room | undefined {
  for (let w = IRREGULAR_MAX_W, h = IRREGULAR_MAX_H; w >= COMPLEX_MIN && h >= COMPLEX_MIN; w--, h--) {
    if (w + 3 >= mapW || h + 3 >= mapH) continue;
    for (let attempt = 0; attempt < PLACEMENT_RETRIES * 2; attempt++) {
      const x = randInt(1, mapW - w - 2);
      const y = randInt(1, mapH - h - 2);
      const room: Room = { x, y, w, h, shape: 'irregular' };
      if (rooms.some((r) => overlaps(r, room, PADDING))) continue;
      carveRoom(layout, room);
      rooms.push(room);
      return room;
    }
  }
  return undefined;
}

/** All of a room's bounding-box-perimeter PATH tiles, tagged with which side they're on - the
 * full doorway opening(s) where a corridor punches through what would otherwise be this room's
 * wall. Unlike findRoomEntrance (which returns one representative midpoint, used only to anchor
 * a cosmetic torch), the boss-arena seal (Part 4) needs every one of these tiles plugged, or the
 * player could just walk around a single sealed tile through its still-open neighbors. */
function findRoomBoundaryPathTiles(
  layout: number[][],
  room: Room,
  mapW: number,
  mapH: number,
): SealedDoorTile[] {
  const result: SealedDoorTile[] = [];
  const top = room.y - 1;
  const bottom = room.y + room.h;
  const left = room.x - 1;
  const right = room.x + room.w;
  for (let col = room.x; col < room.x + room.w; col++) {
    if (top >= 0 && layout[top][col] === TILE.PATH) result.push({ col, row: top, side: 'north' });
    if (bottom < mapH && layout[bottom][col] === TILE.PATH) result.push({ col, row: bottom, side: 'south' });
  }
  for (let row = room.y; row < room.y + room.h; row++) {
    if (left >= 0 && layout[row][left] === TILE.PATH) result.push({ col: left, row, side: 'west' });
    if (right < mapW && layout[row][right] === TILE.PATH) result.push({ col: right, row, side: 'east' });
  }
  return result;
}

export interface RoomEdge {
  a: number;
  b: number;
}

/** Builds the set of room-pairs (by index into `rooms`) that get a corridor carved between
 * them - an MST over room-center Euclidean distance (Prim's) plus a small number of extra
 * "loop" shortcut edges, per the wayfinding/balance milestone. Replaces the old
 * insertion-order `rooms[i-1]` to `rooms[i]` chain, which connected rooms by placement order
 * instead of actual proximity and could chain two far-apart rooms across the whole map. */
function buildRoomConnections(rooms: Room[]): RoomEdge[] {
  const n = rooms.length;
  if (n < 2) return [];

  const centers = rooms.map(roomCenter);
  const dist = (i: number, j: number) => Math.hypot(centers[i].col - centers[j].col, centers[i].row - centers[j].row);

  // Prim's MST: grow the connected set one nearest-not-yet-connected room at a time, so every
  // edge added is always the shortest bridge from the tree to the rest of the map.
  const inTree = new Array(n).fill(false);
  inTree[0] = true;
  const nearestDist = new Array(n).fill(Infinity);
  const nearestNode = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    nearestDist[i] = dist(0, i);
  }

  const mstEdges: RoomEdge[] = [];
  for (let step = 1; step < n; step++) {
    let best = -1;
    for (let i = 0; i < n; i++) {
      if (inTree[i]) continue;
      if (best === -1 || nearestDist[i] < nearestDist[best]) best = i;
    }
    if (best === -1) break;
    inTree[best] = true;
    mstEdges.push({ a: nearestNode[best], b: best });
    for (let i = 0; i < n; i++) {
      if (inTree[i]) continue;
      const d = dist(best, i);
      if (d < nearestDist[i]) {
        nearestDist[i] = d;
        nearestNode[i] = best;
      }
    }
  }

  // Each room's own nearest-MST-neighbor distance, used below as the "how close is reasonable"
  // yardstick for loop edges - a room in a sparse area shouldn't get a loop edge just because
  // it's the closest thing around when that's still a long walk.
  const nearestMstDist = new Array(n).fill(Infinity);
  for (const edge of mstEdges) {
    const d = dist(edge.a, edge.b);
    nearestMstDist[edge.a] = Math.min(nearestMstDist[edge.a], d);
    nearestMstDist[edge.b] = Math.min(nearestMstDist[edge.b], d);
  }

  const connected = new Set<string>(mstEdges.map((e) => `${Math.min(e.a, e.b)},${Math.max(e.a, e.b)}`));

  // ~15% extra "loop" edges (min 1 for 6+ rooms) so the floor isn't a pure single-route tree -
  // the shortest eligible candidates are picked first, keeping loops as short local shortcuts.
  let extraCount = Math.round(n * 0.15);
  if (n >= 6 && extraCount < 1) extraCount = 1;

  if (extraCount > 0) {
    const candidates: { a: number; b: number; dist: number }[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const key = `${i},${j}`;
        if (connected.has(key)) continue;
        const d = dist(i, j);
        if (d <= 1.5 * Math.min(nearestMstDist[i], nearestMstDist[j])) {
          candidates.push({ a: i, b: j, dist: d });
        }
      }
    }
    candidates.sort((x, y) => x.dist - y.dist);
    for (const candidate of candidates) {
      if (extraCount <= 0) break;
      const key = `${candidate.a},${candidate.b}`;
      if (connected.has(key)) continue;
      connected.add(key);
      mstEdges.push({ a: candidate.a, b: candidate.b });
      extraCount--;
    }
  }

  return mstEdges;
}

/** Scans a room's bounding-box perimeter ring (one tile beyond it on all 4 sides) for an
 * adjoining PATH tile - a decoupled, "roughly right" stand-in for "where a corridor first
 * meets this room," used only to anchor a cosmetic torch-light glow (Part 6). */
function findRoomEntrance(
  layout: number[][],
  room: Room,
  mapW: number,
  mapH: number,
): { col: number; row: number } | null {
  const candidates: { col: number; row: number }[] = [];
  const top = room.y - 1;
  const bottom = room.y + room.h;
  const left = room.x - 1;
  const right = room.x + room.w;
  for (let col = room.x; col < room.x + room.w; col++) {
    if (top >= 0 && layout[top][col] === TILE.PATH) candidates.push({ col, row: top });
    if (bottom < mapH && layout[bottom][col] === TILE.PATH) candidates.push({ col, row: bottom });
  }
  for (let row = room.y; row < room.y + room.h; row++) {
    if (left >= 0 && layout[row][left] === TILE.PATH) candidates.push({ col: left, row });
    if (right < mapW && layout[row][right] === TILE.PATH) candidates.push({ col: right, row });
  }
  if (!candidates.length) return null;
  return candidates[Math.floor(candidates.length / 2)];
}

/** Finds the longest contiguous run (>= 3 tiles) of the room's own north-facing wall - the
 * same "cap" category (south-open wall tile) that Part 2's wall dressing already targets, which
 * is also the only wall-facing this pack's art supports (confirmed gap: no south-facing cap
 * sprite exists). Returns the run's midpoint tile, used as the fountain's wall-mounted "mid"
 * position (Part 3) - the floor tile directly south of it becomes the basin. */
function findNorthWallRun(layout: number[][], room: Room): { col: number; row: number } | null {
  const wallRow = room.y - 1;
  if (wallRow < 0) return null;
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let col = room.x; col < room.x + room.w; col++) {
    const isRunCell = layout[wallRow][col] === TILE.WALL && layout[room.y][col] === TILE.FLOOR;
    if (isRunCell) {
      if (curLen === 0) curStart = col;
      curLen++;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
      }
    } else {
      curLen = 0;
    }
  }
  if (bestLen < 3) return null;
  return { col: bestStart + Math.floor(bestLen / 2), row: wallRow };
}

/** Rolls a position for a room of the given size and checks it against the map bounds and
 * every already-placed room; on success, carves it (per its archetype) and records it. Retries
 * a few times with a fresh position/size roll before giving up, so one unlucky roll on a tight
 * map doesn't immediately sacrifice the room. */
function tryPlaceRoom(layout: number[][], rooms: Room[], mapW: number, mapH: number, shape: RoomShape): boolean {
  for (let attempt = 0; attempt < PLACEMENT_RETRIES; attempt++) {
    const { w, h } = rollSize(shape);
    if (w + 3 >= mapW || h + 3 >= mapH) continue;
    const x = randInt(1, mapW - w - 2);
    const y = randInt(1, mapH - h - 2);
    const room: Room = { x, y, w, h, shape };
    if (rooms.some((r) => overlaps(r, room, PADDING))) continue;
    carveRoom(layout, room);
    rooms.push(room);
    return true;
  }
  return false;
}

function fillRect(layout: number[][], x: number, y: number, w: number, h: number, tile: number) {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      layout[row][col] = tile;
    }
  }
}

function carveRoom(layout: number[][], room: Room) {
  switch (room.shape) {
    case 'octagon':
      carveOctagon(layout, room);
      break;
    case 'lshape':
      carveLShape(layout, room);
      break;
    case 'plus':
      carvePlus(layout, room);
      break;
    case 'irregular':
      carveIrregular(layout, room);
      break;
    default:
      carveRectangle(layout, room);
      break;
  }
}

function carveRectangle(layout: number[][], room: Room) {
  fillRect(layout, room.x, room.y, room.w, room.h, TILE.FLOOR);
  chamferCorners(layout, room);
}

function carveOctagon(layout: number[][], room: Room) {
  fillRect(layout, room.x, room.y, room.w, room.h, TILE.FLOOR);
  chamferCorners(layout, room, { minSize: 2, maxSize: 3, forced: true });
}

/** Rectangle with one random corner quadrant removed - the cut is sized to remove 35%-55% of
 * the bounding box's area while keeping both remaining legs at least MIN_LEG tiles wide. */
function carveLShape(layout: number[][], room: Room) {
  const { x, y, w, h } = room;
  fillRect(layout, x, y, w, h, TILE.FLOOR);

  const minArea = Math.ceil(w * h * 0.35);
  const maxArea = Math.floor(w * h * 0.55);
  let cutW = MIN_LEG;
  let cutH = MIN_LEG;
  for (let tries = 0; tries < 20; tries++) {
    const candidateW = randInt(MIN_LEG, w - MIN_LEG);
    const candidateH = randInt(MIN_LEG, h - MIN_LEG);
    cutW = candidateW;
    cutH = candidateH;
    const area = candidateW * candidateH;
    if (area >= minArea && area <= maxArea) break;
  }

  const corner = randInt(0, 3); // 0=NW, 1=NE, 2=SW, 3=SE quadrant removed
  const cutX = corner === 1 || corner === 3 ? x + w - cutW : x;
  const cutY = corner === 2 || corner === 3 ? y + h - cutH : y;
  fillRect(layout, cutX, cutY, cutW, cutH, TILE.WALL);
}

/** Rectangle with all 4 corners removed, leaving a cross. The surviving central "waist" (where
 * both arms cross) stays at least MIN_LEG tiles in both dimensions. */
function carvePlus(layout: number[][], room: Room) {
  const { x, y, w, h } = room;
  fillRect(layout, x, y, w, h, TILE.FLOOR);

  const vertArmWidth = randInt(MIN_LEG, Math.max(MIN_LEG, w - MIN_LEG));
  const horizArmHeight = randInt(MIN_LEG, Math.max(MIN_LEG, h - MIN_LEG));
  const cornerW1 = Math.floor((w - vertArmWidth) / 2);
  const cornerW2 = w - vertArmWidth - cornerW1;
  const cornerH1 = Math.floor((h - horizArmHeight) / 2);
  const cornerH2 = h - horizArmHeight - cornerH1;

  if (cornerW1 > 0 && cornerH1 > 0) fillRect(layout, x, y, cornerW1, cornerH1, TILE.WALL);
  if (cornerW2 > 0 && cornerH1 > 0) fillRect(layout, x + w - cornerW2, y, cornerW2, cornerH1, TILE.WALL);
  if (cornerW1 > 0 && cornerH2 > 0) fillRect(layout, x, y + h - cornerH2, cornerW1, cornerH2, TILE.WALL);
  if (cornerW2 > 0 && cornerH2 > 0) {
    fillRect(layout, x + w - cornerW2, y + h - cornerH2, cornerW2, cornerH2, TILE.WALL);
  }
}

/** Union of 2 overlapping rectangles (a full-width top band and a full-height side band,
 * overlapping by at least MIN_LEG in both directions) - an occasional "great hall" set-piece,
 * intentionally the biggest and most irregular archetype. */
function carveIrregular(layout: number[][], room: Room) {
  const { x, y, w, h } = room;
  const topHeight = randInt(Math.max(MIN_LEG, Math.ceil(h * 0.5)), h);
  const sideWidth = randInt(Math.max(MIN_LEG, Math.ceil(w * 0.5)), w);
  const sideOffset = randInt(0, w - sideWidth);

  for (let row = y; row < y + h; row++) {
    const inTopBand = row < y + topHeight;
    for (let col = x; col < x + w; col++) {
      const inSideBand = col >= x + sideOffset && col < x + sideOffset + sideWidth;
      if (inTopBand || inSideBand) layout[row][col] = TILE.FLOOR;
    }
  }
}

/** Cuts a triangular wedge out of each corner of a room so rooms read as octagon-ish
 * rather than perfect rectangles - breaks up the "everything is a square" look. Used as-is
 * (small, probabilistic cut) for plain rectangles, and with a forced, heavier cut for the
 * Octagon archetype so it reads as clearly 8-sided rather than just a nicked rectangle. */
function chamferCorners(
  layout: number[][],
  room: Room,
  opts: { minSize?: number; maxSize?: number; forced?: boolean } = {},
) {
  const { minSize = 1, maxSize = 2, forced = false } = opts;
  if (!forced && (room.w < 6 || room.h < 6)) return;
  const maxChamfer = Math.min(maxSize, Math.floor(Math.min(room.w, room.h) / 3));
  if (maxChamfer < minSize) return;
  const c = randInt(minSize, maxChamfer);
  for (let dy = 0; dy < c; dy++) {
    for (let dx = 0; dx < c - dy; dx++) {
      layout[room.y + dy][room.x + dx] = TILE.WALL;
      layout[room.y + dy][room.x + room.w - 1 - dx] = TILE.WALL;
      layout[room.y + room.h - 1 - dy][room.x + dx] = TILE.WALL;
      layout[room.y + room.h - 1 - dy][room.x + room.w - 1 - dx] = TILE.WALL;
    }
  }
}

/** Carves a 3-wide corridor between two room centers and returns its own straight "spine" -
 * the single-file center-line cells it was walked along, before CORRIDOR_HALF_WIDTH widens
 * each step - used by floor-spike trap placement (Part 4) to find each segment's exact
 * cross-section center, never one of the two always-safe flanking tiles. */
function carveCorridor(
  layout: number[][],
  a: { col: number; row: number },
  b: { col: number; row: number },
  mapW: number,
  mapH: number,
): { col: number; row: number }[] {
  let col = a.col;
  let row = a.row;
  const horizontalFirst = Math.random() < 0.5;
  const spine: { col: number; row: number }[] = [];

  const carve = (c: number, r: number) => {
    spine.push({ col: c, row: r });
    for (let dc = -CORRIDOR_HALF_WIDTH; dc <= CORRIDOR_HALF_WIDTH; dc++) {
      for (let dr = -CORRIDOR_HALF_WIDTH; dr <= CORRIDOR_HALF_WIDTH; dr++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 1 || rr >= mapH - 1 || cc < 1 || cc >= mapW - 1) continue;
        if (layout[rr][cc] === TILE.WALL) layout[rr][cc] = TILE.PATH;
      }
    }
  };

  if (horizontalFirst) {
    while (col !== b.col) {
      carve(col, row);
      col += col < b.col ? 1 : -1;
    }
    while (row !== b.row) {
      carve(col, row);
      row += row < b.row ? 1 : -1;
    }
  } else {
    while (row !== b.row) {
      carve(col, row);
      row += row < b.row ? 1 : -1;
    }
    while (col !== b.col) {
      carve(col, row);
      col += col < b.col ? 1 : -1;
    }
  }
  carve(b.col, b.row);
  return spine;
}
