import type { ClassId } from './Classes';
import type { ArmorSlot } from './Equipment';
import type { Affix, AffixStat } from '../world/Loot';
import type { Rarity } from '../core/UiPanel';
import { itemIconVariant } from '../core/Icons';

/** RGB tuple (0..255) used to tint Paladin sprite armor/cape/blade regions cleanly. */
export type Rgb = readonly [number, number, number];

export interface ArmorVisualTheme {
  /** Base item name matching the icon 1-to-1 (e.g. "Warden's Brigandine"). */
  baseName: string;
  /** Primary cloth / heraldry color (cape, tabard, shield enamel, helmet plume). */
  cloth: Rgb;
  /** Metal plate / leather finish tint. */
  metal: Rgb;
  /** Trim / accent highlight (gold, bronze, steel, etc.). */
  trim: Rgb;
}

export type WeaponSlashTheme = 'holy' | 'silver' | 'crimson' | 'emerald' | 'azure' | 'astral';

export interface WeaponVisualTheme {
  /** Base item name matching the icon 1-to-1 (e.g. "Oaken War Mace", "Sapphire Runeblade"). */
  baseName: string;
  /** Blade / weapon head tint applied to the Paladin's held weapon pixels. */
  blade: Rgb;
  /** Slash arc VFX color theme when swinging this weapon. */
  slashTheme: WeaponSlashTheme;
  /** Optional subtle glowing blade shimmer color (CSS rgb string) for higher tiers. */
  glowRgb?: string;
}

/**
 * 1-to-1 catalog of Paladin weapons (indices 0..6 match weapon_paladin_1..7.png).
 * Every weapon icon matches its exact archetype name — no maces called swords!
 */
export const PALADIN_WEAPONS: readonly WeaponVisualTheme[] = [
  { baseName: "Squire's Shortsword", blade: [205, 198, 186], slashTheme: 'silver' },
  { baseName: "Knight's Broadsword", blade: [222, 232, 245], slashTheme: 'silver' },
  { baseName: 'Oaken War Mace',      blade: [176, 224, 152], slashTheme: 'emerald', glowRgb: '120,235,140' },
  { baseName: 'Sapphire Runeblade',  blade: [130, 208, 255], slashTheme: 'azure',   glowRgb: '100,200,255' },
  { baseName: 'Crimson Flamebrand',  blade: [255, 132, 92],  slashTheme: 'crimson', glowRgb: '255,115,65' },
  { baseName: 'Sunforged Warhammer', blade: [255, 226, 120], slashTheme: 'holy',    glowRgb: '255,220,105' },
  { baseName: 'Astral Greatsword',   blade: [218, 155, 255], slashTheme: 'astral',  glowRgb: '215,125,255' },
];

export const MAGE_WEAPONS: readonly WeaponVisualTheme[] = [
  { baseName: 'Apprentice Oak Staff',    blade: [255, 208, 120], slashTheme: 'holy' },
  { baseName: 'Archmage Astral Scepter', blade: [220, 155, 255], slashTheme: 'astral', glowRgb: '210,130,255' },
];

export const ARCHER_WEAPONS: readonly WeaponVisualTheme[] = [
  { baseName: "Hunter's Shortbow",  blade: [195, 220, 165], slashTheme: 'emerald' },
  { baseName: 'Windrunner Longbow', blade: [145, 235, 190], slashTheme: 'emerald', glowRgb: '120,240,175' },
];

