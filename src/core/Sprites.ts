import floorUrl from '../assets/sprites/floor.png';
import pathUrl from '../assets/sprites/path.png';
import wallUrl from '../assets/sprites/wall.png';
import crateUrl from '../assets/sprites/crate.png';
import heroUrl from '../assets/sprites/hero.png';
import slimeUrl from '../assets/sprites/slime.png';
import goblinUrl from '../assets/sprites/goblin.png';
import demonUrl from '../assets/sprites/demon.png';
import chestClosedUrl from '../assets/sprites/chest-closed.png';
import chestOpenUrl from '../assets/sprites/chest-open.png';
import daggerUrl from '../assets/sprites/dagger.png';
import swordIronUrl from '../assets/sprites/sword-iron.png';
import swordRubyUrl from '../assets/sprites/sword-ruby.png';
import potionUrl from '../assets/sprites/potion.png';
import floorBUrl from '../assets/sprites/floor-b.png';
import floorCUrl from '../assets/sprites/floor-c.png';
import floorDUrl from '../assets/sprites/floor-d.png';
import stairsUrl from '../assets/sprites/stairs.png';
import wizardUrl from '../assets/sprites/wizard.png';
import knightUrl from '../assets/sprites/knight.png';
import batUrl from '../assets/sprites/bat.png';
import ghostUrl from '../assets/sprites/ghost.png';
import spiderUrl from '../assets/sprites/spider.png';
import materialsPouchUrl from '../assets/sprites/materials-pouch.png';
import heroMageUrl from '../assets/sprites/hero-mage.png';
import heroArcherUrl from '../assets/sprites/hero-archer.png';
import staffUrl from '../assets/sprites/staff.png';
import bowUrl from '../assets/sprites/bow.png';
import arrowUrl from '../assets/sprites/arrow.png';

