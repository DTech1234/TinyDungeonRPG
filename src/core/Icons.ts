import type { ClassId, AbilitySlot } from '../entities/Classes';
import type { ArmorSlot } from '../entities/Equipment';
import type { Rarity } from './UiPanel';

/**
 * Inventory / HUD icon registry (armor, weapons, skills). Loaded with the same
 * import.meta.glob pattern as src/core/Sprites.ts. Sources and licenses: see
 * src/assets/sprites/CREDITS.txt ("Icon pass" section).
 *
 * Icons are NOT all the same size: armor and skill icons are 16x16, weapon icons keep their
 * native DungeonTileset II size (e.g. 10x21, 8x30). Draw them with imageSmoothingEnabled = false
 * at an integer scale; use drawIcon() to center any icon inside a slot.
 */

const iconUrls = import.meta.glob('../assets/sprites/icons/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const isoIconUrls = import.meta.glob('../assets/iso/icons/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

function icon(name: string): HTMLImageElement {
  const img = new Image();
  img.src = isoIconUrls[`../assets/iso/icons/${name}.png`] ?? iconUrls[`../assets/sprites/icons/${name}.png`] ?? '';
  return img;
}

function series(prefix: string, count: number): HTMLImageElement[] {
  return Array.from({ length: count }, (_, i) => icon(`${prefix}_${i + 1}`));
}

/** Number of armor variants per slot, ordered humble -> fancy (all 4 slots share the same 6 fantasy sets). */
export const ARMOR_ICON_COUNTS: Record<ArmorSlot, number> = {
  helmet: 6,
  chest: 6,
  gloves: 6,
  boots: 6,
};

/** Number of weapon tiers per class, ordered humble -> fancy. */
export const WEAPON_ICON_COUNTS: Record<ClassId, number> = {
  paladin: 7,
  mage: 2,
  archer: 2,
};

const ARMOR_ICONS: Record<ArmorSlot, HTMLImageElement[]> = {
  helmet: series('armor_helmet', ARMOR_ICON_COUNTS.helmet),
  chest: series('armor_chest', ARMOR_ICON_COUNTS.chest),
  gloves: series('armor_gloves', ARMOR_ICON_COUNTS.gloves),
  boots: series('armor_boots', ARMOR_ICON_COUNTS.boots),
};

const WEAPON_ICONS: Record<ClassId, HTMLImageElement[]> = {
  paladin: series('weapon_paladin', WEAPON_ICON_COUNTS.paladin),
  mage: series('weapon_mage', WEAPON_ICON_COUNTS.mage),
  archer: series('weapon_archer', WEAPON_ICON_COUNTS.archer),
};

const CLASS_IDS: ClassId[] = ['paladin', 'mage', 'archer'];
const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

const SKILL_ICONS: Record<ClassId, Record<AbilitySlot, HTMLImageElement>> = {
  paladin: { Q: icon('skill_paladin_q'), W: icon('skill_paladin_w'), E: icon('skill_paladin_e'), R: icon('skill_paladin_r') },
  mage: { Q: icon('skill_mage_q'), W: icon('skill_mage_w'), E: icon('skill_mage_e'), R: icon('skill_mage_r') },
  archer: { Q: icon('skill_archer_q'), W: icon('skill_archer_w'), E: icon('skill_archer_e'), R: icon('skill_archer_r') },
};

function clampIndex(i: number, count: number): number {
  return Math.max(0, Math.min(count - 1, Math.floor(i)));
}

/** Armor icon for a slot; variantIndex is clamped to [0, ARMOR_ICON_COUNTS[slot] - 1]. */
export function armorIcon(slot: ArmorSlot, variantIndex: number): HTMLImageElement {
  const list = ARMOR_ICONS[slot];
  return list[clampIndex(variantIndex, list.length)];
}

/** Weapon icon for a class; tierIndex is clamped to [0, WEAPON_ICON_COUNTS[className] - 1]. */
export function weaponIcon(className: ClassId, tierIndex: number): HTMLImageElement {
  const list = WEAPON_ICONS[className];
  return list[clampIndex(tierIndex, list.length)];
}

/** Skill icon (16x16) for a class's Q/W/E/R ability. */
export function skillIcon(className: ClassId, slot: AbilitySlot): HTMLImageElement {
  return SKILL_ICONS[className][slot];
}

export interface IconSubject {
  id: string;
  rarity: Rarity;
  /** Armor slot; absent for weapons. */
  slot?: ArmorSlot;
  /** Fixed at drop time so the ground pickup and the bagged item share an icon. Falls back to hashing id. */
  iconSeed?: number;
}

const RARITY_RANK: Record<Rarity, number> = { common: 0, magic: 1, rare: 2, legendary: 3, mythic: 4 };

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * One icon choice for pickup, bag and equipped slot. Higher rarity slides a window over the
 * humble -> fancy variant list; a stable hash picks within the window, so crafting a rarity
 * upgrade moves the same item to a fancier icon.
 */
export function itemIconVariant(item: IconSubject, classId: ClassId): number {
  const count = item.slot ? ARMOR_ICON_COUNTS[item.slot] : WEAPON_ICON_COUNTS[classId];
  const width = Math.max(1, Math.ceil(count / 3));
  const start = Math.round((RARITY_RANK[item.rarity] / 4) * (count - width));
  const hash = item.iconSeed !== undefined ? Math.imul(item.iconSeed, 2654435761) >>> 0 : stableHash(item.id);
  return start + ((hash >>> 8) % width);
}

export function itemIcon(item: IconSubject, classId: ClassId): HTMLImageElement {
  const index = itemIconVariant(item, classId);
  return item.slot ? armorIcon(item.slot, index) : weaponIcon(classId, index);
}

const POTION_ICON = icon('pickup_potion');
const MATERIALS_ICON = icon('pickup_materials');

/** Crisp 96x96 healing potion icon for ground pickups. */
export function potionIcon(): HTMLImageElement {
  return POTION_ICON;
}

/** Crisp 96x96 Artisan's Materials Pouch icon for Inventory/HUD. */
export function materialsPouchIcon(): HTMLImageElement {
  return MATERIALS_ICON;
}

/** Fits an icon cleanly inside a square box: exact fractional scale for 64x64 icons, integer scale for 16x16 icons. */
export function fitScale(img: HTMLImageElement, box: number): number {
  const longest = Math.max(img.naturalWidth, img.naturalHeight, 1);
  if (longest >= 48) return Math.max(0.25, box / longest);
  return Math.max(1, Math.floor(box / longest));
}

/** Random seed for a freshly dropped item's icon. */
export function newIconSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff);
}

