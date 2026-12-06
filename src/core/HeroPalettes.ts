/**
 * Character-creator data for the 8 DungeonTileset II hero bodies (0x72, CC0). PURE DATA: no rendering code.
 * The runtime recolors regions of the unmodified frames in src/assets/sprites/heroes/ and overlays the
 * helmet PNGs from src/assets/sprites/heroes/helmets/. Generated and verified with region-colored debug
 * sheets; see CREDITS.txt ("Character creator" section).
 *
 * HOW THE RUNTIME USES THIS
 *  1. For every opaque pixel of a frame, look its source color up in HERO_PALETTES[body] -> (region, shade).
 *  2. If HERO_OVERRIDES[body] has an entry for (frame, x, y), that entry wins (used where one source color
 *     is shared by two regions, e.g. the wizard's hat vs. robe, or #222222 outline vs. eye pixels).
 *  3. Recolor: pick the ramp for the region (clothing/gear/skin/hair preset below, 4 shades each, index 0 =
 *     darkest) and map the pixel's shade through SHADE_MAP[n][shade], where n = HERO_REGION_SHADES[body][region].
 *     shade -1 (only on hat outline pixels) means "keep the source color, but this pixel belongs to the hat".
 *  4. Regions 'outline' and 'other' are never recolored. 'hands' exists on NO body (these chibi sprites
 *     have no visible hands), so GLOVES_LOOKS currently has nothing to paint.
 */

export type HeroBody = 'elf_m' | 'elf_f' | 'dwarf_m' | 'dwarf_f' | 'lizard_m' | 'lizard_f' | 'wizzard_m' | 'wizzard_f';
export type Region = 'skin' | 'hair' | 'torso' | 'legs' | 'hands' | 'feet' | 'hat' | 'eyes' | 'outline' | 'other';
export interface PaletteEntry { color: string; region: Region; shade: number; } // source '#rrggbb'; shade 0 = darkest within that region's ramp
export interface PixelOverride { frame: string; x: number; y: number; region: Region; shade: number; } // frame = file basename (no .png)

export const HERO_BODIES: { id: HeroBody; label: string }[] = [
  { id: 'elf_m', label: 'Elf (male)' },
  { id: 'elf_f', label: 'Elf (female)' },
  { id: 'dwarf_m', label: 'Dwarf (male)' },
  { id: 'dwarf_f', label: 'Dwarf (female)' },
  { id: 'lizard_m', label: 'Lizardfolk (male)' },
  { id: 'lizard_f', label: 'Lizardfolk (female)' },
  { id: 'wizzard_m', label: 'Wizard (male)' },
  { id: 'wizzard_f', label: 'Wizard (female)' },
];

/** Lizard bodies get scale colors (LIZARD_SCALE_PRESETS) instead of SKIN_PRESETS. */
export const IS_LIZARD: Record<HeroBody, boolean> = {
  elf_m: false,
  elf_f: false,
  dwarf_m: false,
  dwarf_f: false,
  lizard_m: true,
  lizard_f: true,
  wizzard_m: false,
  wizzard_f: false,
};

/**
 * Preset ramps have 4 shades (index 0 darkest .. 3 lightest). A region whose source ramp has n shades
 * (HERO_REGION_SHADES) maps source shade i to preset index SHADE_MAP[n][i]. Index 2 is the "base" tone.
 */
export const SHADE_MAP: Record<number, number[]> = { 1: [2], 2: [1, 3], 3: [0, 2, 3] };

/** Number of distinct shades in each body's region ramp (the n for SHADE_MAP). Regions absent from a body are omitted. */
export const HERO_REGION_SHADES: Record<HeroBody, Partial<Record<Region, number>>> = {
  elf_m: { hair: 2, skin: 2, eyes: 1, torso: 2, feet: 1, legs: 1 },
  elf_f: { hair: 2, other: 1, skin: 1, eyes: 1, torso: 2, feet: 1 },
  dwarf_m: { hat: 2, skin: 2, hair: 2, eyes: 1, feet: 1, torso: 1 },
  dwarf_f: { hat: 2, skin: 2, hair: 2, eyes: 1, feet: 1, torso: 1 },
  lizard_m: { skin: 3, eyes: 1, torso: 3, feet: 1 },
  lizard_f: { hair: 2, skin: 3, eyes: 1, torso: 3, feet: 1 },
  wizzard_m: { hat: 2, hair: 2, skin: 2, eyes: 1, torso: 2 },
  wizzard_f: { hat: 2, hair: 2, skin: 2, eyes: 1, torso: 2 },
};

/** Source color -> default region/shade for every opaque color in the body's frames (#222222 = outline). */
export const HERO_PALETTES: Record<HeroBody, PaletteEntry[]> = {
  elf_m: [
    { color: '#5698cc', region: 'eyes', shade: 0 },
    { color: '#3d734f', region: 'feet', shade: 0 },
    { color: '#ee8e2e', region: 'hair', shade: 0 },
    { color: '#facb3e', region: 'hair', shade: 1 },
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#e2b694', region: 'skin', shade: 0 },
    { color: '#fccba3', region: 'skin', shade: 1 },
    { color: '#314152', region: 'torso', shade: 0 },
    { color: '#4ba747', region: 'torso', shade: 1 },
  ],
  elf_f: [
    { color: '#5698cc', region: 'eyes', shade: 0 },
    { color: '#1f1833', region: 'feet', shade: 0 },
    { color: '#ee8e2e', region: 'hair', shade: 0 },
    { color: '#facb3e', region: 'hair', shade: 1 },
    { color: '#da4e38', region: 'other', shade: 0 },
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#fccba3', region: 'skin', shade: 0 },
    { color: '#3d734f', region: 'torso', shade: 0 },
    { color: '#4ba747', region: 'torso', shade: 1 },
  ],
  dwarf_m: [
    { color: '#775c55', region: 'feet', shade: 0 },
    { color: '#e46e33', region: 'hair', shade: 1 },
    { color: '#da4e38', region: 'hat', shade: 0 },
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#c38d70', region: 'skin', shade: 0 },
    { color: '#d8a57d', region: 'skin', shade: 1 },
    { color: '#7b8994', region: 'torso', shade: 0 },
  ],
  dwarf_f: [
    { color: '#9f294e', region: 'feet', shade: 0 },
    { color: '#ee8e2e', region: 'hair', shade: 0 },
    { color: '#facb3e', region: 'hat', shade: 1 },
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#c38d70', region: 'skin', shade: 0 },
    { color: '#d8a57d', region: 'skin', shade: 1 },
    { color: '#dc4a7b', region: 'torso', shade: 0 },
  ],
  lizard_m: [
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#314152', region: 'skin', shade: 0 },
    { color: '#3d734f', region: 'skin', shade: 1 },
    { color: '#4ba747', region: 'skin', shade: 2 },
    { color: '#483b3a', region: 'torso', shade: 0 },
    { color: '#775c55', region: 'torso', shade: 1 },
    { color: '#d3bfa9', region: 'torso', shade: 2 },
  ],
  lizard_f: [
    { color: '#9f294e', region: 'hair', shade: 0 },
    { color: '#da4e38', region: 'hair', shade: 1 },
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#314152', region: 'skin', shade: 0 },
    { color: '#417089', region: 'skin', shade: 1 },
    { color: '#49a790', region: 'skin', shade: 2 },
    { color: '#62232f', region: 'torso', shade: 0 },
    { color: '#8f4029', region: 'torso', shade: 1 },
    { color: '#d3bfa9', region: 'torso', shade: 2 },
  ],
  wizzard_m: [
    { color: '#d3bfa9', region: 'hair', shade: 0 },
    { color: '#fdf7ed', region: 'hair', shade: 1 },
    { color: '#222222', region: 'hat', shade: -1 },
    { color: '#5956bd', region: 'hat', shade: 0 },
    { color: '#5698cc', region: 'hat', shade: 1 },
    { color: '#8a503e', region: 'skin', shade: 0 },
    { color: '#b58057', region: 'skin', shade: 1 },
  ],
  wizzard_f: [
    { color: '#d3bfa9', region: 'hair', shade: 0 },
    { color: '#fdf7ed', region: 'hair', shade: 1 },
    { color: '#5956bd', region: 'hat', shade: 0 },
    { color: '#222222', region: 'outline', shade: 0 },
    { color: '#8a503e', region: 'skin', shade: 0 },
    { color: '#b58057', region: 'skin', shade: 1 },
    { color: '#5698cc', region: 'torso', shade: 1 },
  ],
};

// Compact override encoding: 'x.y.R.s' tokens, R = s skin, h hair, t torso, l legs, f feet, H hat, e eyes, o outline, x other.
const REGION_CODE: Record<string, Region> = { s: 'skin', h: 'hair', t: 'torso', l: 'legs', f: 'feet', g: 'hands', H: 'hat', e: 'eyes', o: 'outline', x: 'other' };
function expand(frame: string, tokens: string): PixelOverride[] {
  return tokens.split(' ').map((t) => {
    const [x, y, r, s] = t.split('.');
    return { frame, x: +x, y: +y, region: REGION_CODE[r], shade: +s };
  });
}

