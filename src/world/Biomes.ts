export type BiomeId = 'plains' | 'forest' | 'cave' | 'dungeon';

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  /** True for wide organic open-area maps (roads, groves, landmarks); false for room-and-corridor layouts. */
  isOpenWorld: boolean;
  /** Exterior canvas fill framing the map edge. */
  bgFill: string;
  /** Dark-descent exterior canvas fill. */
  darkBgFill: string;
  /** Subtle screen-edge vignette tint (RGB triplet). */
  vignetteRgb: string;
  vignetteAlpha: number;
  /** Subtle ambient shadow tint under border walls. */
  borderShade: string;
  /** Fountain shimmer RGB triplet. */
  fountainGlowRgb: string;
  /** Portal/stairs ground beacon RGB triplet. */
  portalGlowRgb: string;
}

export const BIOMES: Record<BiomeId, BiomeConfig> = {
  plains: {
    id: 'plains',
    name: 'Sunlit Plains',
    isOpenWorld: true,
    bgFill: '#182b1d',
    darkBgFill: '#0e1612',
    vignetteRgb: '10,20,12',
    vignetteAlpha: 0.36,
    borderShade: 'rgba(10, 26, 14, 0.34)',
    fountainGlowRgb: '110, 230, 255',
    portalGlowRgb: '255, 224, 120',
  },
  forest: {
    id: 'forest',
    name: 'Enchanted Forest',
    isOpenWorld: true,
    bgFill: '#112219',
    darkBgFill: '#09120e',
    vignetteRgb: '6,18,12',
    vignetteAlpha: 0.46,
    borderShade: 'rgba(6, 22, 14, 0.42)',
    fountainGlowRgb: '90, 240, 230',
    portalGlowRgb: '150, 255, 180',
  },
  cave: {
    id: 'cave',
    name: 'Crystal Caverns',
    isOpenWorld: true,
    bgFill: '#121824',
    darkBgFill: '#090c14',
    vignetteRgb: '8,14,26',
    vignetteAlpha: 0.56,
    borderShade: 'rgba(10, 18, 32, 0.48)',
    fountainGlowRgb: '85, 225, 255',
    portalGlowRgb: '255, 195, 95',
  },
  dungeon: {
    id: 'dungeon',
    name: 'Ancient Keep',
    isOpenWorld: false,
    bgFill: '#110f1a',
    darkBgFill: '#08060e',
    vignetteRgb: '8,6,16',
    vignetteAlpha: 0.62,
    borderShade: 'rgba(8, 6, 16, 0.5)',
    fountainGlowRgb: '115, 210, 255',
    portalGlowRgb: '255, 215, 110',
  },
};

const BIOME_ORDER: BiomeId[] = ['plains', 'forest', 'cave', 'dungeon'];

/** Every 5 depths (ending on each boss floor) advances into the next fantasy biome. */
export function biomeIdForDepth(depth: number): BiomeId {
  const act = Math.floor(Math.max(0, depth - 1) / 5);
  return BIOME_ORDER[act % BIOME_ORDER.length];
}

export function biomeForDepth(depth: number): BiomeConfig {
  return BIOMES[biomeIdForDepth(depth)];
}
