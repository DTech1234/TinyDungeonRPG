import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { Sprites } from '../core/Sprites';
import { drawContained } from '../core/renderUtils';
import type { WeaponTier, InventoryItem, CraftAction, MaterialCost } from '../entities/Player';
import { drawPanel, drawPanelTitle, RARITY_COLOR, type Rarity } from '../core/UiPanel';
import {
  affixLabel,
  rollAffixes,
  depthMultiplier,
  MYTHIC_EFFECT_LABEL,
  MYTHIC_MIN_DEPTH,
  type Affix,
  type AffixStat,
} from '../world/Loot';
import { ARMOR_SLOTS, ARMOR_SLOT_LABEL, ARMOR_SLOT_TINT, type ArmorItem, type ArmorSlot } from '../entities/Equipment';

const WEAPON_SPRITE: Record<WeaponTier, HTMLImageElement> = {
  dagger: Sprites.dagger,
  iron: Sprites.swordIron,
  ruby: Sprites.swordRuby,
};

type BagEntry = { kind: 'weapon'; item: InventoryItem } | { kind: 'armor'; item: ArmorItem };

const ROW_HEIGHT = 102; // 4 affix lines + 1 Mythic-effect line, at most, under the item name/bonus
const MAX_VISIBLE_ROWS = 4;
const MESSAGE_DURATION = 3;
const LIST_TOP_OFFSET = 156; // list top, relative to the panel top
const FOOTER_HEIGHT = 120; // result line + two cost-footer lines + help line
const EQUIP_SLOT_SIZE = 50;

type SortMode = 'rarity' | 'slot' | 'newest';
const SORT_ORDER: SortMode[] = ['newest', 'rarity', 'slot'];
const SORT_LABEL: Record<SortMode, string> = { rarity: 'rarity', slot: 'slot/type', newest: 'newest' };
const RARITY_RANK: Record<Rarity, number> = { common: 0, magic: 1, rare: 2, legendary: 3, mythic: 4 };
const BULK_THRESHOLDS: Rarity[] = ['common', 'magic', 'rare'];
const SLOT_RANK: Record<string, number> = { weapon: 0, helmet: 1, chest: 2, gloves: 3, boots: 4 };

const AFFIX_COMPARE_LABEL: Record<AffixStat, string> = {
  crit: 'Crit %',
  critDamage: 'Crit Dmg %',
  moveSpeed: 'Move Spd %',
  maxHealth: 'Max HP',
  lifesteal: 'Lifesteal %',
  cooldownReduction: 'CDR %',
  attackSpeed: 'Atk Spd %',
  armor: 'Armor+',
};

function itemSerial(id: string): number {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : -1;
}

function affixTotal(affixes: Affix[], stat: AffixStat): number {
  return affixes.filter((a) => a.stat === stat).reduce((sum, a) => sum + a.value, 0);
}

export class InventoryScene implements Scene {
  private selected = 0;
  private selectedId = '';
  private sortMode: SortMode = 'newest';
  private bulkThreshold: Rarity = 'common';
  private cursor = 0;
  private cursorItemId = '';
  private message = '';
  private messageTimer = 0;

  constructor(private game: Game, private previous: GameplayScene) {}

  private bagEntries(): BagEntry[] {
    const player = this.previous.player;
    const entries: BagEntry[] = [
      ...player.inventory.map((item): BagEntry => ({ kind: 'weapon', item })),
      ...player.armorItems.map((item): BagEntry => ({ kind: 'armor', item })),
      ...ARMOR_SLOTS.flatMap((slot) => {
        const equipped = player.equipment[slot];
        return equipped ? [{ kind: 'armor', item: equipped } as BagEntry] : [];
      }),
    ];
    const slotRank = (e: BagEntry) => SLOT_RANK[e.kind === 'weapon' ? 'weapon' : e.item.slot];
    const newest = (a: BagEntry, b: BagEntry) => itemSerial(b.item.id) - itemSerial(a.item.id);
    if (this.sortMode === 'rarity') {
      entries.sort((a, b) => RARITY_RANK[b.item.rarity] - RARITY_RANK[a.item.rarity] || newest(a, b));
    } else if (this.sortMode === 'slot') {
      entries.sort((a, b) => slotRank(a) - slotRank(b) || RARITY_RANK[b.item.rarity] - RARITY_RANK[a.item.rarity] || newest(a, b));
    } else {
      entries.sort(newest);
    }
    return entries;
  }