/** Per-pixel region overrides, only where one source color serves two regions (see header). */
export const HERO_OVERRIDES: Record<HeroBody, PixelOverride[]> = {
  elf_m: [
    ...[
      expand('elf_m_idle_anim_f0', '4.24.l.0 5.24.l.0 6.24.l.0 7.24.l.0 8.24.l.0 9.24.l.0 10.24.l.0 11.24.l.0'),
      expand('elf_m_run_anim_f0', '4.24.l.0 5.24.l.0 6.24.l.0 7.24.l.0 8.24.l.0 9.24.l.0 10.24.l.0 11.24.l.0'),
      expand('elf_m_run_anim_f1', '4.22.l.0 5.22.l.0 6.22.l.0 7.22.l.0 8.22.l.0 9.22.l.0 10.22.l.0 11.22.l.0'),
    ].flat(),
  ],
  elf_f: [],
  dwarf_m: [
    ...[
      expand('dwarf_m_hit_anim_f0', '10.3.H.-1 11.3.H.-1 12.3.H.-1 13.3.H.-1 8.4.H.-1 9.4.H.-1 13.4.H.-1 6.5.H.-1 7.5.H.-1 13.5.H.-1 4.6.H.-1 5.6.H.-1 13.6.H.-1 3.7.H.-1 13.7.H.-1 2.8.H.-1 3.8.H.1 12.8.H.-1 2.9.H.-1 3.9.H.1 12.9.H.-1 2.10.H.-1 3.10.H.1 12.10.H.-1 3.11.H.-1 4.11.H.1 13.11.H.-1 5.12.h.0 5.13.h.0 7.13.h.0 8.13.h.0 9.13.h.0 10.13.h.0 11.13.h.0 12.13.h.0 13.13.h.0 14.13.h.0 5.14.h.0 8.14.e.0 9.14.e.0 13.14.e.0 14.14.e.0 6.15.h.0 8.15.e.0 9.15.e.0 13.15.e.0 14.15.e.0 4.16.h.0 4.17.h.0 5.17.h.0 5.18.h.0 6.18.h.0 7.18.h.0 8.18.h.0 9.18.h.0 13.18.h.0 6.19.h.0 7.19.h.0 8.19.h.0 9.19.h.0 10.19.h.0 11.19.h.0 12.19.h.0 13.19.h.0 7.20.h.0 8.20.h.0 9.20.h.0 10.20.h.0 11.20.h.0 12.20.h.0'),
      expand('dwarf_m_idle_anim_f0', '10.7.H.-1 11.7.H.-1 12.7.H.-1 13.7.H.-1 8.8.H.-1 9.8.H.-1 13.8.H.-1 6.9.H.-1 7.9.H.-1 13.9.H.-1 4.10.H.-1 5.10.H.-1 13.10.H.-1 3.11.H.-1 13.11.H.-1 2.12.H.-1 3.12.H.1 12.12.H.-1 2.13.H.-1 3.13.H.1 12.13.H.-1 2.14.H.-1 3.14.H.1 12.14.H.-1 3.15.H.-1 4.15.H.1 13.15.H.-1 5.16.h.0 5.17.h.0 7.17.h.0 8.17.h.0 9.17.h.0 10.17.h.0 11.17.h.0 12.17.h.0 13.17.h.0 14.17.h.0 5.18.h.0 8.18.e.0 9.18.e.0 13.18.e.0 14.18.e.0 6.19.h.0 8.19.e.0 9.19.e.0 13.19.e.0 14.19.e.0 4.20.h.0 4.21.h.0 5.21.h.0 5.22.h.0 6.22.h.0 7.22.h.0 8.22.h.0 9.22.h.0 13.22.h.0 6.23.h.0 7.23.h.0 8.23.h.0 9.23.h.0 10.23.h.0 11.23.h.0 12.23.h.0 13.23.h.0 7.24.h.0 8.24.h.0 9.24.h.0 10.24.h.0 11.24.h.0 12.24.h.0'),
      expand('dwarf_m_idle_anim_f1', '10.7.H.-1 11.7.H.-1 12.7.H.-1 8.8.H.-1 9.8.H.-1 12.8.H.-1 6.9.H.-1 7.9.H.-1 12.9.H.-1 5.10.H.-1 12.10.H.-1 4.11.H.-1 12.11.H.-1 3.12.H.-1 4.12.H.1 11.12.H.-1 3.13.H.-1 4.13.H.1 11.13.H.-1 3.14.H.-1 4.14.H.1 11.14.H.-1 4.15.H.-1 5.15.H.1 12.15.H.-1 4.16.H.-1 5.16.H.1 13.16.H.-1 5.17.h.0 5.18.h.0 7.18.h.0 8.18.h.0 9.18.h.0 10.18.h.0 11.18.h.0 12.18.h.0 13.18.h.0 14.18.h.0 5.19.h.0 8.19.e.0 9.19.e.0 13.19.e.0 14.19.e.0 6.20.h.0 8.20.e.0 9.20.e.0 13.20.e.0 14.20.e.0 4.21.h.0 4.22.h.0 5.22.h.0 5.23.h.0 6.23.h.0 7.23.h.0 8.23.h.0 9.23.h.0 13.23.h.0 6.24.h.0 7.24.h.0 8.24.h.0 9.24.h.0 10.24.h.0 11.24.h.0 12.24.h.0 13.24.h.0 7.25.h.0 8.25.h.0 9.25.h.0 10.25.h.0 11.25.h.0 12.25.h.0'),
      expand('dwarf_m_idle_anim_f2', '10.8.H.-1 11.8.H.-1 12.8.H.-1 8.9.H.-1 9.9.H.-1 12.9.H.-1 6.10.H.-1 7.10.H.-1 12.10.H.-1 5.11.H.-1 12.11.H.-1 4.12.H.-1 12.12.H.-1 3.13.H.-1 4.13.H.1 11.13.H.-1 3.14.H.-1 4.14.H.1 11.14.H.-1 3.15.H.-1 4.15.H.1 11.15.H.-1 4.16.H.-1 5.16.H.1 12.16.H.-1 4.17.H.-1 5.17.H.1 13.17.H.-1 5.18.h.0 5.19.h.0 7.19.h.0 8.19.h.0 9.19.h.0 10.19.h.0 11.19.h.0 12.19.h.0 13.19.h.0 14.19.h.0 5.20.h.0 8.20.e.0 9.20.e.0 13.20.e.0 14.20.e.0 6.21.h.0 8.21.e.0 9.21.e.0 13.21.e.0 14.21.e.0 4.22.h.0 4.23.h.0 5.23.h.0 5.24.h.0 6.24.h.0 7.24.h.0 8.24.h.0 9.24.h.0 13.24.h.0 6.25.h.0 7.25.h.0 8.25.h.0 9.25.h.0 10.25.h.0 11.25.h.0 12.25.h.0 13.25.h.0 5.26.h.0 6.26.h.0 7.26.h.0 8.26.h.0'),
      expand('dwarf_m_idle_anim_f3', '10.11.H.-1 11.11.H.-1 12.11.H.-1 13.11.H.-1 14.11.H.-1 8.12.H.-1 9.12.H.-1 14.12.H.-1 6.13.H.-1 7.13.H.-1 14.13.H.-1 4.14.H.-1 5.14.H.-1 14.14.H.-1 2.15.H.-1 3.15.H.-1 14.15.H.-1 2.16.H.-1 3.16.H.1 13.16.H.-1 5.17.h.0 6.17.h.0 5.18.h.0 7.18.h.0 8.18.h.0 9.18.h.0 10.18.h.0 11.18.h.0 12.18.h.0 13.18.h.0 14.18.h.0 5.19.h.0 8.19.e.0 9.19.e.0 13.19.e.0 14.19.e.0 6.20.h.0 8.20.e.0 9.20.e.0 13.20.e.0 14.20.e.0 4.21.h.0 4.22.h.0 5.22.h.0 5.23.h.0 6.23.h.0 5.24.h.0 6.24.h.0 7.24.h.0 8.24.h.0 9.24.h.0 10.24.h.0 11.24.h.0 12.24.h.0 13.24.h.0 6.25.h.0 7.25.h.0 8.25.h.0 9.25.h.0 10.25.h.0 11.25.h.0 12.25.h.0 13.25.h.0 7.26.h.0 8.26.h.0'),
      expand('dwarf_m_run_anim_f0', '10.6.H.-1 11.6.H.-1 12.6.H.-1 13.6.H.-1 8.7.H.-1 9.7.H.-1 13.7.H.-1 6.8.H.-1 7.8.H.-1 13.8.H.-1 4.9.H.-1 5.9.H.-1 13.9.H.-1 3.10.H.-1 13.10.H.-1 2.11.H.-1 3.11.H.1 12.11.H.-1 2.12.H.-1 3.12.H.1 12.12.H.-1 2.13.H.-1 3.13.H.1 12.13.H.-1 3.14.H.-1 4.14.H.1 13.14.H.-1 4.15.h.0 4.16.h.0 6.16.h.0 7.16.h.0 8.16.h.0 9.16.h.0 10.16.h.0 11.16.h.0 12.16.h.0 13.16.h.0 4.17.h.0 7.17.e.0 8.17.e.0 12.17.e.0 13.17.e.0 5.18.h.0 7.18.e.0 8.18.e.0 12.18.e.0 13.18.e.0 3.19.h.0 3.20.h.0 4.20.h.0 4.21.h.0 5.21.h.0 6.21.h.0 7.21.h.0 8.21.h.0 12.21.h.0 5.22.h.0 6.22.h.0 7.22.h.0 8.22.h.0 9.22.h.0 10.22.h.0 11.22.h.0 12.22.h.0 6.23.h.0 7.23.h.0 8.23.h.0 9.23.h.0 10.23.h.0 11.23.h.0'),
      expand('dwarf_m_run_anim_f1', '8.4.H.-1 9.4.H.-1 10.4.H.-1 11.4.H.-1 6.5.H.-1 7.5.H.-1 11.5.H.-1 4.6.H.-1 5.6.H.-1 11.6.H.-1 2.7.H.-1 3.7.H.-1 11.7.H.-1 1.8.H.-1 11.8.H.-1 1.9.H.-1 2.9.H.1 12.9.H.-1 2.10.H.-1 3.10.H.1 12.10.H.-1 2.11.H.-1 3.11.H.1 12.11.H.-1 3.12.H.-1 4.12.H.1 13.12.H.-1 4.13.h.0 4.14.h.0 6.14.h.0 7.14.h.0 8.14.h.0 9.14.h.0 10.14.h.0 11.14.h.0 12.14.h.0 13.14.h.0 4.15.h.0 7.15.e.0 8.15.e.0 12.15.e.0 13.15.e.0 5.16.h.0 7.16.e.0 8.16.e.0 12.16.e.0 13.16.e.0 3.17.h.0 3.18.h.0 4.18.h.0 4.19.h.0 5.19.h.0 6.19.h.0 7.19.h.0 8.19.h.0 12.19.h.0 5.20.h.0 6.20.h.0 7.20.h.0 8.20.h.0 9.20.h.0 10.20.h.0 11.20.h.0 12.20.h.0 6.21.h.0 7.21.h.0 8.21.h.0 9.21.h.0 10.21.h.0 11.21.h.0'),
      expand('dwarf_m_run_anim_f2', '7.5.H.-1 8.5.H.-1 9.5.H.-1 10.5.H.-1 5.6.H.-1 6.6.H.-1 10.6.H.-1 3.7.H.-1 4.7.H.-1 10.7.H.-1 2.8.H.-1 10.8.H.-1 1.9.H.-1 11.9.H.-1 1.10.H.-1 2.10.H.1 11.10.H.-1 2.11.H.-1 3.11.H.1 12.11.H.-1 2.12.H.-1 3.12.H.1 12.12.H.-1 3.13.H.-1 4.13.H.1 13.13.H.-1 4.14.h.0 4.15.h.0 6.15.h.0 7.15.h.0 8.15.h.0 9.15.h.0 10.15.h.0 11.15.h.0 12.15.h.0 13.15.h.0 4.16.h.0 7.16.e.0 8.16.e.0 12.16.e.0 13.16.e.0 5.17.h.0 7.17.e.0 8.17.e.0 12.17.e.0 13.17.e.0 3.18.h.0 3.19.h.0 4.19.h.0 4.20.h.0 5.20.h.0 6.20.h.0 7.20.h.0 8.20.h.0 12.20.h.0 5.21.h.0 6.21.h.0 7.21.h.0 8.21.h.0 9.21.h.0 10.21.h.0 11.21.h.0 12.21.h.0 6.22.h.0 7.22.h.0 8.22.h.0 9.22.h.0 10.22.h.0 11.22.h.0'),
      expand('dwarf_m_run_anim_f3', '7.7.H.-1 8.7.H.-1 9.7.H.-1 10.7.H.-1 5.8.H.-1 6.8.H.-1 10.8.H.-1 4.9.H.-1 10.9.H.-1 2.10.H.-1 3.10.H.-1 11.10.H.-1 1.11.H.-1 11.11.H.-1 1.12.H.-1 2.12.H.1 11.12.H.-1 2.13.H.-1 3.13.H.1 12.13.H.-1 2.14.H.-1 3.14.H.1 12.14.H.-1 3.15.H.-1 4.15.H.1 13.15.H.-1 4.16.h.0 4.17.h.0 6.17.h.0 7.17.h.0 8.17.h.0 9.17.h.0 10.17.h.0 11.17.h.0 12.17.h.0 13.17.h.0 4.18.h.0 7.18.e.0 8.18.e.0 12.18.e.0 13.18.e.0 5.19.h.0 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.h.0 3.21.h.0 4.21.h.0 4.22.h.0 5.22.h.0 6.22.h.0 7.22.h.0 8.22.h.0 12.22.h.0 5.23.h.0 6.23.h.0 7.23.h.0 8.23.h.0 9.23.h.0 10.23.h.0 11.23.h.0 12.23.h.0 6.24.h.0 7.24.h.0 8.24.h.0 9.24.h.0 10.24.h.0 11.24.h.0'),
    ].flat(),
  ],
  dwarf_f: [
    ...[
      expand('dwarf_f_hit_anim_f0', '10.3.H.-1 11.3.H.-1 12.3.H.-1 13.3.H.-1 8.4.H.-1 9.4.H.-1 13.4.H.-1 6.5.H.-1 7.5.H.-1 13.5.H.-1 4.6.H.-1 5.6.H.-1 13.6.H.-1 3.7.H.-1 13.7.H.-1 2.8.H.-1 3.8.H.0 12.8.H.-1 2.9.H.-1 3.9.H.0 12.9.H.-1 2.10.H.-1 3.10.H.0 12.10.H.-1 3.11.H.-1 4.11.H.0 13.11.H.-1 5.12.h.1 5.13.h.1 8.13.h.1 9.13.h.1 13.13.h.1 14.13.h.1 5.14.h.1 8.14.e.0 9.14.e.0 13.14.e.0 14.14.e.0 6.15.h.1 8.15.e.0 9.15.e.0 13.15.e.0 14.15.e.0 4.16.h.1 4.17.h.1 5.17.h.1 5.18.h.1 6.18.h.1 7.18.h.1 8.18.h.1 9.18.h.1 13.18.h.1 6.19.h.1 7.19.h.1 8.19.h.1 9.19.h.1 10.19.h.1 11.19.h.1 12.19.h.1 13.19.h.1 7.20.h.1 8.20.h.1 9.20.h.1 10.20.h.1 11.20.h.1 12.20.h.1'),
      expand('dwarf_f_idle_anim_f0', '10.7.H.-1 11.7.H.-1 12.7.H.-1 13.7.H.-1 8.8.H.-1 9.8.H.-1 13.8.H.-1 6.9.H.-1 7.9.H.-1 13.9.H.-1 4.10.H.-1 5.10.H.-1 13.10.H.-1 3.11.H.-1 13.11.H.-1 2.12.H.-1 3.12.H.0 12.12.H.-1 2.13.H.-1 3.13.H.0 12.13.H.-1 2.14.H.-1 3.14.H.0 12.14.H.-1 3.15.H.-1 4.15.H.0 13.15.H.-1 5.16.h.1 5.17.h.1 8.17.h.1 9.17.h.1 13.17.h.1 14.17.h.1 5.18.h.1 8.18.e.0 9.18.e.0 13.18.e.0 14.18.e.0 6.19.h.1 8.19.e.0 9.19.e.0 13.19.e.0 14.19.e.0 4.21.h.1 5.21.h.1 5.22.h.1 6.22.h.1 7.22.h.1 8.22.h.1 9.22.h.1 13.22.h.1 6.23.h.1 7.23.h.1 8.23.h.1 9.23.h.1 10.23.h.1 11.23.h.1 12.23.h.1 13.23.h.1 7.24.h.1 8.24.h.1 9.24.h.1 10.24.h.1 11.24.h.1 12.24.h.1'),
      expand('dwarf_f_idle_anim_f1', '10.7.H.-1 11.7.H.-1 12.7.H.-1 8.8.H.-1 9.8.H.-1 12.8.H.-1 6.9.H.-1 7.9.H.-1 12.9.H.-1 5.10.H.-1 12.10.H.-1 4.11.H.-1 12.11.H.-1 3.12.H.-1 4.12.H.0 11.12.H.-1 3.13.H.-1 4.13.H.0 11.13.H.-1 3.14.H.-1 4.14.H.0 11.14.H.-1 4.15.H.-1 5.15.H.0 12.15.H.-1 4.16.H.-1 5.16.H.0 13.16.H.-1 5.17.h.1 5.18.h.1 8.18.h.1 9.18.h.1 13.18.h.1 14.18.h.1 5.19.h.1 8.19.e.0 9.19.e.0 13.19.e.0 14.19.e.0 6.20.h.1 8.20.e.0 9.20.e.0 13.20.e.0 14.20.e.0 4.21.h.1 4.22.h.1 5.22.h.1 5.23.h.1 6.23.h.1 7.23.h.1 8.23.h.1 9.23.h.1 13.23.h.1 6.24.h.1 7.24.h.1 8.24.h.1 9.24.h.1 10.24.h.1 11.24.h.1 12.24.h.1 13.24.h.1 7.25.h.1 8.25.h.1 9.25.h.1 10.25.h.1 11.25.h.1 12.25.h.1'),
      expand('dwarf_f_idle_anim_f2', '10.8.H.-1 11.8.H.-1 12.8.H.-1 8.9.H.-1 9.9.H.-1 12.9.H.-1 6.10.H.-1 7.10.H.-1 12.10.H.-1 5.11.H.-1 12.11.H.-1 4.12.H.-1 12.12.H.-1 3.13.H.-1 4.13.H.0 11.13.H.-1 3.14.H.-1 4.14.H.0 11.14.H.-1 3.15.H.-1 4.15.H.0 11.15.H.-1 4.16.H.-1 5.16.H.0 12.16.H.-1 4.17.H.-1 5.17.H.0 13.17.H.-1 5.18.h.1 5.19.h.1 8.19.h.1 9.19.h.1 13.19.h.1 14.19.h.1 5.20.h.1 8.20.e.0 9.20.e.0 13.20.e.0 14.20.e.0 6.21.h.1 8.21.e.0 9.21.e.0 13.21.e.0 14.21.e.0 4.22.h.1 4.23.h.1 5.23.h.1 5.24.h.1 6.24.h.1 7.24.h.1 8.24.h.1 9.24.h.1 13.24.h.1 6.25.h.1 7.25.h.1 8.25.h.1 9.25.h.1 10.25.h.1 11.25.h.1 12.25.h.1 13.25.h.1 5.26.h.1 6.26.h.1 7.26.h.1 8.26.h.1'),
      expand('dwarf_f_idle_anim_f3', '10.11.H.-1 11.11.H.-1 12.11.H.-1 13.11.H.-1 14.11.H.-1 8.12.H.-1 9.12.H.-1 14.12.H.-1 6.13.H.-1 7.13.H.-1 14.13.H.-1 4.14.H.-1 5.14.H.-1 14.14.H.-1 2.15.H.-1 3.15.H.-1 14.15.H.-1 2.16.H.-1 3.16.H.0 13.16.H.-1 5.17.h.1 6.17.h.1 5.18.h.1 8.18.h.1 9.18.h.1 13.18.h.1 14.18.h.1 5.19.h.1 8.19.e.0 9.19.e.0 13.19.e.0 14.19.e.0 6.20.h.1 8.20.e.0 9.20.e.0 13.20.e.0 14.20.e.0 4.21.h.1 4.22.h.1 5.22.h.1 5.23.h.1 6.23.h.1 5.24.h.1 6.24.h.1 7.24.h.1 8.24.h.1 9.24.h.1 10.24.h.1 11.24.h.1 12.24.h.1 13.24.h.1 6.25.h.1 7.25.h.1 8.25.h.1 9.25.h.1 10.25.h.1 11.25.h.1 12.25.h.1 13.25.h.1 7.26.h.1 8.26.h.1'),
      expand('dwarf_f_run_anim_f0', '10.6.H.-1 11.6.H.-1 12.6.H.-1 13.6.H.-1 8.7.H.-1 9.7.H.-1 13.7.H.-1 6.8.H.-1 7.8.H.-1 13.8.H.-1 4.9.H.-1 5.9.H.-1 13.9.H.-1 3.10.H.-1 13.10.H.-1 2.11.H.-1 3.11.H.0 12.11.H.-1 2.12.H.-1 3.12.H.0 12.12.H.-1 2.13.H.-1 3.13.H.0 12.13.H.-1 3.14.H.-1 4.14.H.0 13.14.H.-1 4.15.h.1 4.16.h.1 7.16.h.1 8.16.h.1 12.16.h.1 13.16.h.1 4.17.h.1 7.17.e.0 8.17.e.0 12.17.e.0 13.17.e.0 5.18.h.1 7.18.e.0 8.18.e.0 12.18.e.0 13.18.e.0 3.19.h.1 3.20.h.1 4.20.h.1 4.21.h.1 5.21.h.1 6.21.h.1 7.21.h.1 8.21.h.1 12.21.h.1 5.22.h.1 6.22.h.1 7.22.h.1 8.22.h.1 9.22.h.1 10.22.h.1 11.22.h.1 12.22.h.1 6.23.h.1 7.23.h.1 8.23.h.1 9.23.h.1 10.23.h.1 11.23.h.1'),
      expand('dwarf_f_run_anim_f1', '8.4.H.-1 9.4.H.-1 10.4.H.-1 11.4.H.-1 6.5.H.-1 7.5.H.-1 11.5.H.-1 4.6.H.-1 5.6.H.-1 11.6.H.-1 2.7.H.-1 3.7.H.-1 11.7.H.-1 1.8.H.-1 11.8.H.-1 1.9.H.-1 2.9.H.0 12.9.H.-1 2.10.H.-1 3.10.H.0 12.10.H.-1 2.11.H.-1 3.11.H.0 12.11.H.-1 3.12.H.-1 4.12.H.0 13.12.H.-1 4.13.h.1 4.14.h.1 7.14.h.1 8.14.h.1 12.14.h.1 13.14.h.1 4.15.h.1 7.15.e.0 8.15.e.0 12.15.e.0 13.15.e.0 5.16.h.1 7.16.e.0 8.16.e.0 12.16.e.0 13.16.e.0 3.17.h.1 3.18.h.1 4.18.h.1 4.19.h.1 5.19.h.1 6.19.h.1 7.19.h.1 8.19.h.1 12.19.h.1 5.20.h.1 6.20.h.1 7.20.h.1 8.20.h.1 9.20.h.1 10.20.h.1 11.20.h.1 12.20.h.1 6.21.h.1 7.21.h.1 8.21.h.1 9.21.h.1 10.21.h.1 11.21.h.1'),
      expand('dwarf_f_run_anim_f2', '7.5.H.-1 8.5.H.-1 9.5.H.-1 10.5.H.-1 5.6.H.-1 6.6.H.-1 10.6.H.-1 3.7.H.-1 4.7.H.-1 10.7.H.-1 2.8.H.-1 10.8.H.-1 1.9.H.-1 11.9.H.-1 1.10.H.-1 2.10.H.0 11.10.H.-1 2.11.H.-1 3.11.H.0 12.11.H.-1 2.12.H.-1 3.12.H.0 12.12.H.-1 3.13.H.-1 4.13.H.0 13.13.H.-1 4.14.h.1 4.15.h.1 7.15.h.1 8.15.h.1 12.15.h.1 13.15.h.1 4.16.h.1 7.16.e.0 8.16.e.0 12.16.e.0 13.16.e.0 5.17.h.1 7.17.e.0 8.17.e.0 12.17.e.0 13.17.e.0 3.18.h.1 3.19.h.1 4.19.h.1 4.20.h.1 5.20.h.1 6.20.h.1 7.20.h.1 8.20.h.1 12.20.h.1 5.21.h.1 6.21.h.1 7.21.h.1 8.21.h.1 9.21.h.1 10.21.h.1 11.21.h.1 12.21.h.1 6.22.h.1 7.22.h.1 8.22.h.1 9.22.h.1 10.22.h.1 11.22.h.1'),
      expand('dwarf_f_run_anim_f3', '7.7.H.-1 8.7.H.-1 9.7.H.-1 10.7.H.-1 5.8.H.-1 6.8.H.-1 10.8.H.-1 4.9.H.-1 10.9.H.-1 2.10.H.-1 3.10.H.-1 11.10.H.-1 1.11.H.-1 11.11.H.-1 1.12.H.-1 2.12.H.0 11.12.H.-1 2.13.H.-1 3.13.H.0 12.13.H.-1 2.14.H.-1 3.14.H.0 12.14.H.-1 3.15.H.-1 4.15.H.0 13.15.H.-1 4.16.h.1 4.17.h.1 7.17.h.1 8.17.h.1 12.17.h.1 13.17.h.1 4.18.h.1 7.18.e.0 8.18.e.0 12.18.e.0 13.18.e.0 5.19.h.1 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.h.1 3.21.h.1 4.21.h.1 4.22.h.1 5.22.h.1 6.22.h.1 7.22.h.1 8.22.h.1 12.22.h.1 5.23.h.1 6.23.h.1 7.23.h.1 8.23.h.1 9.23.h.1 10.23.h.1 11.23.h.1 12.23.h.1 6.24.h.1 7.24.h.1 8.24.h.1 9.24.h.1 10.24.h.1 11.24.h.1'),
    ].flat(),
  ],
  lizard_m: [
    ...[
      expand('lizard_m_hit_anim_f0', '6.13.e.0 7.13.e.0 6.14.e.0 7.14.e.0 2.22.f.0 3.22.f.0 4.22.f.0 5.22.f.0 10.22.f.0 11.22.f.0 12.22.f.0 13.22.f.0'),
      expand('lizard_m_idle_anim_f0', '6.15.e.0 7.15.e.0 6.16.e.0 7.16.e.0 4.25.f.0 5.25.f.0 10.25.f.0 11.25.f.0 4.26.f.0 10.26.f.0'),
      expand('lizard_m_idle_anim_f1', '6.16.e.0 7.16.e.0 6.17.e.0 7.17.e.0 4.26.f.0 5.26.f.0 10.26.f.0 11.26.f.0'),
      expand('lizard_m_idle_anim_f2', '6.18.e.0 7.18.e.0 6.19.e.0 7.19.e.0'),
      expand('lizard_m_idle_anim_f3', '6.16.e.0 7.16.e.0 6.17.e.0 7.17.e.0 4.26.f.0 5.26.f.0 10.26.f.0 11.26.f.0'),
      expand('lizard_m_run_anim_f0', '6.15.e.0 7.15.e.0 6.16.e.0 7.16.e.0 4.25.f.0 5.25.f.0 10.25.f.0 11.25.f.0 4.26.f.0'),
      expand('lizard_m_run_anim_f1', '6.13.e.0 7.13.e.0 6.14.e.0 7.14.e.0 3.23.f.0 4.23.f.0 10.23.f.0 11.23.f.0 12.23.f.0 3.24.f.0'),
      expand('lizard_m_run_anim_f2', '6.15.e.0 7.15.e.0 6.16.e.0 7.16.e.0 11.25.f.0'),
      expand('lizard_m_run_anim_f3', '6.17.e.0 7.17.e.0 6.18.e.0 7.18.e.0 6.26.f.0 7.26.f.0 8.26.f.0'),
    ].flat(),
  ],
  lizard_f: [
    ...[
      expand('lizard_f_hit_anim_f0', '6.13.e.0 7.13.e.0 6.14.e.0 7.14.e.0 2.22.f.0 3.22.f.0 4.22.f.0 5.22.f.0 10.22.f.0 11.22.f.0 12.22.f.0 13.22.f.0'),
      expand('lizard_f_idle_anim_f0', '6.15.e.0 7.15.e.0 6.16.e.0 7.16.e.0 4.25.f.0 5.25.f.0 10.25.f.0 11.25.f.0 4.26.f.0 10.26.f.0'),
      expand('lizard_f_idle_anim_f1', '6.16.e.0 7.16.e.0 6.17.e.0 7.17.e.0 4.26.f.0 5.26.f.0 10.26.f.0 11.26.f.0'),
      expand('lizard_f_idle_anim_f2', '6.18.e.0 7.18.e.0 6.19.e.0 7.19.e.0'),
      expand('lizard_f_idle_anim_f3', '6.16.e.0 7.16.e.0 6.17.e.0 7.17.e.0 4.26.f.0 5.26.f.0 10.26.f.0 11.26.f.0'),
      expand('lizard_f_run_anim_f0', '6.15.e.0 7.15.e.0 6.16.e.0 7.16.e.0 4.25.f.0 5.25.f.0 10.25.f.0 11.25.f.0 4.26.f.0'),
      expand('lizard_f_run_anim_f1', '6.13.e.0 7.13.e.0 6.14.e.0 7.14.e.0 3.23.f.0 4.23.f.0 5.23.f.0 10.23.f.0 11.23.f.0 12.23.f.0 3.24.f.0'),
      expand('lizard_f_run_anim_f2', '6.15.e.0 7.15.e.0 6.16.e.0 7.16.e.0 11.25.f.0'),
      expand('lizard_f_run_anim_f3', '6.17.e.0 7.17.e.0 6.18.e.0 7.18.e.0 6.26.f.0 7.26.f.0 8.26.f.0'),
    ].flat(),
  ],
  wizzard_m: [
    ...[
      expand('wizzard_m_hit_anim_f0', '2.13.o.0 3.13.o.0 14.13.o.0 3.14.o.0 7.14.e.0 8.14.e.0 12.14.e.0 13.14.e.0 3.15.o.0 7.15.e.0 8.15.e.0 12.15.e.0 13.15.e.0 3.16.o.0 14.16.o.0 3.17.o.0 14.17.o.0 4.18.o.0 5.18.t.0 14.18.o.0 4.19.o.0 5.19.t.1 6.19.t.1 13.19.o.0 4.20.o.0 5.20.t.1 6.20.t.1 7.20.t.1 13.20.o.0 3.21.o.0 4.21.t.1 5.21.t.1 6.21.t.1 7.21.t.1 8.21.t.1 13.21.t.1 14.21.o.0 3.22.o.0 4.22.t.0 5.22.t.0 6.22.t.0 7.22.t.0 8.22.t.0 12.22.t.0 13.22.t.0 14.22.o.0 3.23.o.0 4.23.o.0 5.23.o.0 7.23.o.0 8.23.o.0 12.23.o.0 13.23.o.0 14.23.o.0 5.24.o.0 6.24.o.0 11.24.o.0'),
      expand('wizzard_m_idle_anim_f0', '3.17.o.0 14.17.o.0 3.18.o.0 7.18.e.0 8.18.e.0 12.18.e.0 13.18.e.0 3.19.o.0 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.o.0 14.20.o.0 3.21.o.0 14.21.o.0 4.22.o.0 5.22.t.0 14.22.o.0 4.23.o.0 5.23.t.1 6.23.t.1 13.23.o.0 4.24.o.0 5.24.t.1 6.24.t.1 7.24.t.1 13.24.o.0 4.25.o.0 5.25.t.1 6.25.t.1 7.25.t.1 8.25.t.1 13.25.o.0 3.26.o.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 13.26.o.0 3.27.o.0 4.27.o.0 5.27.o.0 6.27.o.0 7.27.o.0 8.27.o.0 12.27.o.0 13.27.o.0'),
      expand('wizzard_m_idle_anim_f1', '3.17.o.0 14.17.o.0 3.18.o.0 14.18.o.0 3.19.o.0 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.o.0 7.20.e.0 8.20.e.0 12.20.e.0 13.20.e.0 3.21.o.0 14.21.o.0 3.22.o.0 14.22.o.0 4.23.o.0 5.23.t.1 14.23.o.0 4.24.o.0 5.24.t.1 6.24.t.1 13.24.o.0 3.25.o.0 4.25.t.1 5.25.t.1 6.25.t.1 7.25.t.1 13.25.o.0 2.26.o.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 13.26.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 6.27.o.0 7.27.o.0 13.27.o.0'),
      expand('wizzard_m_idle_anim_f2', '3.19.o.0 14.19.o.0 3.20.o.0 7.20.e.0 8.20.e.0 12.20.e.0 13.20.e.0 3.21.o.0 7.21.e.0 8.21.e.0 12.21.e.0 13.21.e.0 3.22.o.0 14.22.o.0 3.23.o.0 14.23.o.0 3.24.o.0 4.24.o.0 5.24.t.1 14.24.o.0 2.25.o.0 3.25.o.0 4.25.t.1 5.25.t.1 6.25.t.1 13.25.o.0 1.26.o.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 13.26.o.0 1.27.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 14.27.o.0'),
      expand('wizzard_m_idle_anim_f3', '3.18.o.0 14.18.o.0 3.19.o.0 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.o.0 7.20.e.0 8.20.e.0 12.20.e.0 13.20.e.0 3.21.o.0 14.21.o.0 3.22.o.0 14.22.o.0 4.23.o.0 5.23.t.1 14.23.o.0 4.24.o.0 5.24.t.1 6.24.t.1 13.24.o.0 3.25.o.0 4.25.t.1 5.25.t.1 6.25.t.1 7.25.t.1 13.25.o.0 2.26.o.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 13.26.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 6.27.o.0 7.27.o.0 13.27.o.0'),
      expand('wizzard_m_run_anim_f0', '3.18.o.0 14.18.o.0 3.19.o.0 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.o.0 7.20.e.0 8.20.e.0 12.20.e.0 13.20.e.0 3.21.o.0 14.21.o.0 3.22.o.0 14.22.o.0 4.23.o.0 5.23.t.1 14.23.o.0 3.24.o.0 4.24.t.1 5.24.t.1 6.24.t.1 13.24.o.0 2.25.o.0 3.25.t.1 4.25.t.1 5.25.t.1 6.25.t.1 7.25.t.1 13.25.o.0 1.26.o.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 13.26.o.0 1.27.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 6.27.o.0 7.27.o.0 13.27.o.0'),
      expand('wizzard_m_run_anim_f1', '3.16.o.0 14.16.o.0 3.17.o.0 7.17.e.0 8.17.e.0 12.17.e.0 13.17.e.0 3.18.o.0 7.18.e.0 8.18.e.0 12.18.e.0 13.18.e.0 3.19.o.0 14.19.o.0 3.20.o.0 14.20.o.0 4.21.o.0 5.21.t.0 14.21.o.0 4.22.o.0 5.22.t.1 6.22.t.1 13.22.o.0 4.23.o.0 5.23.t.1 6.23.t.1 7.23.t.1 13.23.o.0 4.24.o.0 5.24.t.1 6.24.t.1 7.24.t.1 8.24.t.1 13.24.o.0 3.25.o.0 4.25.t.1 5.25.t.1 6.25.t.1 7.25.t.1 8.25.t.1 13.25.o.0 2.26.o.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 12.26.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 6.27.o.0 7.27.o.0 8.27.o.0 9.27.o.0 11.27.o.0'),
      expand('wizzard_m_run_anim_f2', '3.16.o.0 14.16.o.0 3.17.o.0 14.17.o.0 3.18.o.0 14.18.o.0 3.19.o.0 7.19.e.0 8.19.e.0 12.19.e.0 13.19.e.0 3.20.o.0 7.20.e.0 8.20.e.0 12.20.e.0 13.20.e.0 3.21.o.0 14.21.o.0 3.22.o.0 14.22.o.0 4.23.o.0 5.23.t.1 14.23.o.0 3.24.o.0 4.24.t.1 5.24.t.1 6.24.t.1 13.24.o.0 2.25.o.0 3.25.t.1 4.25.t.1 5.25.t.1 6.25.t.1 7.25.t.1 13.25.o.0 1.26.o.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 13.26.o.0 1.27.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 6.27.o.0 7.27.o.0 13.27.o.0'),
      expand('wizzard_m_run_anim_f3', '3.18.o.0 14.18.o.0 3.19.o.0 14.19.o.0 3.20.o.0 7.20.e.0 8.20.e.0 12.20.e.0 13.20.e.0 3.21.o.0 7.21.e.0 8.21.e.0 12.21.e.0 13.21.e.0 3.22.o.0 14.22.o.0 3.23.o.0 14.23.o.0 3.24.o.0 4.24.o.0 5.24.t.1 14.24.o.0 1.25.o.0 2.25.o.0 3.25.t.1 4.25.t.1 5.25.t.1 6.25.t.1 13.25.o.0 0.26.o.0 1.26.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 13.26.o.0 0.27.o.0 1.27.o.0 2.27.o.0 3.27.o.0 4.27.o.0 5.27.o.0 14.27.o.0'),
    ].flat(),
  ],
  wizzard_f: [
    ...[
      expand('wizzard_f_hit_anim_f0', '2.5.H.-1 3.5.H.-1 2.6.H.-1 4.6.H.-1 2.7.H.-1 5.7.H.-1 6.7.H.-1 7.7.H.-1 8.7.H.-1 3.8.H.-1 8.8.H.1 9.8.H.-1 10.8.H.-1 2.9.H.-1 6.9.H.1 7.9.H.1 8.9.H.1 9.9.H.1 10.9.H.1 11.9.H.-1 3.10.H.-1 5.10.H.1 6.10.H.1 7.10.H.1 8.10.H.1 12.10.H.-1 2.11.H.-1 6.11.H.1 7.11.H.1 8.11.H.1 9.11.H.1 10.11.H.1 11.11.H.1 12.11.H.1 13.11.H.-1 1.12.H.-1 2.12.H.-1 3.12.H.-1 4.12.H.-1 5.12.H.-1 6.12.H.-1 7.12.H.-1 8.12.H.-1 9.12.H.-1 10.12.H.-1 11.12.H.-1 12.12.H.-1 13.12.H.-1 14.12.H.-1 6.14.e.0 7.14.e.0 11.14.e.0 12.14.e.0 6.15.e.0 7.15.e.0 11.15.e.0 12.15.e.0 7.18.t.0 8.18.t.0 10.18.t.0 11.18.t.0 2.22.t.0 3.22.t.0 4.22.t.0 5.22.t.0 6.22.t.0 7.22.t.0 8.22.t.0 9.22.t.0 10.22.t.0 11.22.t.0 12.22.t.0'),
      expand('wizzard_f_idle_anim_f0', '2.8.H.-1 3.8.H.-1 2.9.H.-1 4.9.H.-1 2.10.H.-1 5.10.H.-1 6.10.H.-1 7.10.H.-1 8.10.H.-1 3.11.H.-1 8.11.H.1 9.11.H.-1 10.11.H.-1 2.12.H.-1 6.12.H.1 7.12.H.1 8.12.H.1 9.12.H.1 10.12.H.1 11.12.H.-1 3.13.H.-1 5.13.H.1 6.13.H.1 7.13.H.1 8.13.H.1 12.13.H.-1 2.14.H.-1 6.14.H.1 7.14.H.1 8.14.H.1 9.14.H.1 10.14.H.1 11.14.H.1 12.14.H.1 13.14.H.-1 1.15.H.-1 2.15.H.-1 3.15.H.-1 4.15.H.-1 5.15.H.-1 6.15.H.-1 7.15.H.-1 8.15.H.-1 9.15.H.-1 10.15.H.-1 11.15.H.-1 12.15.H.-1 13.15.H.-1 14.15.H.-1 6.17.e.0 7.17.e.0 11.17.e.0 12.17.e.0 6.18.e.0 7.18.e.0 11.18.e.0 12.18.e.0 7.21.t.0 8.21.t.0 10.21.t.0 11.21.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0'),
      expand('wizzard_f_idle_anim_f1', '2.7.H.-1 3.7.H.-1 2.8.H.-1 4.8.H.-1 2.9.H.-1 5.9.H.-1 6.9.H.-1 3.10.H.-1 7.10.H.-1 8.10.H.-1 3.11.H.-1 8.11.H.1 9.11.H.-1 10.11.H.-1 2.12.H.-1 6.12.H.1 7.12.H.1 8.12.H.1 9.12.H.1 10.12.H.1 11.12.H.-1 3.13.H.-1 5.13.H.1 6.13.H.1 7.13.H.1 8.13.H.1 12.13.H.-1 2.14.H.-1 6.14.H.1 7.14.H.1 8.14.H.1 9.14.H.1 10.14.H.1 11.14.H.1 12.14.H.1 13.14.H.-1 1.15.H.-1 2.15.H.-1 3.15.H.-1 4.15.H.-1 5.15.H.-1 6.15.H.-1 7.15.H.-1 8.15.H.-1 9.15.H.-1 10.15.H.-1 11.15.H.-1 12.15.H.-1 13.15.H.-1 14.15.H.-1 6.18.e.0 7.18.e.0 11.18.e.0 12.18.e.0 6.19.e.0 7.19.e.0 11.19.e.0 12.19.e.0 7.22.t.0 8.22.t.0 10.22.t.0 11.22.t.0 1.26.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0 12.26.t.0'),
      expand('wizzard_f_idle_anim_f2', '2.10.H.-1 3.10.H.-1 2.11.H.-1 4.11.H.-1 2.12.H.-1 5.12.H.-1 6.12.H.-1 3.13.H.-1 7.13.H.-1 8.13.H.-1 3.14.H.-1 8.14.H.1 9.14.H.-1 10.14.H.-1 2.15.H.-1 6.15.H.1 7.15.H.1 8.15.H.1 9.15.H.1 10.15.H.1 11.15.H.-1 3.16.H.-1 5.16.H.1 6.16.H.1 7.16.H.1 8.16.H.1 12.16.H.-1 2.17.H.-1 6.17.H.1 7.17.H.1 8.17.H.1 9.17.H.1 10.17.H.1 11.17.H.1 12.17.H.1 13.17.H.-1 1.18.H.-1 2.18.H.-1 3.18.H.-1 4.18.H.-1 5.18.H.-1 6.18.H.-1 7.18.H.-1 8.18.H.-1 9.18.H.-1 10.18.H.-1 11.18.H.-1 12.18.H.-1 13.18.H.-1 14.18.H.-1 6.20.e.0 7.20.e.0 11.20.e.0 12.20.e.0 6.21.e.0 7.21.e.0 11.21.e.0 12.21.e.0 7.24.t.0 8.24.t.0 10.24.t.0 11.24.t.0 1.26.t.0 2.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0 12.26.t.0 13.26.t.0 14.26.t.0'),
      expand('wizzard_f_idle_anim_f3', '2.10.H.-1 3.10.H.-1 2.11.H.-1 4.11.H.-1 2.12.H.-1 5.12.H.-1 6.12.H.-1 7.12.H.-1 8.12.H.-1 9.12.H.-1 3.13.H.-1 8.13.H.1 9.13.H.1 10.13.H.-1 2.14.H.-1 6.14.H.1 7.14.H.1 8.14.H.1 9.14.H.1 10.14.H.1 11.14.H.-1 2.15.H.-1 5.15.H.1 6.15.H.1 7.15.H.1 8.15.H.1 12.15.H.-1 1.16.H.-1 6.16.H.1 7.16.H.1 8.16.H.1 9.16.H.1 10.16.H.1 11.16.H.1 12.16.H.1 13.16.H.-1 1.17.H.-1 2.17.H.-1 3.17.H.-1 4.17.H.-1 5.17.H.-1 6.17.H.-1 7.17.H.-1 8.17.H.-1 9.17.H.-1 10.17.H.-1 11.17.H.-1 12.17.H.-1 13.17.H.-1 14.17.H.-1 6.19.e.0 7.19.e.0 11.19.e.0 12.19.e.0 6.20.e.0 7.20.e.0 11.20.e.0 12.20.e.0 7.23.t.0 8.23.t.0 10.23.t.0 11.23.t.0 1.26.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0 12.26.t.0 13.26.t.0'),
      expand('wizzard_f_run_anim_f0', '2.10.H.-1 3.10.H.-1 2.11.H.-1 4.11.H.-1 2.12.H.-1 5.12.H.-1 6.12.H.-1 7.12.H.-1 8.12.H.-1 9.12.H.-1 3.13.H.-1 8.13.H.1 9.13.H.1 10.13.H.-1 2.14.H.-1 6.14.H.1 7.14.H.1 8.14.H.1 9.14.H.1 10.14.H.1 11.14.H.-1 2.15.H.-1 5.15.H.1 6.15.H.1 7.15.H.1 8.15.H.1 12.15.H.-1 1.16.H.-1 6.16.H.1 7.16.H.1 8.16.H.1 9.16.H.1 10.16.H.1 11.16.H.1 12.16.H.1 13.16.H.-1 1.17.H.-1 2.17.H.-1 3.17.H.-1 4.17.H.-1 5.17.H.-1 6.17.H.-1 7.17.H.-1 8.17.H.-1 9.17.H.-1 10.17.H.-1 11.17.H.-1 12.17.H.-1 13.17.H.-1 14.17.H.-1 6.19.e.0 7.19.e.0 11.19.e.0 12.19.e.0 6.20.e.0 7.20.e.0 11.20.e.0 12.20.e.0 7.23.t.0 8.23.t.0 10.23.t.0 11.23.t.0 1.26.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0 12.26.t.0'),
      expand('wizzard_f_run_anim_f1', '2.7.H.-1 3.7.H.-1 2.8.H.-1 4.8.H.-1 2.9.H.-1 5.9.H.-1 6.9.H.-1 7.9.H.-1 8.9.H.-1 3.10.H.-1 8.10.H.1 9.10.H.-1 10.10.H.-1 2.11.H.-1 6.11.H.1 7.11.H.1 8.11.H.1 9.11.H.1 10.11.H.1 11.11.H.-1 3.12.H.-1 5.12.H.1 6.12.H.1 7.12.H.1 8.12.H.1 12.12.H.-1 2.13.H.-1 6.13.H.1 7.13.H.1 8.13.H.1 9.13.H.1 10.13.H.1 11.13.H.1 12.13.H.1 13.13.H.-1 1.14.H.-1 2.14.H.-1 3.14.H.-1 4.14.H.-1 5.14.H.-1 6.14.H.-1 7.14.H.-1 8.14.H.-1 9.14.H.-1 10.14.H.-1 11.14.H.-1 12.14.H.-1 13.14.H.-1 14.14.H.-1 6.16.e.0 7.16.e.0 11.16.e.0 12.16.e.0 6.17.e.0 7.17.e.0 11.17.e.0 12.17.e.0 5.20.t.0 6.20.t.0 7.20.t.0 8.20.t.0 10.20.t.0 11.20.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0'),
      expand('wizzard_f_run_anim_f2', '2.6.H.-1 3.6.H.-1 2.7.H.-1 4.7.H.-1 2.8.H.-1 5.8.H.-1 6.8.H.-1 3.9.H.-1 7.9.H.-1 8.9.H.-1 3.10.H.-1 8.10.H.1 9.10.H.-1 10.10.H.-1 2.11.H.-1 6.11.H.1 7.11.H.1 8.11.H.1 9.11.H.1 10.11.H.1 11.11.H.-1 3.12.H.-1 5.12.H.1 6.12.H.1 7.12.H.1 8.12.H.1 12.12.H.-1 2.13.H.-1 6.13.H.1 7.13.H.1 8.13.H.1 9.13.H.1 10.13.H.1 11.13.H.1 12.13.H.1 13.13.H.-1 1.14.H.-1 2.14.H.-1 3.14.H.-1 4.14.H.-1 5.14.H.-1 6.14.H.-1 7.14.H.-1 8.14.H.-1 9.14.H.-1 10.14.H.-1 11.14.H.-1 12.14.H.-1 13.14.H.-1 14.14.H.-1 6.18.e.0 7.18.e.0 11.18.e.0 12.18.e.0 6.19.e.0 7.19.e.0 11.19.e.0 12.19.e.0 5.22.t.0 6.22.t.0 7.22.t.0 8.22.t.0 10.22.t.0 11.22.t.0 1.26.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0'),
      expand('wizzard_f_run_anim_f3', '2.10.H.-1 3.10.H.-1 2.11.H.-1 4.11.H.-1 2.12.H.-1 5.12.H.-1 6.12.H.-1 3.13.H.-1 7.13.H.-1 8.13.H.-1 3.14.H.-1 8.14.H.1 9.14.H.-1 10.14.H.-1 2.15.H.-1 6.15.H.1 7.15.H.1 8.15.H.1 9.15.H.1 10.15.H.1 11.15.H.-1 3.16.H.-1 5.16.H.1 6.16.H.1 7.16.H.1 8.16.H.1 12.16.H.-1 2.17.H.-1 6.17.H.1 7.17.H.1 8.17.H.1 9.17.H.1 10.17.H.1 11.17.H.1 12.17.H.1 13.17.H.-1 1.18.H.-1 2.18.H.-1 3.18.H.-1 4.18.H.-1 5.18.H.-1 6.18.H.-1 7.18.H.-1 8.18.H.-1 9.18.H.-1 10.18.H.-1 11.18.H.-1 12.18.H.-1 13.18.H.-1 14.18.H.-1 6.20.e.0 7.20.e.0 11.20.e.0 12.20.e.0 6.21.e.0 7.21.e.0 11.21.e.0 12.21.e.0 7.24.t.0 8.24.t.0 10.24.t.0 11.24.t.0 1.26.t.0 2.26.t.0 3.26.t.0 4.26.t.0 5.26.t.0 6.26.t.0 7.26.t.0 8.26.t.0 9.26.t.0 10.26.t.0 11.26.t.0 12.26.t.0'),
    ].flat(),
  ],
};

