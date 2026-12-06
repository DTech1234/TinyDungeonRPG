import type { Camera } from '../core/Camera';
import { Sprites } from '../core/Sprites';
import { drawContained } from '../core/renderUtils';
import type { Affix, MythicEffectId } from '../world/Loot';
import type { Rarity } from '../core/UiPanel';
import { ARMOR_SLOT_TINT, type ArmorSlot } from './Equipment';

export type PickupKind =
  | 'potion'
  | 'iron_sword'
  | 'ruby_blade'
  | 'armor_helmet'
  | 'armor_chest'
  | 'armor_gloves'
  | 'armor_boots';

export interface RolledLoot {
  rarity: Rarity;
  affixes: Affix[];
  mythicEffect?: MythicEffectId;
}

const SPRITE_SIZE = 28;

const PICKUP_SPRITE: Record<PickupKind, HTMLImageElement> = {
  potion: Sprites.potion,
  iron_sword: Sprites.swordIron,
  ruby_blade: Sprites.swordRuby,
  armor_helmet: Sprites.crate,
  armor_chest: Sprites.crate,
  armor_gloves: Sprites.crate,
  armor_boots: Sprites.crate,
};

const PICKUP_ARMOR_SLOT: Partial<Record<PickupKind, ArmorSlot>> = {
  armor_helmet: 'helmet',
  armor_chest: 'chest',
  armor_gloves: 'gloves',
  armor_boots: 'boots',
};

export class Pickup {
  col: number;
  row: number;
  kind: PickupKind;
  loot?: RolledLoot;

  constructor(col: number, row: number, kind: PickupKind, loot?: RolledLoot) {
    this.col = col;
    this.row = row;
    this.kind = kind;
    this.loot = loot;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const sprite = PICKUP_SPRITE[this.kind];
    const boxX = x - SPRITE_SIZE / 2;
    const boxY = y - SPRITE_SIZE / 2;
    drawContained(ctx, sprite, boxX, boxY, SPRITE_SIZE, SPRITE_SIZE);

    // Armor pieces share the crate silhouette - tint it per slot so a chest/glove/boot
    // drop still reads as visually distinct from the ground, without needing new art.
    const slot = PICKUP_ARMOR_SLOT[this.kind];
    const tint = slot ? ARMOR_SLOT_TINT[slot] : null;
    if (tint) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = tint;
      ctx.fillRect(boxX, boxY, SPRITE_SIZE, SPRITE_SIZE);
      ctx.restore();
    }
  }
}