/**
 * Draws any icon centered on (cx, cy). Uses smooth high-quality scaling for 64x64 fantasy icons
 * and nearest-neighbour integer scaling for legacy 16x16 icons.
 */
export function drawIcon(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, cy: number, scale: number): void {
  if (!img.complete || img.naturalWidth === 0) return;
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = img.naturalWidth >= 48;
  ctx.drawImage(img, Math.round(cx - w / 2), Math.round(cy - h / 2), Math.round(w), Math.round(h));
  ctx.imageSmoothingEnabled = prev;
}

/**
 * Required by CC BY 4.0 for the Kyrise icons (helmets, gloves, boots, skill icons). Show this in
 * an in-game credits/about screen. The other icon sources (Shade, 0x72) are CC0.
 */
export const ICON_ATTRIBUTION =
  'Icons by Kyrise (kyrise.itch.io/kyrises-free-16x16-rpg-icon-pack), licensed CC BY 4.0 (creativecommons.org/licenses/by/4.0/). Chest armor icons by Shade (CC0).';

export function iconsReady(): Promise<void> {
  const all: HTMLImageElement[] = [
    POTION_ICON,
    MATERIALS_ICON,
    ...Object.values(ARMOR_ICONS).flat(),
    ...Object.values(WEAPON_ICONS).flat(),
    ...CLASS_IDS.flatMap((c) => SLOTS.map((s) => SKILL_ICONS[c][s])),
  ];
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