  /** Keeps the cursor on the same item when the list reorders (sort change, craft that bumps
   * rarity, equip swap) instead of staying on the same index. */
  private syncSelection(entries: BagEntry[]) {
    const idx = entries.findIndex((e) => e.item.id === this.selectedId);
    this.selected = idx >= 0 ? idx : Math.max(0, Math.min(this.selected, entries.length - 1));
  }

  private equippedCounterpart(entry: BagEntry): BagEntry | null {
    const player = this.previous.player;
    if (entry.kind === 'weapon') {
      const w = player.inventory.find((i) => i.id === player.equippedItemId);
      return w ? { kind: 'weapon', item: w } : null;
    }
    const a = player.equipment[entry.item.slot];
    return a ? { kind: 'armor', item: a } : null;
  }

  private bulkSalvage(entries: BagEntry[]): string {
    const player = this.previous.player;
    const limit = RARITY_RANK[this.bulkThreshold];
    const before = { ...player.materials };
    let count = 0;
    for (const e of entries) {
      if (this.isEquipped(e) || RARITY_RANK[e.item.rarity] > limit || !player.canSalvage(e.item.id)) continue;
      player.salvageItem(e.item.id);
      count++;
    }
    if (count === 0) return `Nothing to salvage at ${this.bulkThreshold} or below`;
    const gains = [
      ['scrap', 'Scrap'],
      ['essence', 'Essence'],
      ['core', 'Core'],
    ]
      .map(([k, label]) => ({ n: player.materials[k as 'scrap'] - before[k as 'scrap'], label }))
      .filter((g) => g.n > 0)
      .map((g) => `+${g.n} ${g.label}`);
    return `Salvaged ${count} (${this.bulkThreshold} or below): ${gains.join(' ') || 'nothing'}`;
  }

  private isEquipped(entry: BagEntry): boolean {
    const player = this.previous.player;
    return entry.kind === 'weapon' ? entry.item.id === player.equippedItemId : player.equipment[entry.item.slot]?.id === entry.item.id;
  }

  private show(message: string) {
    this.message = message;
    this.messageTimer = MESSAGE_DURATION;
  }

