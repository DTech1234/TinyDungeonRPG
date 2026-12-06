import type { Affix, MythicEffectId, ItemSnapshot } from '../world/Loot';
import type { Rarity } from '../core/UiPanel';

export type ArmorSlot = 'helmet' | 'chest' | 'gloves' | 'boots';

export interface ArmorItem {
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

/** Tint applied over the shared crate silhouette so each slot reads as a distinct piece
 * on the ground/in the bag, without needing a dedicated sprite per armor slot. */
export const ARMOR_SLOT_TINT: Record<ArmorSlot, string | null> = {
  helmet: 'rgba(180,185,200,0.55)',
  chest: 'rgba(196,90,60,0.55)',
  gloves: 'rgba(196,168,90,0.55)',
  boots: 'rgba(110,80,60,0.6)',
};