/**
 * Helmet placement per frame (key = frame basename). For a helmet PNG of width w and height h, draw it at
 * (x - floor(w/2), y - (h - 1)): i.e. {x, y} is the pixel under the helmet's bottom-center, y being the
 * helmet's bottom row (inclusive). That row sits on the forehead/brow line, three rows above the eyes
 * (wizards: directly above the eyes), so the helmet covers the top of the hair and rises above the head.
 */
export const HERO_HEAD_ANCHOR: Record<HeroBody, Record<string, { x: number; y: number }>> = {
  elf_m: {
    elf_m_hit_anim_f0: { x: 8, y: 10 },
    elf_m_idle_anim_f0: { x: 8, y: 12 },
    elf_m_idle_anim_f1: { x: 8, y: 13 },
    elf_m_idle_anim_f2: { x: 8, y: 14 },
    elf_m_idle_anim_f3: { x: 8, y: 13 },
    elf_m_run_anim_f0: { x: 8, y: 12 },
    elf_m_run_anim_f1: { x: 8, y: 10 },
    elf_m_run_anim_f2: { x: 8, y: 12 },
    elf_m_run_anim_f3: { x: 8, y: 13 },
  },
  elf_f: {
    elf_f_hit_anim_f0: { x: 8, y: 11 },
    elf_f_idle_anim_f0: { x: 9, y: 14 },
    elf_f_idle_anim_f1: { x: 8, y: 15 },
    elf_f_idle_anim_f2: { x: 9, y: 16 },
    elf_f_idle_anim_f3: { x: 9, y: 15 },
    elf_f_run_anim_f0: { x: 9, y: 16 },
    elf_f_run_anim_f1: { x: 9, y: 13 },
    elf_f_run_anim_f2: { x: 9, y: 14 },
    elf_f_run_anim_f3: { x: 8, y: 17 },
  },
  dwarf_m: {
    dwarf_m_hit_anim_f0: { x: 8, y: 11 },
    dwarf_m_idle_anim_f0: { x: 8, y: 15 },
    dwarf_m_idle_anim_f1: { x: 8, y: 16 },
    dwarf_m_idle_anim_f2: { x: 8, y: 17 },
    dwarf_m_idle_anim_f3: { x: 8, y: 16 },
    dwarf_m_run_anim_f0: { x: 7, y: 14 },
    dwarf_m_run_anim_f1: { x: 7, y: 12 },
    dwarf_m_run_anim_f2: { x: 7, y: 13 },
    dwarf_m_run_anim_f3: { x: 7, y: 15 },
  },
  dwarf_f: {
    dwarf_f_hit_anim_f0: { x: 8, y: 11 },
    dwarf_f_idle_anim_f0: { x: 8, y: 15 },
    dwarf_f_idle_anim_f1: { x: 8, y: 16 },
    dwarf_f_idle_anim_f2: { x: 8, y: 17 },
    dwarf_f_idle_anim_f3: { x: 8, y: 16 },
    dwarf_f_run_anim_f0: { x: 7, y: 14 },
    dwarf_f_run_anim_f1: { x: 7, y: 12 },
    dwarf_f_run_anim_f2: { x: 7, y: 13 },
    dwarf_f_run_anim_f3: { x: 7, y: 15 },
  },
  lizard_m: {
    lizard_m_hit_anim_f0: { x: 7, y: 10 },
    lizard_m_idle_anim_f0: { x: 7, y: 12 },
    lizard_m_idle_anim_f1: { x: 7, y: 13 },
    lizard_m_idle_anim_f2: { x: 7, y: 15 },
    lizard_m_idle_anim_f3: { x: 7, y: 13 },
    lizard_m_run_anim_f0: { x: 7, y: 12 },
    lizard_m_run_anim_f1: { x: 7, y: 10 },
    lizard_m_run_anim_f2: { x: 7, y: 12 },
    lizard_m_run_anim_f3: { x: 7, y: 14 },
  },
  lizard_f: {
    lizard_f_hit_anim_f0: { x: 8, y: 10 },
    lizard_f_idle_anim_f0: { x: 8, y: 12 },
    lizard_f_idle_anim_f1: { x: 8, y: 13 },
    lizard_f_idle_anim_f2: { x: 8, y: 15 },
    lizard_f_idle_anim_f3: { x: 8, y: 13 },
    lizard_f_run_anim_f0: { x: 8, y: 12 },
    lizard_f_run_anim_f1: { x: 8, y: 10 },
    lizard_f_run_anim_f2: { x: 8, y: 12 },
    lizard_f_run_anim_f3: { x: 8, y: 14 },
  },
  wizzard_m: {
    wizzard_m_hit_anim_f0: { x: 8, y: 13 },
    wizzard_m_idle_anim_f0: { x: 9, y: 17 },
    wizzard_m_idle_anim_f1: { x: 9, y: 18 },
    wizzard_m_idle_anim_f2: { x: 9, y: 19 },
    wizzard_m_idle_anim_f3: { x: 9, y: 18 },
    wizzard_m_run_anim_f0: { x: 9, y: 18 },
    wizzard_m_run_anim_f1: { x: 9, y: 16 },
    wizzard_m_run_anim_f2: { x: 9, y: 18 },
    wizzard_m_run_anim_f3: { x: 9, y: 19 },
  },
  wizzard_f: {
    wizzard_f_hit_anim_f0: { x: 8, y: 13 },
    wizzard_f_idle_anim_f0: { x: 8, y: 16 },
    wizzard_f_idle_anim_f1: { x: 8, y: 17 },
    wizzard_f_idle_anim_f2: { x: 8, y: 19 },
    wizzard_f_idle_anim_f3: { x: 8, y: 18 },
    wizzard_f_run_anim_f0: { x: 8, y: 18 },
    wizzard_f_run_anim_f1: { x: 8, y: 15 },
    wizzard_f_run_anim_f2: { x: 8, y: 17 },
    wizzard_f_run_anim_f3: { x: 8, y: 19 },
  },
};

