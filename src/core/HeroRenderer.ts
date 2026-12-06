import {
  HERO_BODIES,
  HERO_PALETTES,
  HERO_OVERRIDES,
  HERO_REGION_SHADES,
  HERO_HEAD_ANCHOR,
  HELMET_HIDES_HAT,
  HAT_RAMP_SOURCE,
  FEET_FALLBACK,
  IS_LIZARD,
  SHADE_MAP,
  CHEST_LOOKS,
  BOOTS_LOOKS,
  CLOTHING_PRESETS,
  SKIN_PRESETS,
  LIZARD_SCALE_PRESETS,
  HAIR_PRESETS,
  type HeroBody,
  type PaletteEntry,
  type Ramp,
  type RampLabel,
  type Region,
} from './HeroPalettes';
import { itemIconVariant, ARMOR_ICON_COUNTS } from './Icons';
import type { ClassId } from '../entities/Classes';
import type { ArmorItem, ArmorSlot } from '../entities/Equipment';

/** Indices into the preset lists in HeroPalettes.ts (skin indexes LIZARD_SCALE_PRESETS for lizard bodies). */
export interface Appearance {
  body: HeroBody;
  skin: number;
  hair: number;
  clothing: number;
}

/** Icon variant index (see itemIconVariant) per worn slot; undefined = nothing equipped there. Gloves have no visible hands on any body. */
export interface HeroGear {
  helmet?: number;
  chest?: number;
  boots?: number;
}

export type HeroAnimState = 'idle' | 'run' | 'hit';

export interface HeroFrameSet {
  idle: HTMLCanvasElement[];
  run: HTMLCanvasElement[];
  hit: HTMLCanvasElement;
}

/** ~130ms/frame for a 4-frame loop - same timing the old per-class clips used. */
const FRAME_TIME = 0.13;
const FRAME_W = 16;
const FRAME_H = 28;
const CACHE_LIMIT = 48;