  update(dt: number) {
    const input = this.game.input;
    const entries = this.bagEntries();
    this.messageTimer = Math.max(0, this.messageTimer - dt);

    // E/R/Q are also ability keys: drain their pending flags so crafting here never casts on close.
    for (const slot of ['Q', 'W', 'E', 'R'] as const) input.wasAbilityPressed(slot);

    if (input.wasInventoryTogglePressed() || input.wasPausePressed()) {
      this.game.scenes.change(this.previous);
      return;
    }
    if (entries.length === 0) return;

    this.syncSelection(entries);
    if (input.wasJustPressed('ArrowDown') || input.wasJustPressed('KeyS')) {
      this.selected = (this.selected + 1) % entries.length;
    }
    if (input.wasJustPressed('ArrowUp') || input.wasJustPressed('KeyW')) {
      this.selected = (this.selected - 1 + entries.length) % entries.length;
    }
    const entry = entries[this.selected];
    this.selectedId = entry.item.id;

    if (input.wasJustPressed('KeyV')) {
      this.sortMode = SORT_ORDER[(SORT_ORDER.indexOf(this.sortMode) + 1) % SORT_ORDER.length];
      this.show(`Sorted by ${SORT_LABEL[this.sortMode]}`);
    }
    if (input.wasConfirmPressed()) {
      if (entry.kind === 'weapon') this.previous.player.equip(entry.item.id);
      else this.previous.player.equipArmor(entry.item.id);
    }
    const shift = input.isDown('ShiftLeft', 'ShiftRight');
    if (shift && input.wasJustPressed('KeyX')) {
      this.bulkThreshold = BULK_THRESHOLDS[(BULK_THRESHOLDS.indexOf(this.bulkThreshold) + 1) % BULK_THRESHOLDS.length];
      this.show(`Bulk salvage threshold: ${this.bulkThreshold} or below`);
    } else if (input.wasJustPressed('Delete') || input.wasJustPressed('KeyX')) {
      if (this.previous.player.canSalvage(entry.item.id)) {
        this.previous.player.salvageItem(entry.item.id);
        const neighbour = entries[Math.max(0, this.selected - 1)];
        this.selectedId = neighbour.item.id;
      }
    }
    if (input.wasJustPressed('KeyC')) {
      this.show(this.bulkSalvage(entries));
      const remaining = this.bagEntries();
      if (!remaining.some((e) => e.item.id === this.selectedId)) {
        this.selectedId = remaining[Math.min(this.selected, remaining.length - 1)]?.item.id ?? '';
      }
    }
    if (entry.item.id !== this.cursorItemId) {
      this.cursorItemId = entry.item.id;
      this.cursor = 0;
    }
    const lineCount = entry.item.affixes.length + (entry.item.mythicEffect ? 1 : 0);
    this.cursor = Math.min(this.cursor, Math.max(0, lineCount - 1));
    if (lineCount > 0) {
      if (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD')) this.cursor = (this.cursor + 1) % lineCount;
      if (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA')) {
        this.cursor = (this.cursor - 1 + lineCount) % lineCount;
      }
    }

    const player = this.previous.player;
    const depth = this.previous.depthLevel;
    const id = entry.item.id;
    const onProcRow = !!entry.item.mythicEffect && this.cursor === entry.item.affixes.length;
    if (input.wasJustPressed('KeyQ')) {
      const cost = player.empowerCostFor(id);
      if (!cost) this.show('Already has 4 affixes');
      else if (!player.canAfford({ ...cost, core: 0 })) this.show('Not enough materials');
      else {
        player.empowerItem(id, () => rollAffixes(1, depthMultiplier(depth))[0]);
        this.show('Empowered: new affix added');
      }
    }
    if (input.wasJustPressed('KeyE')) this.show(player.craft(onProcRow ? 'rerollProc' : 'reroll', id, depth, this.cursor));
    if (input.wasJustPressed('KeyR')) this.show(player.craft('reforge', id, depth));
    if (input.wasJustPressed('KeyT')) this.show(player.craft('ascend', id, depth));
    if (input.wasJustPressed('KeyF')) this.show(player.craft('deepen', id, depth));
    if (input.wasJustPressed('KeyZ')) this.show(player.restorePrevious(id));
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);

    const player = this.previous.player;
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);

    const panelW = Math.min(680, w - 40);
    const panelH = Math.min(680, h - 20);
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
    ctx.fillText(`Scrap: ${player.materials.scrap}    Essence: ${player.materials.essence}    Core: ${player.materials.core}`, panelX + 46, materialsY + 1);

    // --- Stats column (right side) ---
    const statsX = panelX + panelW - 190;
    const statsTop = materialsY + 24;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = '#c9a84c';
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
    const entries = this.bagEntries();
    this.syncSelection(entries);
    const focused = entries[this.selected];
    const counterpart = focused && !this.isEquipped(focused) ? this.equippedCounterpart(focused) : null;
    if (focused && counterpart) {
      this.renderCompare(ctx, focused, counterpart, statsX, statsTop);
    } else {
      ctx.fillText('Stats', statsX, statsTop);
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = '#f5e6c8';
      stats.forEach((line, i) => ctx.fillText(line, statsX, statsTop + 24 + i * 19));
    }