/**
 * When a helmet is worn, make every pixel whose region is 'hat' (including the shade -1 hat outline pixels)
 * transparent before drawing the helmet. Wizards: the tall pointed hat. Dwarves: the pointy hair spike above
 * the brow (it would poke through the helmet). Elves and lizards have no 'hat' pixels (hair is just covered).
 */
export const HELMET_HIDES_HAT: Record<HeroBody, boolean> = {
  elf_m: false,
  elf_f: false,
  dwarf_m: true,
  dwarf_f: true,
  lizard_m: false,
  lizard_f: false,
  wizzard_m: true,
  wizzard_f: true,
};

/**
 * Which ramp paints 'hat' pixels. Wizards: their own hat ramp (use CLOTHING_PRESETS torso ramps, default
 * purple/blue). Dwarves: the 'hat' is really their hair spike, so use the HAIR ramp.
 */
export const HAT_RAMP_SOURCE: Record<HeroBody, 'hat' | 'hair'> = {
  elf_m: 'hat',
  elf_f: 'hat',
  dwarf_m: 'hair',
  dwarf_f: 'hair',
  lizard_m: 'hat',
  lizard_f: 'hat',
  wizzard_m: 'hat',
  wizzard_f: 'hat',
};

/**
 * What to paint 'feet' pixels with when NO boots are equipped: 'legs' = the clothing legs ramp, 'skin' =
 * the skin/scale ramp (lizard legs), 'source' = leave the pack's own colors (dwarf boots, elf_f's hit-frame
 * shoes). Wizards have no feet pixels at all (the robe covers them).
 */