function image(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

export const Sprites = {
  floor: image(floorUrl),
  path: image(pathUrl),
  wall: image(wallUrl),
  crate: image(crateUrl),
  hero: image(heroUrl),
  slime: image(slimeUrl),
  goblin: image(goblinUrl),
  demon: image(demonUrl),
  chestClosed: image(chestClosedUrl),
  chestOpen: image(chestOpenUrl),
  dagger: image(daggerUrl),
  swordIron: image(swordIronUrl),
  swordRuby: image(swordRubyUrl),
  potion: image(potionUrl),
  floorB: image(floorBUrl),
  floorC: image(floorCUrl),
  floorD: image(floorDUrl),
  stairs: image(stairsUrl),
  wizard: image(wizardUrl),
  knight: image(knightUrl),
  bat: image(batUrl),
  ghost: image(ghostUrl),
  spider: image(spiderUrl),
  materialsPouch: image(materialsPouchUrl),
  heroMage: image(heroMageUrl),
  heroArcher: image(heroArcherUrl),
  staff: image(staffUrl),
  bow: image(bowUrl),
  arrow: image(arrowUrl),
};

/**
 * Autotile wall pieces (top-cap/body/side/corner/T-junction/outer-boundary rows) for
 * Milestone 2 ("Autotiled Walls") - see CREDITS.txt's matching section for the neighbor-to-
 * sprite mapping these feed into (src/world/TileMap.ts's `wallSprites()`). Loaded via Vite's
 * import.meta.glob (same pattern as src/core/Animation.ts) instead of ~20 manual imports.
 * `Sprites.wall` (plain wall_mid.png) doubles as this set's body-row "mid" variant.
 */
const wallFrameUrls = import.meta.glob('../assets/sprites/wall_*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

function wallFrame(name: string): HTMLImageElement {
  const url = wallFrameUrls[`../assets/sprites/wall_${name}.png`];
  return image(url ?? '');
}

export const WallTiles = {
  topLeft: wallFrame('top_left'),
  topMid: wallFrame('top_mid'),
  topRight: wallFrame('top_right'),
  left: wallFrame('left'),
  right: wallFrame('right'),
  edgeLeft: wallFrame('edge_left'),
  edgeRight: wallFrame('edge_right'),
  edgeMidLeft: wallFrame('edge_mid_left'),
  edgeMidRight: wallFrame('edge_mid_right'),
  edgeTopLeft: wallFrame('edge_top_left'),
  edgeTopRight: wallFrame('edge_top_right'),
  edgeBottomLeft: wallFrame('edge_bottom_left'),
  edgeBottomRight: wallFrame('edge_bottom_right'),
  tshapeLeft: wallFrame('edge_tshape_left'),
  tshapeRight: wallFrame('edge_tshape_right'),
  tshapeBottomLeft: wallFrame('edge_tshape_bottom_left'),
  tshapeBottomRight: wallFrame('edge_tshape_bottom_right'),
  outerFrontLeft: wallFrame('outer_front_left'),
  outerFrontRight: wallFrame('outer_front_right'),
  outerMidLeft: wallFrame('outer_mid_left'),
  outerMidRight: wallFrame('outer_mid_right'),
  outerTopLeft: wallFrame('outer_top_left'),
  outerTopRight: wallFrame('outer_top_right'),
  // Milestone 3 ("Level Dressing & Hazards") - wall banners and the fountain set-piece all
  // share the "wall_" filename prefix, so they're already covered by the wallFrameUrls glob
  // above, no glob-pattern change needed.
  bannerRed: wallFrame('banner_red'),
  bannerBlue: wallFrame('banner_blue'),
  bannerGreen: wallFrame('banner_green'),
  bannerYellow: wallFrame('banner_yellow'),
  fountainTop1: wallFrame('fountain_top_1'),
  fountainTop2: wallFrame('fountain_top_2'),
  fountainTop3: wallFrame('fountain_top_3'),
  fountainMidBlueF0: wallFrame('fountain_mid_blue_anim_f0'),
  fountainMidBlueF1: wallFrame('fountain_mid_blue_anim_f1'),
  fountainMidBlueF2: wallFrame('fountain_mid_blue_anim_f2'),
  fountainMidRedF0: wallFrame('fountain_mid_red_anim_f0'),
  fountainMidRedF1: wallFrame('fountain_mid_red_anim_f1'),
  fountainMidRedF2: wallFrame('fountain_mid_red_anim_f2'),
  fountainBasinBlueF0: wallFrame('fountain_basin_blue_anim_f0'),
  fountainBasinBlueF1: wallFrame('fountain_basin_blue_anim_f1'),
  fountainBasinBlueF2: wallFrame('fountain_basin_blue_anim_f2'),
  fountainBasinRedF0: wallFrame('fountain_basin_red_anim_f0'),
  fountainBasinRedF1: wallFrame('fountain_basin_red_anim_f1'),
  fountainBasinRedF2: wallFrame('fountain_basin_red_anim_f2'),
};

/**
 * Column (freestanding + wall-mounted) and skull/floor-spike frames for Milestone 3 - these
 * don't share the "wall_" filename prefix, so they need their own glob instead of folding into
 * wallFrameUrls above.
 */
const propFrameUrls = import.meta.glob(
  [
    '../assets/sprites/column.png',
    '../assets/sprites/column_wall.png',
    '../assets/sprites/skull.png',
    '../assets/sprites/floor_spikes_anim_f0.png',
    '../assets/sprites/floor_spikes_anim_f1.png',
    '../assets/sprites/floor_spikes_anim_f2.png',
    '../assets/sprites/floor_spikes_anim_f3.png',
    // Milestone 4 ("A Real Boss Fight") - door frame/leaf pieces for the sealed boss arena.
    '../assets/sprites/doors_frame_left.png',
    '../assets/sprites/doors_frame_right.png',
    '../assets/sprites/doors_frame_top.png',
    '../assets/sprites/doors_leaf_closed.png',
    '../assets/sprites/doors_leaf_open.png',
  ],
  { eager: true, import: 'default', query: '?url' },
) as Record<string, string>;

function propFrame(name: string): HTMLImageElement {
  const url = propFrameUrls[`../assets/sprites/${name}.png`];
  return image(url ?? '');
}

export const PropTiles = {
  column: propFrame('column'),
  columnWall: propFrame('column_wall'),
  skull: propFrame('skull'),
  spikeF0: propFrame('floor_spikes_anim_f0'),
  spikeF1: propFrame('floor_spikes_anim_f1'),
  spikeF2: propFrame('floor_spikes_anim_f2'),
  spikeF3: propFrame('floor_spikes_anim_f3'),
  doorFrameLeft: propFrame('doors_frame_left'),
  doorFrameRight: propFrame('doors_frame_right'),
  doorFrameTop: propFrame('doors_frame_top'),
  doorLeafClosed: propFrame('doors_leaf_closed'),
  doorLeafOpen: propFrame('doors_leaf_open'),
};

export function spritesReady(): Promise<void> {
  const all = [...Object.values(Sprites), ...Object.values(WallTiles), ...Object.values(PropTiles)];
  return Promise.all(
    all.map(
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
