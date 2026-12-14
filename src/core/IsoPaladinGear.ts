import { armorThemeFor, weaponThemeFor, type Rgb } from '../entities/ItemCatalog';
import type { Rarity } from './UiPanel';

/**
 * Live equipped-gear visual signature for the 128x128 isometric Paladin.
 * Undefined index = slot is empty (uses classic silver-and-royal-blue default).
 */
export interface IsoPaladinLook {
  helmet?: number;
  chest?: number;
  gloves?: number;
  boots?: number;
  weapon?: number;
  weaponRarity?: Rarity;
}

const CACHE_LIMIT = 96;
const frameCache = new Map<string, HTMLCanvasElement>();

function lookKey(imgSrc: string, look: IsoPaladinLook, hasMask: boolean): string {
  return `${imgSrc}|m${hasMask ? 1 : 0}|h${look.helmet ?? '-'}|c${look.chest ?? '-'}|g${look.gloves ?? '-'}|b${look.boots ?? '-'}|w${look.weapon ?? '-'}`;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Tints a shaded pixel toward `target` RGB while preserving the original pixel's perceived
 * luminance contrast so 16-bit shading folds, bevels, and highlights stay crisp.
 */
function recolorPreservingShade(r: number, g: number, b: number, target: Rgb, strength: number, lumaRef = 148): [number, number, number] {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const factor = lum / lumaRef;
  const nr = clampByte(target[0] * factor);
  const ng = clampByte(target[1] * factor);
  const nb = clampByte(target[2] * factor);
  return [
    clampByte(r + (nr - r) * strength),
    clampByte(g + (ng - g) * strength),
    clampByte(b + (nb - b) * strength),
  ];
}

/**
 * Returns a cached canvas of `src` (either a single 128x128 frame or an 8-direction Nx8 sprite
 * strip) whose helmet, chest/cape/shield, gauntlets/gloves, boots, and weapon blade reflect
 * ONLY the slots the player actually has equipped. When a Blender Slot-ID `mask` sheet is
 * supplied, classification is 100% pixel-exact across all 8 directions and every pose!
 */
export function getGearedPaladinSheet(
  src: HTMLImageElement,
  look: IsoPaladinLook,
  cellW = 128,
  cellH = 128,
  mask?: HTMLImageElement,
): HTMLImageElement | HTMLCanvasElement {
  if (!src.complete || src.naturalWidth === 0) return src;
  // Default unequipped royal-blue look needs no recoloring
  if (
    look.helmet === undefined &&
    look.chest === undefined &&
    look.gloves === undefined &&
    look.boots === undefined &&
    look.weapon === undefined
  ) {
    return src;
  }

  const maskReady = !!mask && mask.complete && mask.naturalWidth === src.naturalWidth && mask.naturalHeight === src.naturalHeight;
  const key = lookKey(src.src, look, maskReady);
  const cached = frameCache.get(key);
  if (cached) return cached;

  const w = src.naturalWidth;
  const h = src.naturalHeight;
  const cw = Math.min(cellW, w);
  const ch = Math.min(cellH, h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(src, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  let maskData: Uint8ClampedArray | null = null;
  if (maskReady && mask) {
    const mc = document.createElement('canvas');
    mc.width = w;
    mc.height = h;
    const mctx = mc.getContext('2d')!;
    mctx.drawImage(mask, 0, 0);
    maskData = mctx.getImageData(0, 0, w, h).data;
  }

  const chestTheme = look.chest !== undefined ? armorThemeFor('chest', look.chest) : null;
  const helmetTheme = look.helmet !== undefined ? armorThemeFor('helmet', look.helmet) : null;
  const glovesTheme = look.gloves !== undefined ? armorThemeFor('gloves', look.gloves) : null;
  const bootsTheme = look.boots !== undefined ? armorThemeFor('boots', look.boots) : null;
  const weaponTheme = look.weapon !== undefined ? weaponThemeFor('paladin', look.weapon) : null;

  if (maskData) {
    // 100% pixel-exact per-slot recoloring using Blender Slot-ID mask:
    // Red (255,0,0)     = Helmet metal   | Orange (255,128,0) = Helmet trim/wings/crest
    // Green (0,255,0)   = Chest metal    | Blue (0,0,255)     = Chest cloth (cape/tabard/shield)
    // Lime (128,255,0)  = Chest trim     | Cyan (0,255,255)   = Gloves/gauntlets!
    // Yellow (255,255,0)= Boots/greaves  | Magenta (255,0,255)= Weapon blade/guard
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 32) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Preserve crisp dark ink outlines untouched
      if (Math.max(r, g, b) < 48) continue;

      if (maskData[i + 3] < 128) continue;
      const mr = maskData[i];
      const mg = maskData[i + 1];
      const mb = maskData[i + 2];
      if (mr < 90 && mg < 90 && mb < 90) continue; // untouched (skin, leather grip, dark leggings)

      let target: Rgb | null = null;
      let strength = 0.82;
      let lumaRef = 175;

      if (mr > 180 && mg < 80 && mb < 80) {
        // Helmet metal
        if (helmetTheme) { target = helmetTheme.metal; strength = 0.84; lumaRef = 178; }
      } else if (mr > 180 && mg >= 80 && mg < 190 && mb < 80) {
        // Helmet trim/wings/crest
        if (helmetTheme) { target = helmetTheme.trim; strength = 0.82; lumaRef = 165; }
      } else if (mr < 80 && mg > 180 && mb < 80) {
        // Chest plate & pauldrons
        if (chestTheme) { target = chestTheme.metal; strength = 0.78; lumaRef = 178; }
      } else if (mr < 80 && mg < 80 && mb > 180) {
        // Chest cloth (cape, tabard, shield enamel)
        if (chestTheme) { target = chestTheme.cloth; strength = 0.94; lumaRef = 118; }
      } else if (mr >= 80 && mr < 190 && mg > 180 && mb < 80) {
        // Chest/shield trim
        if (chestTheme) { target = chestTheme.trim; strength = 0.80; lumaRef = 168; }
      } else if (mr < 80 && mg > 180 && mb > 180) {
        // Gloves / gauntlets & vambraces (completely independent!)
        if (glovesTheme) { target = glovesTheme.metal; strength = 0.88; lumaRef = 172; }
      } else if (mr > 180 && mg > 180 && mb < 80) {
        // Boots / greaves / knee cops (completely independent!)
        if (bootsTheme) { target = bootsTheme.metal; strength = 0.86; lumaRef = 172; }
      } else if (mr > 180 && mg < 80 && mb > 180) {
        // Weapon blade/guard (completely independent!)
        if (weaponTheme) { target = weaponTheme.blade; strength = 0.84; lumaRef = 195; }
      }

      if (target) {
        const [nr, ng, nb] = recolorPreservingShade(r, g, b, target, strength, lumaRef);
        data[i] = nr;
        data[i + 1] = ng;
        data[i + 2] = nb;
      }
    }
  } else {
    const clothTarget = chestTheme?.cloth ?? null;
    const trimTarget = chestTheme?.trim ?? helmetTheme?.trim ?? null;

    for (let y = 0; y < h; y++) {
      const yf = (y % ch) / ch;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = data[i + 3];
        if (a < 32) continue;

        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const maxC = Math.max(r, g, b);
        if (maxC < 52) continue;

        const isSkin = yf > 0.14 && yf < 0.44 && r > 165 && g > 98 && b < 162 && r - b > 32 && r - g < 85;
        if (isSkin) continue;

        const xf = (x % cw) / cw;

        const isBlueCloth = b > r + 24 && b > g + 6;
        if (isBlueCloth) {
          if (clothTarget) {
            const [nr, ng, nb] = recolorPreservingShade(r, g, b, clothTarget, 0.92, 118);
            data[i] = nr;
            data[i + 1] = ng;
            data[i + 2] = nb;
          }
          continue;
        }

        const isGoldTrim = r > 155 && g > 112 && b < 118 && r - b > 52;
        if (isGoldTrim) {
          if (trimTarget) {
            const [nr, ng, nb] = recolorPreservingShade(r, g, b, trimTarget, 0.72, 168);
            data[i] = nr;
            data[i + 1] = ng;
            data[i + 2] = nb;
          }
          continue;
        }

        const isNeutralMetal = Math.abs(r - g) < 34 && b >= r - 18 && maxC >= 64;
        if (!isNeutralMetal) continue;

        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const isBladeZone =
          weaponTheme !== null &&
          lum > 142 &&
          ((yf >= 0.40 && yf <= 0.76 && (xf < 0.44 || xf > 0.56)) || (yf < 0.34 && xf < 0.48));
        if (isBladeZone && weaponTheme) {
          const [nr, ng, nb] = recolorPreservingShade(r, g, b, weaponTheme.blade, 0.78, 195);
          data[i] = nr;
          data[i + 1] = ng;
          data[i + 2] = nb;
          continue;
        }
        if (yf < 0.36 && helmetTheme) {
          const [nr, ng, nb] = recolorPreservingShade(r, g, b, helmetTheme.metal, 0.76, 178);
          data[i] = nr;
          data[i + 1] = ng;
          data[i + 2] = nb;
          continue;
        }
        if (yf > 0.74 && bootsTheme) {
          const [nr, ng, nb] = recolorPreservingShade(r, g, b, bootsTheme.metal, 0.8, 170);
          data[i] = nr;
          data[i + 1] = ng;
          data[i + 2] = nb;
          continue;
        }
        if (chestTheme) {
          const [nr, ng, nb] = recolorPreservingShade(r, g, b, chestTheme.metal, 0.68, 178);
          data[i] = nr;
          data[i + 1] = ng;
          data[i + 2] = nb;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  if (frameCache.size >= CACHE_LIMIT) {
    const oldest = frameCache.keys().next().value;
    if (oldest) frameCache.delete(oldest);
  }
  frameCache.set(key, canvas);
  return canvas;
}

export function getGearedPaladinFrame(src: HTMLImageElement, look: IsoPaladinLook): HTMLImageElement | HTMLCanvasElement {
  return getGearedPaladinSheet(src, look, src.naturalWidth || 128, src.naturalHeight || 128);
}