    // --- Bag list (left side), windowed so it stays on-screen regardless of size ---
    const listX = panelX + 20;
    const listY = statsTop;
    const listWidth = panelW - 230;
    const visibleRows = Math.max(1, Math.min(MAX_VISIBLE_ROWS, Math.floor((panelH - LIST_TOP_OFFSET - FOOTER_HEIGHT) / ROW_HEIGHT)));

    if (entries.length === 0) {
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = '#766a88';
      ctx.fillText('Nothing in your bag yet - go find some loot.', listX, listY + 20);
    }

    let scrollStart = this.selected >= visibleRows ? this.selected - visibleRows + 1 : 0;
    scrollStart = Math.max(0, Math.min(scrollStart, Math.max(0, entries.length - visibleRows)));
    const visibleEntries = entries.slice(scrollStart, scrollStart + visibleRows);

    visibleEntries.forEach((entry, i) => {
      const realIndex = scrollStart + i;
      const rowY = listY + i * ROW_HEIGHT;
      const isSelected = realIndex === this.selected;
      const item = entry.item;
      const isEquipped = this.isEquipped(entry);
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
      const depthText = ` - depth ${item.depth}`;
      ctx.fillText(bonusText + depthText, listX + 40, rowY + 26);

      ctx.fillStyle = '#8be9a8';
      item.affixes.forEach((affix, ai) => {
        ctx.fillText(affixLabel(affix), listX + 40, rowY + 26 + (ai + 1) * 15);
      });
      if (item.mythicEffect) {
        ctx.fillStyle = RARITY_COLOR.mythic;
        ctx.fillText(MYTHIC_EFFECT_LABEL[item.mythicEffect], listX + 40, rowY + 26 + (item.affixes.length + 1) * 15);
      }

      if (isSelected) {
        const lines = item.affixes.length + (item.mythicEffect ? 1 : 0);
        if (lines > 0) {
          ctx.fillStyle = '#ffe082';
          ctx.fillText('>', listX + 30, rowY + 26 + (Math.min(this.cursor, lines - 1) + 1) * 15);
        }
      }
    });

