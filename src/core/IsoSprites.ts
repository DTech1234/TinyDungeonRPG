import type { EnemyKind } from '../entities/Enemy';
import type { BiomeId } from '../world/Biomes';

/**
 * High-detail 16-bit 2:1 isometric sprite and tile registry covering all 4 fantasy biomes
 * (Plains + Village, Enchanted Forest, Crystal Caverns, Ancient Keep), Paladin hero,
 * interactive props, and all 12 bespoke monster & boss kinds.
 */
const isoUrls = import.meta.glob('../assets/iso/**/*.{png,jpg}', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const allIsoImages: HTMLImageElement[] = [];

function isoImage(relPath: string): HTMLImageElement {
  const url = isoUrls[`../assets/iso/${relPath}.png`] ?? isoUrls[`../assets/iso/${relPath}.jpg`];
  const img = new Image();
  if (url) {
    img.src = url;
    allIsoImages.push(img);
  }
  return img;
}

export const IsoPlains = {
  floors: [
    isoImage('plains/floor_0'),
    isoImage('plains/floor_1'),
    isoImage('plains/floor_2'),
    isoImage('plains/floor_3'),
  ],
  path: isoImage('plains/path'),
  wallTree: isoImage('plains/wall_tree'),
  wallPine: isoImage('plains/tree_pine'),
  wallRuin: isoImage('plains/wall_ruin'),
  wallHedge: isoImage('plains/wall_hedge'),
  bushFlowers: isoImage('plains/bush_flowers'),
  bouldersBerry: isoImage('plains/boulders_berry'),
  houseThatch: isoImage('plains/house_thatch'),
  houseTile: isoImage('plains/house_tile'),
  houseRuin: isoImage('plains/house_ruin'),
  signpost: isoImage('plains/signpost'),
  well: isoImage('plains/well'),
  cart: isoImage('plains/cart'),
  column: isoImage('plains/column'),
  crate: isoImage('plains/crate'),
  fountain: isoImage('plains/fountain'),
  stairs: isoImage('plains/stairs'),
  decalFlowers: isoImage('plains/decal_flowers'),
  decalRocks: isoImage('plains/decal_rocks'),
};

export const IsoForest = {
  floors: [isoImage('forest/floor_0'), isoImage('forest/floor_1')],
  path: isoImage('forest/path'),
  wallTree: isoImage('forest/wall_tree'),
  wallWillow: isoImage('forest/wall_willow'),
  column: isoImage('forest/column'),
  crate: isoImage('forest/crate'),
  fountain: isoImage('forest/fountain'),
  stairs: isoImage('forest/stairs'),
  decalMushrooms: isoImage('forest/decal_mushrooms'),
  decalFerns: isoImage('forest/decal_ferns'),
};

export const IsoCave = {
  floors: [isoImage('cave/floor_0'), isoImage('cave/floor_1')],
  path: isoImage('cave/path'),
  wallCrystal: isoImage('cave/wall_crystal'),
  wallCliff: isoImage('cave/wall_cliff'),
  column: isoImage('cave/column'),
  crate: isoImage('cave/crate'),
  fountain: isoImage('cave/fountain'),
  stairs: isoImage('cave/stairs'),
  decalCrystals: isoImage('cave/decal_crystals'),
  decalRubble: isoImage('cave/decal_rubble'),
};

export const IsoDungeon = {
  floors: [isoImage('dungeon/floor_0'), isoImage('dungeon/floor_1')],
  path: isoImage('dungeon/path'),
  wallBrick: isoImage('dungeon/wall_brick'),
  wallTorch: isoImage('dungeon/wall_torch'),
  column: isoImage('dungeon/column'),
  crate: isoImage('dungeon/crate'),
  fountain: isoImage('dungeon/fountain'),
  stairs: isoImage('dungeon/stairs'),
  banner: isoImage('dungeon/banner'),
  decalSkull: isoImage('dungeon/decal_skull'),
};

export interface BiomeSpritePack {
  floors: HTMLImageElement[];
  path: HTMLImageElement;
  column: HTMLImageElement;
  crate: HTMLImageElement;
  fountain: HTMLImageElement;
  stairs: HTMLImageElement;
  decals: HTMLImageElement[];
}

export const BIOME_SPRITES: Record<BiomeId, BiomeSpritePack> = {
  plains: {
    floors: IsoPlains.floors,
    path: IsoPlains.path,
    column: IsoPlains.column,
    crate: IsoPlains.crate,
    fountain: IsoPlains.fountain,
    stairs: IsoPlains.stairs,
    decals: [IsoPlains.decalFlowers, IsoPlains.decalRocks],
  },
  forest: {
    floors: IsoForest.floors,
    path: IsoForest.path,
    column: IsoForest.column,
    crate: IsoForest.crate,
    fountain: IsoForest.fountain,
    stairs: IsoForest.stairs,
    decals: [IsoForest.decalMushrooms, IsoForest.decalFerns],
  },
  cave: {
    floors: IsoCave.floors,
    path: IsoCave.path,
    column: IsoCave.column,
    crate: IsoCave.crate,
    fountain: IsoCave.fountain,
    stairs: IsoCave.stairs,
    decals: [IsoCave.decalCrystals, IsoCave.decalRubble],
  },
  dungeon: {
    floors: IsoDungeon.floors,
    path: IsoDungeon.path,
    column: IsoDungeon.column,
    crate: IsoDungeon.crate,
    fountain: IsoDungeon.fountain,
    stairs: IsoDungeon.stairs,
    decals: [IsoDungeon.decalSkull],
  },
};

export interface IsoPropStrip {
  image: HTMLImageElement;
  frames: number;
  frameW: number;
  frameH: number;
}

function isoPropStrip(relPath: string, frames: number, frameW = 128, frameH = 128): IsoPropStrip {
  return {
    image: isoImage(relPath),
    frames,
    frameW,
    frameH,
  };
}

export function drawPropStripFrame(
  ctx: CanvasRenderingContext2D,
  strip: IsoPropStrip,
  frame: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): boolean {
  if (!strip.image.complete || strip.image.naturalWidth === 0) return false;
  const f = ((frame % strip.frames) + strip.frames) % strip.frames;
  ctx.drawImage(strip.image, f * strip.frameW, 0, strip.frameW, strip.frameH, dx, dy, dw, dh);
  return true;
}

export const IsoUi = {
  menuKeyArt: isoImage('ui/menu_key_art'),
  victoryArt: isoImage('ui/victory_art'),
  gameoverArt: isoImage('ui/gameover_art'),
};

export const IsoProps = {
  chestClosed: isoImage('props/chest_closed'),
  chestOpen: isoImage('props/chest_open'),
  chest3d: isoPropStrip('props/chest_3d', 10, 128, 128),
  spikes: [
    isoImage('props/spike_f0'),
    isoImage('props/spike_f1'),
    isoImage('props/spike_f2'),
    isoImage('props/spike_f3'),
  ],
  trap3d: isoPropStrip('props/trap_3d', 12, 128, 128),
  fountain3d: isoPropStrip('props/fountain_3d', 12, 128, 128),
  loot3d: {
    potion: isoPropStrip('props/loot_3d_potion', 12, 96, 96),
    weapon: isoPropStrip('props/loot_3d_weapon', 12, 96, 96),
    helm: isoPropStrip('props/loot_3d_helm', 12, 96, 96),
    armor: isoPropStrip('props/loot_3d_armor', 12, 96, 96),
    boots: isoPropStrip('props/loot_3d_boots', 12, 96, 96),
  },
  gateClosed: isoImage('props/gate_closed'),
  gateOpen: isoImage('props/gate_open'),
  bannerYellow: isoImage('props/banner_yellow'),
  bannerRed: isoImage('props/banner_red'),
};

export interface IsoDirSheet {
  image: HTMLImageElement;
  /** Optional per-pixel Slot-ID mask strip matching image dimensions for exact per-item recoloring. */
  mask?: HTMLImageElement;
  frames: number;
  dirs: 8;
  frameW: number;
  frameH: number;
}

function isoDirSheet(relPath: string, frames: number, frameW = 128, frameH = 128, hasMask = false): IsoDirSheet {
  return {
    image: isoImage(relPath),
    mask: hasMask ? isoImage(`${relPath}_mask`) : undefined,
    frames,
    dirs: 8,
    frameW,
    frameH,
  };
}

export type PaladinClipId = 'idle' | 'run' | 'guard' | 'guardWalk' | 'attack' | 'hit' | 'victory';

/** Frame start offset of each clip inside a 24x24 (576-cell, 3072x3072) Holdout gear atlas. */
export const PALADIN_GEAR_CLIP_OFFSET: Record<PaladinClipId, number> = {
  idle: 0,
  run: 12,
  guard: 28,
  guardWalk: 36,
  attack: 48,
  hit: 58,
  victory: 62,
};

/**
 * Modular 3D Holdout-occluded equipment layer atlases (each 24x24 cells = 8 dirs x 72 frames).
 * Extensible cleanly to future slots (shields, capes, pauldrons) with zero combinatorial bloat.
 */
export const IsoPaladinGearLayers = {
  weapons: [
    isoImage('heroes/gear/paladin_wep_0'),
    isoImage('heroes/gear/paladin_wep_1'),
    isoImage('heroes/gear/paladin_wep_2'),
    isoImage('heroes/gear/paladin_wep_3'),
    isoImage('heroes/gear/paladin_wep_4'),
    isoImage('heroes/gear/paladin_wep_5'),
    isoImage('heroes/gear/paladin_wep_6'),
  ],
  helmets: [
    isoImage('heroes/gear/paladin_helm_0'),
    isoImage('heroes/gear/paladin_helm_1'),
    isoImage('heroes/gear/paladin_helm_2'),
    isoImage('heroes/gear/paladin_helm_3'),
    isoImage('heroes/gear/paladin_helm_4'),
    isoImage('heroes/gear/paladin_helm_5'),
  ],
};

/** Draws a single Holdout-occluded 3D gear overlay cell from a 24x24 (3072x3072) gear atlas. */
export function drawPaladinGearLayer(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement | undefined,
  clip: PaladinClipId,
  dirRow: number,
  frame: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  if (!img) return;
  if (img instanceof HTMLImageElement && (!img.complete || img.naturalWidth === 0)) return;
  const idx = dirRow * 72 + PALADIN_GEAR_CLIP_OFFSET[clip] + frame;
  const col = idx % 24;
  const row = Math.floor(idx / 24);
  ctx.drawImage(img, col * 128, row * 128, 128, 128, dx, dy, dw, dh);
}

/**
 * 8-direction (rows: S, SW, W, NW, N, NE, E, SE) 3D-to-2D pre-rendered Paladin atlases
 * rendered on the RTX 4090 with 16-bit cel-shading + crisp dark ink outlines + exact 5-slot masks.
 */
export const IsoPaladinAtlas = {
  idle: isoDirSheet('heroes/paladin_3d_idle', 12, 128, 128, true),
  run: isoDirSheet('heroes/paladin_3d_run', 16, 128, 128, true),
  guard: isoDirSheet('heroes/paladin_3d_guard', 8, 128, 128, true),
  guardWalk: isoDirSheet('heroes/paladin_3d_guard_walk', 12, 128, 128, true),
  attack: isoDirSheet('heroes/paladin_3d_attack', 10, 128, 128, true),
  hit: isoDirSheet('heroes/paladin_3d_hit', 4, 128, 128, true),
  victory: isoDirSheet('heroes/paladin_3d_victory', 10, 128, 128, true),
};

export const IsoPaladin = {
  idle: [
    isoImage('heroes/paladin_idle_f0'),
    isoImage('heroes/paladin_idle_f1'),
  ],
  run: [
    isoImage('heroes/paladin_run_f0'),
    isoImage('heroes/paladin_run_f1'),
    isoImage('heroes/paladin_run_f2'),
    isoImage('heroes/paladin_run_f3'),
  ],
  guardIdle: [
    isoImage('heroes/paladin_guard_f0'),
    isoImage('heroes/paladin_guard_f1'),
  ],
  guardWalk: [
    isoImage('heroes/paladin_guard_walk_f0'),
    isoImage('heroes/paladin_guard_walk_f1'),
    isoImage('heroes/paladin_guard_walk_f2'),
    isoImage('heroes/paladin_guard_walk_f3'),
  ],
  attack: [
    isoImage('heroes/paladin_attack_f0'),
    isoImage('heroes/paladin_attack_f1'),
  ],
  hit: isoImage('heroes/paladin_hit_f0'),
  victory: isoImage('heroes/paladin_victory_f0'),
};

export type LocomotionKind = 'hop' | 'fly' | 'scuttle' | 'walk' | 'heavy';

export interface EnemyTint {
  r: number;
  g: number;
  b: number;
  strength: number;
}

export interface IsoEnemyClip {
  idle: HTMLImageElement[];
  run: HTMLImageElement[];
  /** Optional 8-direction 3D-to-2D pre-rendered idle + run sprite strips (Act 1+ rollout). */
  atlas?: {
    idle: IsoDirSheet;
    run: IsoDirSheet;
  };
  /** Target screen height (CSS px at zoom 1) for crisp consistent proportions. */
  heightPx: number;
  /** Seconds per run frame. */
  runCadence: number;
  locomotion: LocomotionKind;
  tint?: EnemyTint;
}

function enemyClip(
  name: string,
  heightPx: number,
  runCadence: number,
  locomotion: LocomotionKind,
  atlasSpec?: { idleFrames: number; runFrames: number; cellPx?: number },
  tint?: EnemyTint,
): IsoEnemyClip {
  const cell = atlasSpec?.cellPx ?? 128;
  return {
    idle: [isoImage(`enemies/${name}_idle_f0`), isoImage(`enemies/${name}_idle_f1`)],
    run: [
      isoImage(`enemies/${name}_run_f0`),
      isoImage(`enemies/${name}_run_f1`),
      isoImage(`enemies/${name}_run_f2`),
      isoImage(`enemies/${name}_run_f3`),
    ],
    atlas: atlasSpec
      ? {
          idle: isoDirSheet(`enemies/${name}_3d_idle`, atlasSpec.idleFrames, cell, cell),
          run: isoDirSheet(`enemies/${name}_3d_run`, atlasSpec.runFrames, cell, cell),
        }
      : undefined,
    heightPx,
    runCadence,
    locomotion,
    tint,
  };
}

export const ISO_ENEMIES: Record<EnemyKind, IsoEnemyClip> = {
  slime: enemyClip('slime', 68, 0.13, 'hop', { idleFrames: 8, runFrames: 12 }),
  goblin: enemyClip('goblin', 82, 0.105, 'walk', { idleFrames: 8, runFrames: 12 }),
  goblin_archer: enemyClip('goblin_archer', 82, 0.115, 'walk', { idleFrames: 8, runFrames: 12 }),
  bat: enemyClip('bat', 82, 0.095, 'fly', { idleFrames: 8, runFrames: 12 }),
  demon: enemyClip('demon', 84, 0.11, 'walk', { idleFrames: 8, runFrames: 12 }),
  spider: enemyClip('spider', 78, 0.09, 'scuttle', { idleFrames: 8, runFrames: 12 }),
  bone_archer: enemyClip('bone_archer', 84, 0.115, 'walk', { idleFrames: 8, runFrames: 12 }),
  ghost: enemyClip('ghost', 86, 0.13, 'fly', { idleFrames: 8, runFrames: 12 }),
  wizard: enemyClip('wizard', 88, 0.12, 'walk', { idleFrames: 8, runFrames: 12 }),
  knight: enemyClip('knight', 102, 0.125, 'heavy', { idleFrames: 8, runFrames: 12 }),
  boss_demon: enemyClip('boss_demon', 168, 0.15, 'heavy', { idleFrames: 10, runFrames: 14, cellPx: 192 }),
  boss_zombie: enemyClip('boss_zombie', 172, 0.155, 'heavy', { idleFrames: 10, runFrames: 14, cellPx: 192 }),
};

const tintedEnemyCache = new Map<string, HTMLCanvasElement>();

/** Returns a luminance-preserving tinted copy of an enemy sprite frame, cached once per key. */
export function getTintedEnemyFrame(img: HTMLImageElement, tint?: EnemyTint): HTMLImageElement | HTMLCanvasElement {
  if (!tint || !img.complete || img.naturalWidth === 0) return img;
  const key = `${img.src}|${tint.r},${tint.g},${tint.b},${tint.strength}`;
  const hit = tintedEnemyCache.get(key);
  if (hit) return hit;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  const s = tint.strength;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 32) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (Math.max(r, g, b) < 48) continue;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 145;
    d[i] = Math.min(255, Math.round(r + (tint.r * lum - r) * s));
    d[i + 1] = Math.min(255, Math.round(g + (tint.g * lum - g) * s));
    d[i + 2] = Math.min(255, Math.round(b + (tint.b * lum - b) * s));
  }
  ctx.putImageData(id, 0, 0);
  tintedEnemyCache.set(key, canvas);
  return canvas;
}

export function isoSpritesReady(): Promise<void> {
  return Promise.all(
    allIsoImages.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }),
    ),
  ).then(() => undefined);
}
