import type { Affix, MythicEffectId, ItemSnapshot } from '../world/Loot';
import type { Rarity } from '../core/UiPanel';

export type ArmorSlot = 'helmet' | 'chest' | 'gloves' | 'boots';

/** Player-set protection mark: junk feeds "Salvage all junk", favorite is never bulk-salvaged. */
export type ItemMark = 'junk' | 'favorite';

export interface ArmorItem {
  mark?: ItemMark;
  /** Picked up since the inventory was last opened (cleared when seen). */
  isNew?: boolean;
  id: string;
  slot: ArmorSlot;
  name: string;
  armorValue: number;
  affixes: Affix[];
  rarity: Rarity;
  mythicEffect?: MythicEffectId;
  depth: number;
  crafts: number;
  undo?: ItemSnapshot;
  iconSeed?: number;
}

export const ARMOR_SLOTS: ArmorSlot[] = ['helmet', 'chest', 'gloves', 'boots'];

export const ARMOR_SLOT_LABEL: Record<ArmorSlot, string> = {
  helmet: 'Helmet',
  chest: 'Chest Armor',
  gloves: 'Gloves',
  boots: 'Boots',
};

export const ARMOR_SLOT_BASE_NAME: Record<ArmorSlot, string> = {
  helmet: 'Iron Helmet',
  chest: 'Iron Chestplate',
  gloves: 'Leather Gloves',
  boots: 'Leather Boots',
};

/** Base armor value (before depth scaling / affixes) per slot. */
export const ARMOR_SLOT_BASE_VALUE: Record<ArmorSlot, number> = {
  helmet: 4,
  chest: 8,
  gloves: 3,
  boots: 3,
};