    if (entries.length > visibleRows) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = '#6a5c82';
      ctx.fillText(`${this.selected + 1} / ${entries.length}`, listX, listY + visibleRows * ROW_HEIGHT + 4);
    }

    const selectedEntry = entries[Math.min(this.selected, entries.length - 1)];
    if (selectedEntry) this.renderCraftFooter(ctx, selectedEntry, panelX + 20, panelY + panelH);

    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      `W/S select - Enter equip - X salvage - V sort: ${SORT_LABEL[this.sortMode]} - C bulk salvage <= ${this.bulkThreshold} (Shift+X changes)`,
      panelX + panelW / 2,
      panelY + panelH - 28,
    );
    ctx.fillText(
      'Q E R T F craft - Z undo - Left/Right pick affix - I/Esc close',
      panelX + panelW / 2,
      panelY + panelH - 13,
    );
  }

  /** Text-only stat comparison of the selected (unequipped) item against what's in its slot. */
  private renderCompare(ctx: CanvasRenderingContext2D, entry: BagEntry, equipped: BagEntry, x: number, top: number) {
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = '#c9a84c';
    ctx.fillText('vs. Equipped', x, top);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = RARITY_COLOR[equipped.item.rarity];
    ctx.fillText(equipped.item.name, x, top + 17);

    const rows: Array<{ label: string; cur: number; next: number }> = [
      entry.kind === 'weapon' && equipped.kind === 'weapon'
        ? { label: 'Base dmg', cur: equipped.item.bonusDamage, next: entry.item.bonusDamage }
        : entry.kind === 'armor' && equipped.kind === 'armor'
          ? { label: 'Base armor', cur: equipped.item.armorValue, next: entry.item.armorValue }
          : { label: '', cur: 0, next: 0 },
    ];
    for (const stat of Object.keys(AFFIX_COMPARE_LABEL) as AffixStat[]) {
      const cur = affixTotal(equipped.item.affixes, stat);
      const next = affixTotal(entry.item.affixes, stat);
      if (cur !== 0 || next !== 0) rows.push({ label: AFFIX_COMPARE_LABEL[stat], cur, next });
    }

    ctx.font = '12px system-ui, sans-serif';
    let y = top + 40;
    for (const row of rows) {
      if (!row.label) continue;
      const delta = row.next - row.cur;
      ctx.fillStyle = delta > 0 ? '#6fe08f' : delta < 0 ? '#ff6b6b' : '#a89bc2';
      const sign = delta > 0 ? '+' : '';
      ctx.fillText(row.label, x, y);
      ctx.textAlign = 'right';
      ctx.fillText(`${row.cur} > ${row.next} (${sign}${delta})`, x + 182, y);
      ctx.textAlign = 'left';
      y += 17;
    }
    if (entry.item.mythicEffect || equipped.item.mythicEffect) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = RARITY_COLOR.mythic;
      ctx.fillText(entry.item.mythicEffect ? 'Has a Mythic proc' : 'Loses the Mythic proc', x, y + 4);
    }
  }

  private renderCraftFooter(ctx: CanvasRenderingContext2D, entry: BagEntry, x: number, panelBottom: number) {
    const player = this.previous.player;
    const depth = this.previous.depthLevel;
    const item = entry.item;
    const onProcRow = !!item.mythicEffect && this.cursor === item.affixes.length;
    const empower = player.empowerCostFor(item.id);

    type FooterEntry = { label: string; cost: MaterialCost | null; na?: string; always?: boolean };
    const craftEntry = (key: string, name: string, action: CraftAction, na = '(n/a)'): FooterEntry => ({
      label: `${key} ${name}`,
      cost: player.craftCost(action, item.id, depth),
      na,
    });
    const ascendNa = item.rarity === 'legendary' && depth < MYTHIC_MIN_DEPTH ? `(floor ${MYTHIC_MIN_DEPTH}+)` : '(n/a)';
    const lines: FooterEntry[][] = [
      [
        { label: 'Q Empower', cost: empower ? { ...empower, core: 0 } : null },
        onProcRow ? craftEntry('E', 'Reroll Proc', 'rerollProc') : craftEntry('E', 'Reroll', 'reroll'),
        craftEntry('R', 'Reforge', 'reforge'),
      ],
      [
        craftEntry('T', 'Ascend', 'ascend', ascendNa),
        craftEntry('F', 'Deepen', 'deepen'),
        { label: 'Z Undo', cost: null, na: '(none)', always: !!item.undo },
      ],
    ];

    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    lines.forEach((line, li) => {
      let cx = x;
      const y = panelBottom - 62 + li * 16;
      for (const e of line) {
        let text = e.label;
        let color: string;
        if (e.always) {
          color = '#ffe082';
        } else if (e.cost) {
          const parts = [
            e.cost.scrap > 0 ? `${e.cost.scrap}s` : '',
            e.cost.essence > 0 ? `${e.cost.essence}e` : '',
            e.cost.core > 0 ? `${e.cost.core}c` : '',
          ].filter(Boolean);
          text += ` ${parts.join(' ')}`;
          color = player.canAfford(e.cost) ? '#ffe082' : '#8a6a5a';
        } else {
          text += ` ${e.na ?? '(n/a)'}`;
          color = '#6a5c82';
        }
        ctx.fillStyle = color;
        ctx.fillText(text, cx, y);
        cx += ctx.measureText(text).width + 22;
      }
    });

    if (this.messageTimer > 0) {
      ctx.globalAlpha = Math.min(1, this.messageTimer);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.message, x, panelBottom - 78);
      ctx.globalAlpha = 1;
    }
  }
}

function RARITY_COLOR_OF(rarity: string | undefined): string | null {
  if (!rarity) return null;
  return RARITY_COLOR[rarity as keyof typeof RARITY_COLOR] ?? null;
}
