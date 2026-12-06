import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { Sprites } from '../core/Sprites';
import { drawContained } from '../core/renderUtils';
import type { WeaponTier, InventoryItem } from '../entities/Player';
import { drawPanel, drawPanelTitle, RARITY_COLOR } from '../core/UiPanel';
import { affixLabel, rollAffixes, depthMultiplier, MYTHIC_EFFECT_LABEL } from '../world/Loot';
import { ARMOR_SLOTS, ARMOR_SLOT_LABEL, ARMOR_SLOT_TINT, type ArmorItem, type ArmorSlot } from '../entities/Equipment';

const WEAPON_SPRITE: Record<WeaponTier, HTMLImageElement> = {
  dagger: Sprites.dagger,
  iron: Sprites.swordIron,
  ruby: Sprites.swordRuby,
};

type BagEntry = { kind: 'weapon'; item: InventoryItem } | { kind: 'armor'; item: ArmorItem };

const ROW_HEIGHT = 102; // 4 affix lines + 1 Mythic-effect line, at most, under the item name/bonus
const VISIBLE_ROWS = 4;
const EQUIP_SLOT_SIZE = 50;

export class InventoryScene implements Scene {
  private selected = 0;

  constructor(private game: Game, private previous: GameplayScene) {}

  private bagEntries(): BagEntry[] {
    const player = this.previous.player;
    return [
      ...player.inventory.map((item): BagEntry => ({ kind: 'weapon', item })),
      ...player.armorItems.map((item): BagEntry => ({ kind: 'armor', item })),
    ];
  }

  update() {
    const input = this.game.input;
    const entries = this.bagEntries();

    if (input.wasInventoryTogglePressed() || input.wasPausePressed()) {
      this.game.scenes.change(this.previous);
      return;
    }
    if (entries.length === 0) return;

    if (input.wasJustPressed('ArrowDown') || input.wasJustPressed('KeyS')) {
      this.selected = (this.selected + 1) % entries.length;
    }
    if (input.wasJustPressed('ArrowUp') || input.wasJustPressed('KeyW')) {
      this.selected = (this.selected - 1 + entries.length) % entries.length;
    }
    this.selected = Math.min(this.selected, entries.length - 1);
    const entry = entries[this.selected];

    if (input.wasConfirmPressed()) {
      if (entry.kind === 'weapon') this.previous.player.equip(entry.item.id);
      else this.previous.player.equipArmor(entry.item.id);
    }
    if (input.wasJustPressed('Delete') || input.wasJustPressed('KeyX')) {
      this.previous.player.salvageItem(entry.item.id);
      this.selected = Math.max(0, this.selected - 1);
    }
    if (input.wasJustPressed('KeyQ')) {
      const depthMult = depthMultiplier(this.previous.depthLevel);
      this.previous.player.empowerItem(entry.item.id, () => rollAffixes(1, depthMult)[0]);
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);

    const player = this.previous.player;
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);