export const ARMOR_CATALOG: Record<ArmorSlot, readonly ArmorVisualTheme[]> = {
  helmet: [
    { baseName: "Traveler's Leather Hood",   cloth: [138, 92, 54],  metal: [152, 106, 66],  trim: [192, 148, 86] },
    { baseName: 'Militia Iron Barbute',      cloth: [98, 114, 138], metal: [196, 206, 220], trim: [195, 185, 162] },
    { baseName: 'Sylvan Warden Helm',        cloth: [46, 148, 82],  metal: [84, 176, 112],  trim: [228, 194, 96] },
    { baseName: 'Royal Cobalt Greathelm',    cloth: [54, 118, 232], metal: [82, 144, 242],  trim: [248, 208, 98] },
    { baseName: 'Crimson Vanguard Visor',    cloth: [198, 44, 56],  metal: [198, 56, 68],   trim: [255, 196, 86] },
    { baseName: 'Sunforged Crown',           cloth: [122, 62, 208], metal: [255, 218, 102], trim: [255, 244, 182] },
  ],
  chest: [
    { baseName: "Traveler's Leather Jerkin", cloth: [142, 92, 54],  metal: [168, 132, 96],  trim: [186, 142, 82] },
    { baseName: 'Militia Iron Hauberk',      cloth: [96, 112, 136], metal: [202, 212, 224], trim: [204, 192, 168] },
    { baseName: 'Sylvan Warden Brigandine',  cloth: [42, 148, 82],  metal: [184, 208, 192], trim: [232, 194, 92] },
    { baseName: 'Royal Cobalt Plate',        cloth: [52, 118, 234], metal: [218, 230, 248], trim: [250, 210, 96] },
    { baseName: 'Crimson Vanguard Cuirass',  cloth: [196, 42, 54],  metal: [148, 146, 164], trim: [255, 196, 84] },
    { baseName: 'Sunforged Aegis Plate',     cloth: [118, 58, 206], metal: [255, 224, 128], trim: [255, 245, 186] },
  ],
  gloves: [
    { baseName: "Traveler's Leather Bracers", cloth: [142, 92, 54],  metal: [152, 102, 62],  trim: [186, 142, 82] },
    { baseName: 'Militia Iron Gauntlets',     cloth: [96, 112, 136], metal: [188, 198, 212], trim: [204, 192, 168] },
    { baseName: 'Sylvan Warden Grips',        cloth: [42, 148, 82],  metal: [78, 174, 108],  trim: [232, 194, 92] },
    { baseName: 'Royal Cobalt Vambraces',     cloth: [52, 118, 234], metal: [76, 138, 240],  trim: [250, 210, 96] },
    { baseName: 'Crimson Vanguard Gauntlets', cloth: [196, 42, 54],  metal: [204, 58, 68],   trim: [255, 196, 84] },
    { baseName: 'Sunforged Gauntlets',        cloth: [118, 58, 206], metal: [255, 214, 96],  trim: [255, 245, 186] },
  ],
  boots: [
    { baseName: "Traveler's Leather Boots",   cloth: [142, 92, 54],  metal: [146, 98, 60],   trim: [186, 142, 82] },
    { baseName: 'Militia Iron Greaves',       cloth: [96, 112, 136], metal: [186, 198, 214], trim: [204, 192, 168] },
    { baseName: 'Sylvan Warden Striders',     cloth: [42, 148, 82],  metal: [74, 168, 104],  trim: [232, 194, 92] },
    { baseName: 'Royal Cobalt Sabatons',      cloth: [52, 118, 234], metal: [74, 134, 238],  trim: [250, 210, 96] },
    { baseName: 'Crimson Vanguard Sabatons',  cloth: [196, 42, 54],  metal: [198, 54, 66],   trim: [255, 196, 84] },
    { baseName: 'Sunforged Sabatons',         cloth: [118, 58, 206], metal: [255, 212, 94],  trim: [255, 245, 186] },
  ],
};

const AFFIX_PREFIX: Record<AffixStat, string> = {
  crit: 'Keen',
  critDamage: 'Vicious',
  moveSpeed: 'Fleet',
  maxHealth: 'Vigorous',
  lifesteal: 'Vampiric',
  cooldownReduction: 'Radiant',
  attackSpeed: 'Fierce',
  armor: 'Stalwart',
};

const AFFIX_SUFFIX: Record<AffixStat, string> = {
  crit: 'of Precision',
  critDamage: 'of Ruin',
  moveSpeed: 'of the Wind',
  maxHealth: 'of Vitality',
  lifesteal: 'of the Leech',
  cooldownReduction: 'of Zeal',
  attackSpeed: 'of Haste',
  armor: 'of Warding',
};

export function weaponThemeFor(classId: ClassId, variantIndex: number): WeaponVisualTheme {
  const list = classId === 'mage' ? MAGE_WEAPONS : classId === 'archer' ? ARCHER_WEAPONS : PALADIN_WEAPONS;
  const idx = Math.max(0, Math.min(list.length - 1, variantIndex));
  return list[idx];
}

export function armorThemeFor(slot: ArmorSlot, variantIndex: number): ArmorVisualTheme {
  const list = ARMOR_CATALOG[slot];
  const idx = Math.max(0, Math.min(list.length - 1, variantIndex));
  return list[idx];
}

/**
 * Generates an authentic, consistent fantasy item name directly from its exact icon tier,
 * rarity, and rolled affixes so the displayed name ALWAYS matches the item's icon archetype.
 */
export function buildItemName(opts: {
  id: string;
  rarity: Rarity;
  classId: ClassId;
  slot?: ArmorSlot;
  iconSeed?: number;
  affixes?: Affix[];
}): string {
  const variant = itemIconVariant(
    { id: opts.id, rarity: opts.rarity, slot: opts.slot, iconSeed: opts.iconSeed },
    opts.classId,
  );
  const base = opts.slot ? armorThemeFor(opts.slot, variant).baseName : weaponThemeFor(opts.classId, variant).baseName;
  const affixes = opts.affixes ?? [];

  if (opts.rarity === 'mythic') {
    const suf = affixes[0] ? ` ${AFFIX_SUFFIX[affixes[0].stat]}` : '';
    return `Mythic ${base}${suf}`;
  }
  if (opts.rarity === 'legendary') {
    const suf = affixes[0] ? ` ${AFFIX_SUFFIX[affixes[0].stat]}` : '';
    return `Ancient ${base}${suf}`;
  }
  if (opts.rarity === 'rare' && affixes.length >= 2) {
    return `${AFFIX_PREFIX[affixes[0].stat]} ${base} ${AFFIX_SUFFIX[affixes[1].stat]}`;
  }
  if ((opts.rarity === 'magic' || opts.rarity === 'rare') && affixes.length >= 1) {
    return `${AFFIX_PREFIX[affixes[0].stat]} ${base}`;
  }
  return base;
}