export const FEET_FALLBACK: Record<HeroBody, 'legs' | 'skin' | 'source'> = {
  elf_m: 'legs', elf_f: 'source', dwarf_m: 'source', dwarf_f: 'source',
  lizard_m: 'skin', lizard_f: 'skin', wizzard_m: 'source', wizzard_f: 'source',
};

// ---------------------------------------------------------------------------------------------
// Recolor targets. Ramps are 4 hex shades, darkest first. Gear ramps are sampled from the matching icon
// (Shade CC0 chests, Kyrise CC BY 4.0 gloves/boots); where an icon has fewer than 4 usable tones the
// missing one is a hand-interpolated neighbor tone (noted in CREDITS.txt).
// ---------------------------------------------------------------------------------------------
export type Ramp = [string, string, string, string];
export interface ChestLook { torso: Ramp; legs?: Ramp; metallic: boolean; }
export interface RampLabel { id: string; label: string; ramp: Ramp; }
export interface ClothingPreset { id: string; label: string; torso: Ramp; legs: Ramp; }

/** Same order as ARMOR_ICON_COUNTS.chest / armor_chest_1..6. legs is absent where the chest piece has no leg part (keep the clothing legs). */
export const CHEST_LOOKS: ChestLook[] = [
  { torso: ['#b08c55', '#cca96d', '#ddbe88', '#e8d4b2'], metallic: false }, // 1 cloth tunic
  { torso: ['#4e2d22', '#7e4e26', '#c07f3a', '#fbbd5d'], metallic: false }, // 2 leather
  { torso: ['#3d1c46', '#483d6b', '#547fb6', '#7fa5d6'], legs: ['#3d1c46', '#483d6b', '#547fb6', '#7fa5d6'], metallic: false }, // 3 blue robe
  { torso: ['#3b3d3d', '#525c5c', '#6a7e7e', '#97a5a5'], legs: ['#3b3d3d', '#525c5c', '#6a7e7e', '#97a5a5'], metallic: true }, // 4 iron mail
  { torso: ['#485a59', '#6b8484', '#8fb3bb', '#c0e3eb'], legs: ['#485a59', '#6b8484', '#8fb3bb', '#c0e3eb'], metallic: true }, // 5 steel plate
  { torso: ['#753900', '#b76c00', '#e19d00', '#ffe441'], legs: ['#753900', '#b76c00', '#e19d00', '#ffe441'], metallic: true }, // 6 gold plate
];