const frameUrls = import.meta.glob('../assets/sprites/heroes/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;
const helmetUrls = import.meta.glob('../assets/sprites/heroes/helmets/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const sourceImages = new Map<string, HTMLImageElement>();
const helmetImages: HTMLImageElement[] = [];

function loadImage(url: string | undefined): HTMLImageElement {
  const img = new Image();
  if (url) img.src = url;
  return img;
}

function frameNames(body: HeroBody): { idle: string[]; run: string[]; hit: string } {
  return {
    idle: [0, 1, 2, 3].map((i) => `${body}_idle_anim_f${i}`),
    run: [0, 1, 2, 3].map((i) => `${body}_run_anim_f${i}`),
    hit: `${body}_hit_anim_f0`,
  };
}

for (const { id } of HERO_BODIES) {
  const n = frameNames(id);
  for (const name of [...n.idle, ...n.run, n.hit]) {
    sourceImages.set(name, loadImage(frameUrls[`../assets/sprites/heroes/${name}.png`]));
  }
}
for (let i = 1; i <= ARMOR_ICON_COUNTS.helmet; i++) {
  helmetImages.push(loadImage(helmetUrls[`../assets/sprites/heroes/helmets/helmet_${i}.png`]));
}

/** Resolves once every hero frame and helmet overlay has loaded (or failed). */
export function heroFramesReady(): Promise<void> {
  return Promise.all(
    [...sourceImages.values(), ...helmetImages].map(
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

// --- Source pixel data + per-body lookup tables (built once, lazily) ---

let readCanvas: HTMLCanvasElement | null = null;
const sourceData = new Map<string, ImageData>();

function getSourceData(name: string): ImageData | null {
  const cached = sourceData.get(name);
  if (cached) return cached;
  const img = sourceImages.get(name);
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  if (!readCanvas) readCanvas = document.createElement('canvas');
  readCanvas.width = img.naturalWidth;
  readCanvas.height = img.naturalHeight;
  const c = readCanvas.getContext('2d', { willReadFrequently: true })!;
  c.clearRect(0, 0, readCanvas.width, readCanvas.height);
  c.drawImage(img, 0, 0);
  const data = c.getImageData(0, 0, readCanvas.width, readCanvas.height);
  sourceData.set(name, data);
  return data;
}

function packHex(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

const paletteMaps = new Map<HeroBody, Map<number, PaletteEntry>>();
function paletteMap(body: HeroBody): Map<number, PaletteEntry> {
  let m = paletteMaps.get(body);
  if (!m) {
    m = new Map(HERO_PALETTES[body].map((e) => [packHex(e.color), e]));
    paletteMaps.set(body, m);
  }
  return m;
}

interface OverrideEntry { region: Region; shade: number; }
const overrideMaps = new Map<HeroBody, Map<string, Map<number, OverrideEntry>>>();
function overrideMap(body: HeroBody, frame: string): Map<number, OverrideEntry> | undefined {
  let byFrame = overrideMaps.get(body);
  if (!byFrame) {
    byFrame = new Map();
    for (const o of HERO_OVERRIDES[body]) {
      let m = byFrame.get(o.frame);
      if (!m) {
        m = new Map();
        byFrame.set(o.frame, m);
      }
      m.set(o.y * FRAME_W + o.x, { region: o.region, shade: o.shade });
    }
    overrideMaps.set(body, byFrame);
  }
  return byFrame.get(frame);
}

type Rgb = [number, number, number];
const rgbCache = new Map<string, Rgb>();
function rgb(hex: string): Rgb {
  let c = rgbCache.get(hex);
  if (!c) {
    const v = packHex(hex);
    c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    rgbCache.set(hex, c);
  }
  return c;
}

// --- Appearance helpers ---

export function skinPresets(body: HeroBody): RampLabel[] {
  return IS_LIZARD[body] ? LIZARD_SCALE_PRESETS : SKIN_PRESETS;
}

const BODY_DEFAULTS: Record<HeroBody, { hair: number; clothing: number }> = {
  elf_m: { hair: 0, clothing: 0 },
  elf_f: { hair: 0, clothing: 0 },
  dwarf_m: { hair: 1, clothing: 0 },
  dwarf_f: { hair: 0, clothing: 0 },
  lizard_m: { hair: 0, clothing: 0 },
  lizard_f: { hair: 1, clothing: 0 },
  wizzard_m: { hair: 4, clothing: 2 },
  wizzard_f: { hair: 4, clothing: 2 },
};

const CLASS_DEFAULT_BODY: Record<ClassId, HeroBody> = { paladin: 'dwarf_m', mage: 'wizzard_m', archer: 'elf_m' };

export function appearanceForBody(body: HeroBody, skin = 0): Appearance {
  const d = BODY_DEFAULTS[body];
  return { body, skin: Math.min(skin, skinPresets(body).length - 1), hair: d.hair, clothing: d.clothing };
}

export function defaultAppearance(classId: ClassId): Appearance {
  return appearanceForBody(CLASS_DEFAULT_BODY[classId]);
}

export function randomAppearance(): Appearance {
  const body = HERO_BODIES[Math.floor(Math.random() * HERO_BODIES.length)].id;
  return {
    body,
    skin: Math.floor(Math.random() * skinPresets(body).length),
    hair: Math.floor(Math.random() * HAIR_PRESETS.length),
    clothing: Math.floor(Math.random() * CLOTHING_PRESETS.length),
  };
}

/** Which look each equipped piece has, using the exact variant its bag/slot icon shows. */
export function heroGearFromEquipment(equipment: Partial<Record<ArmorSlot, ArmorItem>>, classId: ClassId): HeroGear {
  const variant = (slot: ArmorSlot) => {
    const item = equipment[slot];
    return item ? itemIconVariant(item, classId) : undefined;
  };
  return { helmet: variant('helmet'), chest: variant('chest'), boots: variant('boots') };
}

// --- Recoloring ---

function clampIndex(i: number, count: number): number {
  return Math.max(0, Math.min(count - 1, i));
}

interface Ramps {
  skin: Ramp;
  hair: Ramp;
  hat: Ramp;
  torso: Ramp;
  legs: Ramp;
  boots: Ramp | null;
  hidesHat: boolean;
}

function resolveRamps(app: Appearance, gear: HeroGear): Ramps {
  const skinList = skinPresets(app.body);
  const skin = skinList[clampIndex(app.skin, skinList.length)].ramp;
  const hair = HAIR_PRESETS[clampIndex(app.hair, HAIR_PRESETS.length)].ramp;
  const clothing = CLOTHING_PRESETS[clampIndex(app.clothing, CLOTHING_PRESETS.length)];
  const chest = gear.chest !== undefined ? CHEST_LOOKS[clampIndex(gear.chest, CHEST_LOOKS.length)] : null;
  return {
    skin,
    hair,
    hat: HAT_RAMP_SOURCE[app.body] === 'hair' ? hair : clothing.torso,
    torso: chest ? chest.torso : clothing.torso,
    legs: chest?.legs ?? clothing.legs,
    boots: gear.boots !== undefined ? BOOTS_LOOKS[clampIndex(gear.boots, BOOTS_LOOKS.length)].feet : null,
    hidesHat: gear.helmet !== undefined && HELMET_HIDES_HAT[app.body],
  };
}

function buildFrame(body: HeroBody, name: string, ramps: Ramps, helmet: number | undefined): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const ctx = canvas.getContext('2d')!;
  const src = getSourceData(name);
  if (!src) return canvas;

  const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const d = out.data;
  const palette = paletteMap(body);
  const overrides = overrideMap(body, name);
  const shades = HERO_REGION_SHADES[body];
  const feetFallback = FEET_FALLBACK[body];

  for (let p = 0; p < src.width * src.height; p++) {
    const i = p * 4;
    if (d[i + 3] === 0) continue;
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    const pal = palette.get(key);
    const entry: OverrideEntry | undefined = overrides?.get(p) ?? pal;
    if (!entry) continue;
    const { region } = entry;
    if (region === 'hat' && ramps.hidesHat) {
      d[i + 3] = 0;
      continue;
    }
    if (entry.shade < 0) continue;

    let ramp: Ramp | null = null;
    let region4: Region = region;
    let shade = entry.shade;
    switch (region) {
      case 'skin': ramp = ramps.skin; break;
      case 'hair': ramp = ramps.hair; break;
      case 'hat': ramp = ramps.hat; break;
      case 'torso': ramp = ramps.torso; break;
      case 'legs': ramp = ramps.legs; break;
      case 'feet':
        if (ramps.boots) ramp = ramps.boots;
        else if (feetFallback === 'legs') ramp = ramps.legs;
        else if (feetFallback === 'skin' && pal?.region === 'skin') {
          ramp = ramps.skin;
          region4 = 'skin';
          shade = pal.shade;
        }
        break;
      default:
        break;
    }
    if (!ramp) continue;
    const map = SHADE_MAP[shades[region4] ?? 1];
    const hex = ramp[map?.[shade] ?? 2];
    const [r, g, b] = rgb(hex);
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }

  ctx.putImageData(out, 0, 0);

  if (helmet !== undefined) {
    const anchor = HERO_HEAD_ANCHOR[body][name];
    const img = helmetImages[clampIndex(helmet, helmetImages.length)];
    if (anchor && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, anchor.x - Math.floor(img.naturalWidth / 2), anchor.y - (img.naturalHeight - 1));
    }
  }
  return canvas;
}

function buildSet(app: Appearance, gear: HeroGear): HeroFrameSet {
  const ramps = resolveRamps(app, gear);
  const names = frameNames(app.body);
  const make = (name: string) => buildFrame(app.body, name, ramps, gear.helmet);
  return { idle: names.idle.map(make), run: names.run.map(make), hit: make(names.hit) };
}

const cache = new Map<string, HeroFrameSet>();

function cacheKey(app: Appearance, gear: HeroGear): string {
  return `${app.body}|${app.skin}|${app.hair}|${app.clothing}|${gear.chest ?? '-'}|${gear.helmet ?? '-'}|${gear.boots ?? '-'}`;
}

/** All 9 recolored frames for this look. Built once per distinct (appearance, gear) key, then served from the cache. */
export function getHeroFrames(app: Appearance, gear: HeroGear): HeroFrameSet {
  const key = cacheKey(app, gear);
  let set = cache.get(key);
  if (!set) {
    set = buildSet(app, gear);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    cache.set(key, set);
  }
  return set;
}

export function heroFrame(set: HeroFrameSet, state: HeroAnimState, elapsed: number): HTMLCanvasElement {
  if (state === 'hit') return set.hit;
  const frames = state === 'run' ? set.run : set.idle;
  return frames[Math.floor(elapsed / FRAME_TIME) % frames.length];
}

export const HERO_FRAME_SIZE = { w: FRAME_W, h: FRAME_H };