    const panelW = Math.min(680, w - 40);
    const panelH = Math.min(600, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;

    drawPanel(ctx, panelX, panelY, panelW, panelH);
    drawPanelTitle(ctx, 'Inventory', panelX + 20, panelY + 34);

    // --- Equipped summary row: weapon + 4 armor slots ---
    const equipY = panelY + 52;
    const equipSlots: Array<{ label: string; sprite: HTMLImageElement; tint: string | null; rarity: string | null }> = [
      { label: 'Weapon', sprite: WEAPON_SPRITE[player.weaponTier], tint: null, rarity: RARITY_COLOR_OF(player.inventory.find((i) => i.id === player.equippedItemId)?.rarity) },
      ...ARMOR_SLOTS.map((slot) => {
        const equipped = player.equipment[slot];
        return {
          label: ARMOR_SLOT_LABEL[slot],
          sprite: Sprites.crate,
          tint: ARMOR_SLOT_TINT[slot],
          rarity: equipped ? RARITY_COLOR[equipped.rarity] : null,
        };
      }),
    ];
    const equipGap = 14;
    const equipTotalW = equipSlots.length * EQUIP_SLOT_SIZE + (equipSlots.length - 1) * equipGap;
    let equipX = panelX + (panelW - equipTotalW) / 2;
    for (const slot of equipSlots) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(equipX, equipY, EQUIP_SLOT_SIZE, EQUIP_SLOT_SIZE);
      ctx.strokeStyle = slot.rarity ?? 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(equipX, equipY, EQUIP_SLOT_SIZE, EQUIP_SLOT_SIZE);
      if (slot.rarity) {
        drawContained(ctx, slot.sprite, equipX + 7, equipY + 7, EQUIP_SLOT_SIZE - 14, EQUIP_SLOT_SIZE - 14);
        if (slot.tint) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = slot.tint;
          ctx.fillRect(equipX + 7, equipY + 7, EQUIP_SLOT_SIZE - 14, EQUIP_SLOT_SIZE - 14);
          ctx.restore();
        }
      }
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = '#8a7a9a';
      ctx.textAlign = 'center';
      ctx.fillText(slot.label, equipX + EQUIP_SLOT_SIZE / 2, equipY + EQUIP_SLOT_SIZE + 13);
      equipX += EQUIP_SLOT_SIZE + equipGap;
    }

    // --- Materials ---
    const materialsY = equipY + EQUIP_SLOT_SIZE + 30;
    drawContained(ctx, Sprites.materialsPouch, panelX + 20, materialsY - 14, 20, 20);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#d8cbe8';
    ctx.textAlign = 'left';
    ctx.fillText(`Scrap: ${player.materials.scrap}    Essence: ${player.materials.essence}`, panelX + 46, materialsY + 1);

    // --- Stats column (right side) ---
    const statsX = panelX + panelW - 190;
    const statsTop = materialsY + 24;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = '#c9a84c';
    ctx.fillText('Stats', statsX, statsTop);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#f5e6c8';
    const stats = [
      `Level: ${player.level}`,
      `Attack: ${player.attackDamage}`,
      `Crit: ${Math.round(player.critChance * 100)}%`,
      `Crit Dmg: +${Math.round((player.critMultiplier - 1) * 100)}%`,
      `Armor: ${player.totalArmor}`,
      `Dmg reduction: ${Math.round(player.damageReduction * 100)}%`,
      `Max HP: ${player.maxHealth}`,
      `HP: ${Math.round(player.health)} / ${player.maxHealth}`,
      `Move speed: +${Math.round(player.moveSpeedBonus * 100)}%`,
      `Atk speed: +${Math.round(player.attackSpeedBonus * 100)}%`,
      `Lifesteal: ${Math.round(player.lifestealPercent * 100)}%`,
      `Cooldown reduction: ${Math.round(player.cooldownReduction * 100)}%`,
      `Talent pts: ${player.talentPoints}`,
    ];
    stats.forEach((line, i) => ctx.fillText(line, statsX, statsTop + 24 + i * 19));

    // --- Bag list (left side), windowed so it stays on-screen regardless of size ---
    const listX = panelX + 20;
    const listY = statsTop;
    const listWidth = panelW - 230;
    const entries = this.bagEntries();

    if (entries.length === 0) {
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = '#766a88';
      ctx.fillText('Nothing in your bag yet - go find some loot.', listX, listY + 20);
    }

    let scrollStart = this.selected >= VISIBLE_ROWS ? this.selected - VISIBLE_ROWS + 1 : 0;
    scrollStart = Math.max(0, Math.min(scrollStart, Math.max(0, entries.length - VISIBLE_ROWS)));
    const visibleEntries = entries.slice(scrollStart, scrollStart + VISIBLE_ROWS);

    visibleEntries.forEach((entry, i) => {
      const realIndex = scrollStart + i;
      const rowY = listY + i * ROW_HEIGHT;
      const isSelected = realIndex === this.selected;
      const item = entry.item;
      const isEquipped = entry.kind === 'weapon' && item.id === player.equippedItemId;
      const rarityColor = RARITY_COLOR[item.rarity];

      ctx.fillStyle = isSelected ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.03)';
      ctx.fillRect(listX - 8, rowY - 6, listWidth, ROW_HEIGHT - 8);

      ctx.strokeStyle = isSelected ? '#ffe082' : rarityColor;
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.strokeRect(listX, rowY - 2, 32, 32);
      if (entry.kind === 'weapon') {
        drawContained(ctx, WEAPON_SPRITE[entry.item.tier], listX + 2, rowY, 28, 28);
      } else {
        drawContained(ctx, Sprites.crate, listX + 2, rowY, 28, 28);
        const tint = ARMOR_SLOT_TINT[entry.item.slot];
        if (tint) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = tint;
          ctx.fillRect(listX + 2, rowY, 28, 28);
          ctx.restore();
        }
      }

      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillStyle = rarityColor;
      ctx.textAlign = 'left';
      ctx.fillText(isEquipped ? `${item.name} (Equipped)` : item.name, listX + 40, rowY + 10);

      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = '#a89bc2';
      const bonusText =
        entry.kind === 'weapon'
          ? entry.item.bonusDamage > 0
            ? `+${entry.item.bonusDamage} dmg`
            : 'base weapon'
          : `+${entry.item.armorValue} armor - ${ARMOR_SLOT_LABEL[entry.item.slot]}`;
      ctx.fillText(bonusText, listX + 40, rowY + 26);

      ctx.fillStyle = '#8be9a8';
      item.affixes.forEach((affix, ai) => {
        ctx.fillText(affixLabel(affix), listX + 40, rowY + 26 + (ai + 1) * 15);
      });
      if (item.mythicEffect) {
        ctx.fillStyle = RARITY_COLOR.mythic;
        ctx.fillText(MYTHIC_EFFECT_LABEL[item.mythicEffect], listX + 40, rowY + 26 + (item.affixes.length + 1) * 15);
      }

      if (isSelected) {
        const cost = player.empowerCostFor(item.id);
        ctx.font = '11px system-ui, sans-serif';
        if (cost) {
          const canAfford = player.materials.scrap >= cost.scrap && player.materials.essence >= cost.essence;
          ctx.fillStyle = canAfford ? '#ffe082' : '#8a6a5a';
          const essenceText = cost.essence > 0 ? ` + ${cost.essence} essence` : '';
          ctx.fillText(`Q: Empower (${cost.scrap} scrap${essenceText})`, listX + listWidth - 180, rowY + 10);
        } else {
          ctx.fillStyle = '#6a5c82';
          ctx.fillText('Fully empowered', listX + listWidth - 180, rowY + 10);
        }
      }
    });

    if (entries.length > VISIBLE_ROWS) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = '#6a5c82';
      ctx.fillText(`${this.selected + 1} / ${entries.length}`, listX, listY + VISIBLE_ROWS * ROW_HEIGHT + 4);
    }

    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      'W/S: select - Space/Enter: equip - X: salvage - Q: empower - I/Tab/Esc: close',
      panelX + panelW / 2,
      panelY + panelH - 16,
    );
  }
}

function RARITY_COLOR_OF(rarity: string | undefined): string | null {
  if (!rarity) return null;
  return RARITY_COLOR[rarity as keyof typeof RARITY_COLOR] ?? null;
}