/** Same order as armor_gloves_1..5. Applied to the 'hands' region (no body has hand pixels today). */
export const GLOVES_LOOKS: { hands: Ramp; metallic: boolean }[] = [
  { hands: ['#342214', '#714627', '#9b6742', '#bb7b4d'], metallic: false },
  { hands: ['#4a4a4a', '#848484', '#b3b3b3', '#e4e4e4'], metallic: true },
  { hands: ['#1b456c', '#2183d9', '#50a5eb', '#8dcbff'], metallic: false },
  { hands: ['#79420c', '#cb8f18', '#ffd145', '#fef776'], metallic: false },
  { hands: ['#320b0b', '#9d1818', '#e62222', '#fc5b5b'], metallic: false },
];

/** Same order as armor_boots_1..5. Applied to the 'feet' region. */
export const BOOTS_LOOKS: { feet: Ramp; metallic: boolean }[] = [
  { feet: ['#342214', '#714627', '#9b6742', '#bb7b4d'], metallic: false },
  { feet: ['#4a4a4a', '#848484', '#b3b3b3', '#e4e4e4'], metallic: true },
  { feet: ['#1b456c', '#2183d9', '#50a5eb', '#8dcbff'], metallic: false },
  { feet: ['#b35f0e', '#cb8f18', '#ffd145', '#fef776'], metallic: false },
  { feet: ['#701313', '#9d1818', '#e62222', '#fc5b5b'], metallic: false },
];

/** Basic level-1 clothing (torso + legs ramps) for the creator. Also usable as wizard hat colors (torso ramp). */
export const CLOTHING_PRESETS: ClothingPreset[] = [
  { id: 'forest', label: 'Forest green', torso: ['#2a3f3a', '#3d734f', '#4ba747', '#68bf5c'], legs: ['#483b3a', '#775c55', '#8f6e5a', '#a07e63'] },
  { id: 'azure', label: 'Azure blue', torso: ['#26364a', '#417089', '#5698cc', '#7fb6e0'], legs: ['#2c3440', '#46525e', '#5c6b78', '#7b8994'] },
  { id: 'indigo', label: 'Indigo', torso: ['#2a2850', '#40408f', '#5956bd', '#7d7ad6'], legs: ['#2b2740', '#3f3a5e', '#554f7a', '#6f6a94'] },
  { id: 'crimson', label: 'Crimson', torso: ['#4a1a25', '#8a2a3c', '#b8392f', '#da4e38'], legs: ['#3a2a28', '#5a403a', '#775c55', '#8f6e5a'] },
  { id: 'sand', label: 'Sand', torso: ['#775c55', '#a07e63', '#c9a57a', '#e2c9a0'], legs: ['#483b3a', '#625048', '#775c55', '#8f7466'] },
  { id: 'ochre', label: 'Ochre', torso: ['#8f4029', '#c06a24', '#ee8e2e', '#f6b24a'], legs: ['#483b3a', '#5f4a3a', '#775c55', '#8f6e5a'] },
  { id: 'rose', label: 'Rose', torso: ['#62232f', '#9f294e', '#dc4a7b', '#ee7ba0'], legs: ['#3b2a40', '#554058', '#6f5470', '#8a6c8a'] },
  { id: 'charcoal', label: 'Charcoal', torso: ['#222a33', '#314152', '#546878', '#7b8994'], legs: ['#22222b', '#34343f', '#484855', '#5c5c6a'] },
];

/** Humanoid skin tones (not for lizards: see IS_LIZARD / LIZARD_SCALE_PRESETS). 'fair' reproduces the elves' original skin. */
export const SKIN_PRESETS: RampLabel[] = [
  { id: 'fair', label: 'Fair', ramp: ['#c38d70', '#e2b694', '#f0c09a', '#fccba3'] },
  { id: 'light', label: 'Light', ramp: ['#b57a5f', '#d8a57d', '#e4b58e', '#ecc09a'] },
  { id: 'tan', label: 'Tan', ramp: ['#a8735a', '#c38d70', '#cf9a78', '#d8a57d'] },
  { id: 'olive', label: 'Olive', ramp: ['#7a5238', '#b58057', '#c08a60', '#cb9569'] },
  { id: 'brown', label: 'Brown', ramp: ['#5e3a2e', '#8a503e', '#9c5f44', '#b58057'] },
  { id: 'deep', label: 'Deep', ramp: ['#3e241f', '#5e3a2e', '#6f4636', '#8a503e'] },
];

/** Scale colors for the two lizard bodies (3-shade skin ramp maps through SHADE_MAP[3] = [0, 2, 3]). 'green' / 'teal' are the originals. */
export const LIZARD_SCALE_PRESETS: RampLabel[] = [
  { id: 'green', label: 'Green scales', ramp: ['#314152', '#355a4e', '#3d734f', '#4ba747'] },
  { id: 'teal', label: 'Teal scales', ramp: ['#314152', '#385b78', '#417089', '#49a790'] },
  { id: 'ember', label: 'Ember scales', ramp: ['#3b1a1f', '#62232f', '#9f294e', '#da4e38'] },
  { id: 'sand', label: 'Sand scales', ramp: ['#483b3a', '#775c55', '#a07e63', '#c9a57a'] },
  { id: 'violet', label: 'Violet scales', ramp: ['#2a2342', '#483d6b', '#5956bd', '#7d7ad6'] },
];

/** Hair/beard colors (also dwarf hair-spike). 'blond' (elf/dwarf_f), 'ginger' (dwarf_m) and 'white' (wizards) reproduce the originals. */
export const HAIR_PRESETS: RampLabel[] = [
  { id: 'blond', label: 'Blond', ramp: ['#c0601e', '#ee8e2e', '#f4ac32', '#facb3e'] },
  { id: 'ginger', label: 'Ginger', ramp: ['#8f4029', '#da4e38', '#e05a35', '#e46e33'] },
  { id: 'brown', label: 'Brown', ramp: ['#483b3a', '#775c55', '#8a6a58', '#a07e63'] },
  { id: 'black', label: 'Black', ramp: ['#14101f', '#1f1833', '#2c2548', '#3d3560'] },
  { id: 'white', label: 'White', ramp: ['#a89886', '#d3bfa9', '#ece3d3', '#fdf7ed'] },
  { id: 'grey', label: 'Grey', ramp: ['#5b6770', '#7b8994', '#a6b3bb', '#c9d3d8'] },
  { id: 'azure', label: 'Azure', ramp: ['#314152', '#417089', '#5698cc', '#8cc4ea'] },
  { id: 'rose', label: 'Rose', ramp: ['#9f294e', '#dc4a7b', '#e866a0', '#f08fb0'] },
];

/** Single-color eye choices (the 'eyes' region has 1 shade on every body; SHADE_MAP[1] = [2], so use this color directly). */
export const EYE_COLORS: string[] = ['#5698cc', '#4ba747', '#8a503e', '#9f294e', '#facb3e', '#222222'];
