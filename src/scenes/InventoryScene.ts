import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawContained } from '../core/renderUtils';
import { drawIcon, fitScale, itemIcon, materialsPouchIcon, type IconSubject } from '../core/Icons';
import { heroFrame } from '../core/HeroRenderer';
import { drawPaladinGearLayer, IsoPaladin, IsoPaladinAtlas, IsoPaladinGearLayers } from '../core/IsoSprites';
import { getGearedPaladinFrame, getGearedPaladinSheet } from '../core/IsoPaladinGear';
import { BAG_LIMIT, LOOT_FILTER_ORDER, type InventoryItem, type CraftAction, type MaterialCost, type LootFilter } from '../entities/Player';
import { drawPanel, drawPanelTitle, RARITY_COLOR, type Rarity } from '../core/UiPanel';
import {
  affixLabel,
  affixRollQuality,
  rollAffixes,
  depthMultiplier,
  MYTHIC_EFFECT_LABEL,
  MYTHIC_MIN_DEPTH,
  type Affix,
  type AffixStat,
} from '../world/Loot';
import { ARMOR_SLOTS, ARMOR_SLOT_LABEL, type ArmorItem, type ArmorSlot, type ItemMark } from '../entities/Equipment';

const FONT = 'system-ui, sans-serif';
const BTN_FONT = `11px ${FONT}`;

/** ARPG-style item cell: dark backing, rarity-tinted fill, rarity border (gold when selected), integer-scaled icon. */
function drawItemFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  size: number,
  color: string,
  selected: boolean,
  hover = false,
) {
  ctx.fillStyle = 'rgba(10,7,16,0.85)';
  ctx.fillRect(x, y, size, size);
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, size, size);
  ctx.restore();
  drawIcon(ctx, img, x + size / 2, y + size / 2, fitScale(img, size - 2));
  ctx.strokeStyle = selected ? '#ffe082' : color;
  ctx.lineWidth = selected ? 2 : 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  if (hover) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 2.5, y + 2.5, size - 5, size - 5);
  }
}

type BagEntry = { kind: 'weapon'; item: InventoryItem } | { kind: 'armor'; item: ArmorItem };
type DollSlot = 'weapon' | ArmorSlot;
type Cell = { zone: 'doll'; slot: number } | { zone: 'bag'; index: number };
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface ButtonDef {
  label: string;
  color: string;
  run: () => void;
  hot?: boolean;
}
type Button = ButtonDef & Rect;
interface Ui {
  panel: Rect;
  stacked: boolean;
  dollRects: Rect[];
  charRect: Rect | null;
  cells: Array<Rect & { index: number }>;
  matY: number;
  msgY: number;
  hintLines: string[];
  hintY: number;
  statsTop: number;
  statsBottom: number;
  statsX: number;
  buttons: Button[];
  closeBtn: Button;
  maxScroll: number;
  visibleRows: number;
}

const DOLL_SLOTS: DollSlot[] = ['weapon', ...ARMOR_SLOTS];
const DOLL_SHORT: Record<DollSlot, string> = { weapon: 'Weapon', helmet: 'Helmet', chest: 'Chest', gloves: 'Gloves', boots: 'Boots' };
const COLS = 8;
const GAP = 4;
const VISIBLE_ROWS = 5;
const MESSAGE_DURATION = 3;
const TIP_W = 260;
const TIP_PAD = 10;

type SortMode = 'rarity' | 'slot' | 'newest';
const SORT_ORDER: SortMode[] = ['newest', 'rarity', 'slot'];
const SORT_LABEL: Record<SortMode, string> = { rarity: 'rarity', slot: 'slot/type', newest: 'newest' };
const RARITY_RANK: Record<Rarity, number> = { common: 0, magic: 1, rare: 2, legendary: 3, mythic: 4 };
const BULK_THRESHOLDS: Rarity[] = ['common', 'magic', 'rare'];
const SLOT_RANK: Record<string, number> = { weapon: 0, helmet: 1, chest: 2, gloves: 3, boots: 4 };
const FILTER_LABEL: Record<LootFilter, string> = { off: 'Off', common: 'Hide common', magic: 'Hide <= magic', rare: 'Hide <= rare' };

/** Upgrade-arrow scoring: score = base damage/armor + sum(weight * affix value) + a flat bonus for a
 * Mythic proc. Weights roughly equalize one point of each stat; an item gets the arrow when its score
 * beats what is equipped in the same slot (or the slot is empty). */
const AFFIX_SCORE_WEIGHT: Record<AffixStat, number> = {
  crit: 2,
  critDamage: 0.4,
  moveSpeed: 0.6,
  maxHealth: 0.3,
  lifesteal: 2,
  cooldownReduction: 0.8,
  attackSpeed: 1,
  armor: 1,
};
const MYTHIC_SCORE_BONUS = 8;

function itemScore(e: BagEntry): number {
  const base = e.kind === 'weapon' ? e.item.bonusDamage : e.item.armorValue;
  const affixes = e.item.affixes.reduce((sum, a) => sum + AFFIX_SCORE_WEIGHT[a.stat] * a.value, 0);
  return base + affixes + (e.item.mythicEffect ? MYTHIC_SCORE_BONUS : 0);
}

function itemSerial(id: string): number {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : -1;
}

function affixTotal(affixes: Affix[], stat: AffixStat): number {
  return affixes.filter((a) => a.stat === stat).reduce((sum, a) => sum + a.value, 0);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function costText(cost: MaterialCost): string {
  return [cost.scrap > 0 ? `${cost.scrap}s` : '', cost.essence > 0 ? `${cost.essence}e` : '', cost.core > 0 ? `${cost.core}c` : '']
    .filter(Boolean)
    .join(' ');
}

interface TipLine {
  text: string;
  font: string;
  color: string;
  h: number;
  delta?: number;
  quality?: number;
  marker?: boolean;
}

const HINT =
  'Arrows/WASD move - Enter or double-click/right-click equip - X or Shift+click salvage - M or Ctrl+click mark - V sort - C bulk salvage - J salvage junk - L loot filter - [ ] or , . pick affix - Z undo - I/Esc close';

export class InventoryScene implements Scene {
  private zone: 'doll' | 'bag' = 'bag';
  private dollSlot = 0;
  private bagIndex = 0;
  private bagScroll = 0;
  private selectedId = '';
  private sortMode: SortMode = 'newest';
  private bulkThreshold: Rarity = 'common';
  private cursor = 0;
  private cursorItemId = '';
  private message = '';
  private messageTimer = 0;
  private salvageConfirmId = '';
  private entries: BagEntry[] = [];
  private ui: Ui | null = null;
  private hoverActive = false;
  private lastPointer = { x: -1, y: -1 };
  private tipCell: Cell | null = null;
  private tipRect: Rect | null = null;
  private closed = false;

  constructor(private game: Game, private previous: GameplayScene) {
    // Drop clicks queued during gameplay (e.g. the HUD bag click that opened this screen).
    game.input.consumeUiClicks();
  }

  exit() {
    const p = this.previous.player;
    for (const i of p.inventory) i.isNew = false;
    for (const a of p.armorItems) a.isNew = false;
  }

  // ---------------------------------------------------------------- data

  /** The bag: every unequipped weapon and armor piece, sorted. Equipped gear lives on the paper doll. */
  private bagEntries(): BagEntry[] {
    const player = this.previous.player;
    const entries: BagEntry[] = [
      ...player.inventory.filter((i) => i.id !== player.equippedItemId).map((item): BagEntry => ({ kind: 'weapon', item })),
      ...player.armorItems.map((item): BagEntry => ({ kind: 'armor', item })),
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

  private dollEntry(slotIndex: number): BagEntry | null {
    const player = this.previous.player;
    const slot = DOLL_SLOTS[slotIndex];
    if (slot === 'weapon') {
      const w = player.inventory.find((i) => i.id === player.equippedItemId);
      return w ? { kind: 'weapon', item: w } : null;
    }
    const a = player.equipment[slot];
    return a ? { kind: 'armor', item: a } : null;
  }

  private entryOfCell(cell: Cell): BagEntry | null {
    return cell.zone === 'doll' ? this.dollEntry(cell.slot) : (this.entries[cell.index] ?? null);
  }

  private currentCell(): Cell {
    return this.zone === 'doll' ? { zone: 'doll', slot: this.dollSlot } : { zone: 'bag', index: this.bagIndex };
  }

  private currentEntry(): BagEntry | null {
    return this.entryOfCell(this.currentCell());
  }

  private cellCount(): number {
    return Math.max(BAG_LIMIT, Math.ceil(this.entries.length / COLS) * COLS);
  }

  private isEquipped(entry: BagEntry): boolean {
    const player = this.previous.player;
    return entry.kind === 'weapon' ? entry.item.id === player.equippedItemId : player.equipment[entry.item.slot]?.id === entry.item.id;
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

  private isUpgrade(entry: BagEntry): boolean {
    const cp = this.equippedCounterpart(entry);
    return !cp || itemScore(entry) > itemScore(cp);
  }

  private refresh() {
    this.entries = this.bagEntries();
    this.resolveSelection();
  }

  /** Keeps the bag selection on the same item when the list reorders (sort, craft, equip swap). */
  private resolveSelection() {
    if (this.zone !== 'bag') return;
    const idx = this.selectedId ? this.entries.findIndex((e) => e.item.id === this.selectedId) : -1;
    this.bagIndex = idx >= 0 ? idx : Math.max(0, Math.min(this.bagIndex, this.cellCount() - 1));
    this.selectedId = this.entries[this.bagIndex]?.item.id ?? '';
  }

  private selectCell(cell: Cell) {
    if (cell.zone === 'doll') {
      this.zone = 'doll';
      this.dollSlot = cell.slot;
    } else {
      this.zone = 'bag';
      this.bagIndex = cell.index;
      this.selectedId = this.entries[cell.index]?.item.id ?? '';
    }
  }

  private show(message: string) {
    this.message = message;
    this.messageTimer = MESSAGE_DURATION;
  }

  private close() {
    this.closed = true;
    this.game.scenes.change(this.previous);
  }

  // ---------------------------------------------------------------- actions

  private toggleEquip(entry: BagEntry) {
    const player = this.previous.player;
    if (this.isEquipped(entry)) {
      if (entry.kind === 'weapon') {
        if (!player.unequipWeapon()) {
          this.show('You need a weapon equipped - equip another one instead');
          return;
        }
        this.show(`Unequipped ${entry.item.name}`);
      } else {
        const result = player.unequipArmor(entry.item.slot);
        if (result === 'full') {
          this.show('Bag full - make room first');
          return;
        }
        this.show(`Unequipped ${entry.item.name}`);
      }
      this.zone = 'bag';
      this.selectedId = entry.item.id;
    } else {
      if (entry.kind === 'weapon') player.equip(entry.item.id);
      else player.equipArmor(entry.item.id);
      this.show(`Equipped ${entry.item.name}`);
    }
    this.refresh();
  }

  private gainsText(before: { scrap: number; essence: number; core: number }): string {
    const m = this.previous.player.materials;
    return (
      [
        ['scrap', 'Scrap'],
        ['essence', 'Essence'],
        ['core', 'Core'],
      ] as const
    )
      .map(([k, label]) => ({ n: m[k] - before[k], label }))
      .filter((g) => g.n > 0)
      .map((g) => `+${g.n} ${g.label}`)
      .join(' ');
  }

  private salvageEntry(entry: BagEntry) {
    const player = this.previous.player;
    const id = entry.item.id;
    if (!player.canSalvage(id)) {
      this.show("Equipped items can't be salvaged");
      return;
    }
    if (entry.item.mark === 'favorite' && this.salvageConfirmId !== id) {
      this.salvageConfirmId = id;
      this.show('Favorite item! Salvage again to confirm');
      return;
    }
    const before = { ...player.materials };
    player.salvageItem(id);
    this.salvageConfirmId = '';
    this.show(`Salvaged ${entry.item.name}: ${this.gainsText(before) || 'nothing'}`);
    this.refresh();
  }

  private bulkSalvage(filter: (e: BagEntry) => boolean, what: string) {
    const player = this.previous.player;
    const before = { ...player.materials };
    let count = 0;
    for (const e of this.entries) {
      if (e.item.mark === 'favorite' || this.isEquipped(e) || !player.canSalvage(e.item.id) || !filter(e)) continue;
      player.salvageItem(e.item.id);
      count++;
    }
    this.show(count === 0 ? `Nothing to salvage (${what})` : `Salvaged ${count} (${what}): ${this.gainsText(before) || 'nothing'}`);
    this.refresh();
  }

  private cycleMark(entry: BagEntry) {
    const next: ItemMark | undefined = entry.item.mark === undefined ? 'junk' : entry.item.mark === 'junk' ? 'favorite' : undefined;
    entry.item.mark = next;
    this.show(`Mark: ${next ?? 'none'}`);
  }

  private cycleFilter() {
    const player = this.previous.player;
    player.lootFilter = LOOT_FILTER_ORDER[(LOOT_FILTER_ORDER.indexOf(player.lootFilter) + 1) % LOOT_FILTER_ORDER.length];
    this.previous.applyLootFilter();
    this.show(
      player.lootFilter === 'off'
        ? 'Loot filter off - all drops shown'
        : `Loot filter: ${FILTER_LABEL[player.lootFilter]} (auto-salvaged on pickup)`,
    );
  }

  private cycleSort() {
    this.sortMode = SORT_ORDER[(SORT_ORDER.indexOf(this.sortMode) + 1) % SORT_ORDER.length];
    this.show(`Sorted by ${SORT_LABEL[this.sortMode]}`);
    this.refresh();
  }

  private cycleThreshold() {
    this.bulkThreshold = BULK_THRESHOLDS[(BULK_THRESHOLDS.indexOf(this.bulkThreshold) + 1) % BULK_THRESHOLDS.length];
    this.show(`Bulk salvage threshold: ${this.bulkThreshold} or below`);
  }

  private lineCount(entry: BagEntry): number {
    return entry.item.affixes.length + (entry.item.mythicEffect ? 1 : 0);
  }

  private moveCursor(entry: BagEntry, dir: number) {
    const n = this.lineCount(entry);
    if (n > 0) this.cursor = (this.cursor + dir + n) % n;
  }

  private craftAction(entry: BagEntry, action: 'empower' | 'reroll' | 'reforge' | 'ascend' | 'deepen' | 'undo') {
    const player = this.previous.player;
    const depth = this.previous.depthLevel;
    const id = entry.item.id;
    const onProcRow = !!entry.item.mythicEffect && this.cursor === entry.item.affixes.length;
    switch (action) {
      case 'empower': {
        const cost = player.empowerCostFor(id);
        if (!cost) this.show('Already has 4 affixes');
        else if (!player.canAfford({ ...cost, core: 0 })) this.show('Not enough materials');
        else {
          player.empowerItem(id, () => rollAffixes(1, depthMultiplier(depth))[0]);
          this.show('Empowered: new affix added');
        }
        break;
      }
      case 'reroll':
        this.show(player.craft(onProcRow ? 'rerollProc' : 'reroll', id, depth, this.cursor));
        break;
      case 'undo':
        this.show(player.restorePrevious(id));
        break;
      default:
        this.show(player.craft(action, id, depth));
    }
    this.refresh();
  }

  // ---------------------------------------------------------------- buttons

  private buttonDefs(): ButtonDef[][] {
    const player = this.previous.player;
    const depth = this.previous.depthLevel;
    const e = this.currentEntry();
    const OK = '#ffe082';
    const POOR = '#8a6a5a';
    const NA = '#6a5c82';
    const NEUTRAL = '#d8cbe8';

    const need = (fn: (entry: BagEntry) => void) => () => {
      const cur = this.currentEntry();
      if (cur) fn(cur);
    };

    const craftDef = (key: string, name: string, action: CraftAction, run: () => void, naText = ''): ButtonDef => {
      const cost = e ? player.craftCost(action, e.item.id, depth) : null;
      if (!cost) return { label: `${name} (${key})${naText ? ` ${naText}` : ''}`, color: NA, run };
      return { label: `${name} (${key}) ${costText(cost)}`, color: player.canAfford(cost) ? OK : POOR, run };
    };

    const itemGroup: ButtonDef[] = [];
    const craftGroup: ButtonDef[] = [];
    const bagGroup: ButtonDef[] = [];

    itemGroup.push({
      label: `${e && this.isEquipped(e) ? 'Unequip' : 'Equip'} (Enter)`,
      color: e ? OK : NA,
      run: need((c) => this.toggleEquip(c)),
    });
    const confirming = !!e && this.salvageConfirmId === e.item.id;
    itemGroup.push({
      label: confirming ? 'Confirm salvage? (X)' : 'Salvage (X)',
      color: e && player.canSalvage(e.item.id) ? OK : NA,
      hot: confirming,
      run: need((c) => this.salvageEntry(c)),
    });
    itemGroup.push({ label: `Mark: ${e?.item.mark ?? 'none'} (M)`, color: e ? NEUTRAL : NA, run: need((c) => this.cycleMark(c)) });

    const onProcRow = !!e?.item.mythicEffect && this.cursor === e.item.affixes.length;
    const empower = e ? player.empowerCostFor(e.item.id) : null;
    craftGroup.push(
      empower
        ? {
            label: `Empower (Q) ${costText({ ...empower, core: 0 })}`,
            color: player.canAfford({ ...empower, core: 0 }) ? OK : POOR,
            run: need((c) => this.craftAction(c, 'empower')),
          }
        : { label: 'Empower (Q)', color: NA, run: need((c) => this.craftAction(c, 'empower')) },
    );
    craftGroup.push(
      craftDef('E', onProcRow ? 'Reroll Proc' : 'Reroll', onProcRow ? 'rerollProc' : 'reroll', need((c) => this.craftAction(c, 'reroll'))),
    );
    craftGroup.push(craftDef('R', 'Reforge', 'reforge', need((c) => this.craftAction(c, 'reforge'))));
    const ascendNa = e && e.item.rarity === 'legendary' && depth < MYTHIC_MIN_DEPTH ? `floor ${MYTHIC_MIN_DEPTH}+` : '';
    craftGroup.push(craftDef('T', 'Ascend', 'ascend', need((c) => this.craftAction(c, 'ascend')), ascendNa));
    craftGroup.push(craftDef('F', 'Deepen', 'deepen', need((c) => this.craftAction(c, 'deepen'))));
    craftGroup.push({ label: 'Undo (Z)', color: e?.item.undo ? OK : NA, run: need((c) => this.craftAction(c, 'undo')) });
    const multiLine = !!e && this.lineCount(e) > 1;
    craftGroup.push({ label: '< Line ([)', color: multiLine ? NEUTRAL : NA, run: need((c) => this.moveCursor(c, -1)) });
    craftGroup.push({ label: 'Line (]) >', color: multiLine ? NEUTRAL : NA, run: need((c) => this.moveCursor(c, 1)) });

    bagGroup.push({ label: `Sort: ${SORT_LABEL[this.sortMode]} (V)`, color: NEUTRAL, run: () => this.cycleSort() });
    bagGroup.push({ label: `Level: ${this.bulkThreshold} (Shift+X)`, color: NEUTRAL, run: () => this.cycleThreshold() });
    bagGroup.push({
      label: `Salvage <= ${this.bulkThreshold} (C)`,
      color: OK,
      run: () => this.bulkSalvage((x) => RARITY_RANK[x.item.rarity] <= RARITY_RANK[this.bulkThreshold], `${this.bulkThreshold} or below`),
    });
    bagGroup.push({ label: 'Salvage junk (J)', color: OK, run: () => this.bulkSalvage((x) => x.item.mark === 'junk', 'junk') });
    bagGroup.push({ label: `Loot filter: ${FILTER_LABEL[player.lootFilter]} (L)`, color: NEUTRAL, run: () => this.cycleFilter() });

    return [itemGroup, craftGroup, bagGroup];
  }

  private flow(groups: ButtonDef[][], x: number, y: number, maxW: number, btnH: number): { buttons: Button[]; bottom: number } {
    const ctx = this.game.ctx;
    ctx.font = BTN_FONT;
    const buttons: Button[] = [];
    let cy = y;
    for (const group of groups) {
      let cx = x;
      for (const def of group) {
        const bw = Math.min(maxW, Math.ceil(ctx.measureText(def.label).width) + 16);
        if (cx > x && cx + bw > x + maxW) {
          cx = x;
          cy += btnH + GAP;
        }
        buttons.push({ ...def, x: cx, y: cy, w: bw, h: btnH });
        cx += bw + GAP;
      }
      cy += btnH + GAP + 3;
    }
    return { buttons, bottom: cy };
  }

  // ---------------------------------------------------------------- layout

  private buildUi(): Ui {
    const ctx = this.game.ctx;
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelW = Math.min(w - 12, 900);
    const panelH = Math.min(h - 12, 640);
    const panel: Rect = { x: Math.floor((w - panelW) / 2), y: Math.floor((h - panelH) / 2), w: panelW, h: panelH };
    const pad = 14;
    const stacked = panelW < 640;
    const leftW = stacked ? 0 : 236;
    const rightX = panel.x + pad + (stacked ? 0 : leftW + pad);
    const rightW = panel.x + panel.w - pad - rightX;
    const bodyTop = panel.y + 46;
    const btnH = this.game.input.pointerIsMouse ? 24 : 32;

    ctx.font = BTN_FONT;
    const hintLines = wrapText(ctx, HINT, panel.w - pad * 2);
    const hintH = hintLines.length * 13 + 6;
    const groups = this.buttonDefs();
    const btnBlockH = this.flow(groups, 0, 0, rightW, btnH).bottom;
    const matH = 24 + 16;

    const rowsEq = stacked ? VISIBLE_ROWS + 1 : VISIBLE_ROWS;
    const availH = panel.h - 46 - hintH - matH - btnBlockH - pad - (stacked ? 6 : 0);
    const cH = Math.floor((availH - (VISIBLE_ROWS - 1) * GAP) / rowsEq);
    const cW = Math.floor((rightW - (COLS - 1) * GAP) / COLS);
    const c = Math.max(22, Math.min(52, cW, cH));

    // Paper doll
    const dollRects: Rect[] = [];
    let charRect: Rect | null = null;
    let gridY = bodyTop;
    let statsTop = 0;
    const ds = stacked ? c : Math.max(30, Math.min(52, c));
    if (stacked) {
      const step = Math.min(ds + 12, Math.floor((rightW - ds) / 4));
      const total = ds + step * 4;
      const x0 = rightX + Math.floor((rightW - total) / 2);
      for (let i = 0; i < DOLL_SLOTS.length; i++) dollRects.push({ x: x0 + i * step, y: bodyTop, w: ds, h: ds });
      gridY = bodyTop + ds + GAP * 3;
    } else {
      const x0 = panel.x + pad;
      const gd = 8;
      const charW = leftW - 2 * ds - 2 * gd;
      const midX = x0 + ds + gd;
      const r1 = bodyTop + ds + gd;
      const r2 = r1 + ds + gd;
      const at = (x: number, y: number): Rect => ({ x, y, w: ds, h: ds });
      dollRects[0] = at(x0, r1); // weapon
      dollRects[1] = at(midX + Math.floor((charW - ds) / 2), bodyTop); // helmet
      dollRects[2] = at(x0 + leftW - ds, r1); // chest
      dollRects[3] = at(x0, r2); // gloves
      dollRects[4] = at(x0 + leftW - ds, r2); // boots
      charRect = { x: midX, y: r1, w: charW, h: 2 * ds + gd };
      statsTop = r2 + ds + 20;
    }

    // Bag grid, scrolled by whole rows
    const rowsTotal = this.cellCount() / COLS;
    const maxScroll = Math.max(0, rowsTotal - VISIBLE_ROWS);
    if (this.zone === 'bag') {
      const row = Math.floor(this.bagIndex / COLS);
      if (row < this.bagScroll) this.bagScroll = row;
      if (row >= this.bagScroll + VISIBLE_ROWS) this.bagScroll = row - VISIBLE_ROWS + 1;
    }
    this.bagScroll = Math.max(0, Math.min(this.bagScroll, maxScroll));
    const cells: Ui['cells'] = [];
    for (let r = 0; r < VISIBLE_ROWS; r++) {
      for (let col = 0; col < COLS; col++) {
        const index = (this.bagScroll + r) * COLS + col;
        if (index >= this.cellCount()) continue;
        cells.push({ x: rightX + col * (c + GAP), y: gridY + r * (c + GAP), w: c, h: c, index });
      }
    }
    const gridBottom = gridY + VISIBLE_ROWS * c + (VISIBLE_ROWS - 1) * GAP;
    const matY = gridBottom + 6;
    const msgY = matY + 24;
    const hintY = panel.y + panel.h - pad - hintLines.length * 13 + 9;
    const { buttons } = this.flow(groups, rightX, msgY + 10, rightW, btnH);

    return {
      panel,
      stacked,
      dollRects,
      charRect,
      cells,
      matY,
      msgY,
      hintLines,
      hintY,
      statsTop,
      statsBottom: hintY - 16,
      statsX: panel.x + pad,
      buttons,
      closeBtn: { x: panel.x + panel.w - pad - 60, y: panel.y + 12, w: 60, h: btnH, label: 'Close (I)', color: '#d8cbe8', run: () => this.close() },
      maxScroll,
      visibleRows: VISIBLE_ROWS,
    };
  }

  private cellAt(x: number, y: number): Cell | null {
    const ui = this.ui;
    if (!ui) return null;
    for (let i = 0; i < ui.dollRects.length; i++) if (inside(ui.dollRects[i], x, y)) return { zone: 'doll', slot: i };
    for (const cell of ui.cells) if (inside(cell, x, y)) return { zone: 'bag', index: cell.index };
    return null;
  }

  private cellRect(cell: Cell): Rect | null {
    const ui = this.ui;
    if (!ui) return null;
    if (cell.zone === 'doll') return ui.dollRects[cell.slot] ?? null;
    return ui.cells.find((c) => c.index === cell.index) ?? null;
  }

  // ---------------------------------------------------------------- update

  update(dt: number) {
    const input = this.game.input;
    this.messageTimer = Math.max(0, this.messageTimer - dt);

    // E/R/Q/W are also ability keys, and Space/clicks feed gameplay's attack and click-to-move:
    // drain them so nothing fires on close.
    for (const slot of ['Q', 'W', 'E', 'R'] as const) input.wasAbilityPressed(slot);
    input.consumeAttackPressed();
    input.consumeClick();

    if (input.wasInventoryTogglePressed() || input.wasPausePressed()) {
      this.close();
      return;
    }

    this.refresh();

    // --- keyboard navigation
    const left = input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA');
    const right = input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD');
    const up = input.wasJustPressed('ArrowUp') || input.wasJustPressed('KeyW');
    const down = input.wasJustPressed('ArrowDown') || input.wasJustPressed('KeyS');
    if (left || right || up || down) {
      this.hoverActive = false;
      this.navigate(left, right, up, down);
    }
    const wheel = input.consumeWheel();
    if (wheel !== 0) this.bagScroll += wheel > 0 ? 1 : -1;

    this.ui = this.buildUi();

    // --- pointer: hover tracking
    const ptr = input.pointerIsMouse ? input.pointer : null;
    if (ptr && (ptr.x !== this.lastPointer.x || ptr.y !== this.lastPointer.y)) {
      this.hoverActive = true;
      this.lastPointer = { x: ptr.x, y: ptr.y };
    }
    const hovered = this.hoverActive && ptr ? this.cellAt(ptr.x, ptr.y) : null;
    this.tipCell = hovered ?? this.currentCell();

    // --- clicks
    for (const click of input.consumeUiClicks()) {
      if (!this.ui) break;
      const btn = [this.ui.closeBtn, ...this.ui.buttons].find((b) => inside(b, click.x, click.y));
      if (btn) {
        if (click.button === 0) btn.run();
        if (this.closed) return;
        continue;
      }
      if (this.tipRect && !input.pointerIsMouse && inside(this.tipRect, click.x, click.y)) continue;
      const cell = this.cellAt(click.x, click.y);
      if (!cell) continue;
      this.hoverActive = click.touch ? false : true;
      this.selectCell(cell);
      const entry = this.entryOfCell(cell);
      if (!entry) continue;
      if (click.button === 2 || (click.button === 0 && click.double)) this.toggleEquip(entry);
      else if (click.button === 0 && click.ctrl) this.cycleMark(entry);
      else if (click.button === 0 && click.shift) this.salvageEntry(entry);
      this.refresh();
    }

    this.refresh();
    const entry = this.currentEntry();
    if (!entry || entry.item.id !== this.salvageConfirmId) this.salvageConfirmId = '';
    const tipEntry = this.entryOfCell(this.tipCell);
    if (tipEntry) tipEntry.item.isNew = false;
    if (entry) entry.item.isNew = false;
    this.globalHotkeys();
    if (!entry) return;

    // --- hotkeys on the selected item
    if (entry.item.id !== this.cursorItemId) {
      this.cursorItemId = entry.item.id;
      this.cursor = 0;
    }
    this.cursor = Math.min(this.cursor, Math.max(0, this.lineCount(entry) - 1));
    if (input.wasJustPressed('BracketRight') || input.wasJustPressed('Period')) this.moveCursor(entry, 1);
    if (input.wasJustPressed('BracketLeft') || input.wasJustPressed('Comma')) this.moveCursor(entry, -1);

    if (input.wasJustPressed('Enter') || input.wasJustPressed('Space')) this.toggleEquip(entry);
    const shift = input.isDown('ShiftLeft', 'ShiftRight');
    if (shift && input.wasJustPressed('KeyX')) this.cycleThreshold();
    else if (input.wasJustPressed('Delete') || input.wasJustPressed('KeyX')) this.salvageEntry(entry);
    if (input.wasJustPressed('KeyM')) this.cycleMark(entry);

    if (input.wasJustPressed('KeyQ')) this.craftAction(entry, 'empower');
    if (input.wasJustPressed('KeyE')) this.craftAction(entry, 'reroll');
    if (input.wasJustPressed('KeyR')) this.craftAction(entry, 'reforge');
    if (input.wasJustPressed('KeyT')) this.craftAction(entry, 'ascend');
    if (input.wasJustPressed('KeyF')) this.craftAction(entry, 'deepen');
    if (input.wasJustPressed('KeyZ')) this.craftAction(entry, 'undo');
  }

  /** Global (non-item) hotkeys are separate so they work with nothing selected too. */
  private globalHotkeys() {
    const input = this.game.input;
    if (input.wasJustPressed('KeyV')) this.cycleSort();
    if (input.wasJustPressed('KeyL')) this.cycleFilter();
    if (input.wasJustPressed('KeyJ')) this.bulkSalvage((x) => x.item.mark === 'junk', 'junk');
    if (input.wasJustPressed('KeyC')) {
      this.bulkSalvage((x) => RARITY_RANK[x.item.rarity] <= RARITY_RANK[this.bulkThreshold], `${this.bulkThreshold} or below`);
    }
  }

  private navigate(left: boolean, right: boolean, up: boolean, down: boolean) {
    const stacked = !!this.ui?.stacked;
    const count = this.cellCount();
    if (this.zone === 'doll') {
      const n = DOLL_SLOTS.length;
      if (stacked) {
        if (left) this.dollSlot = (this.dollSlot - 1 + n) % n;
        if (right) this.dollSlot = (this.dollSlot + 1) % n;
        if (down) this.selectCell({ zone: 'bag', index: Math.min(this.dollSlot, count - 1) });
      } else {
        if (up) this.dollSlot = (this.dollSlot - 1 + n) % n;
        if (down) this.dollSlot = (this.dollSlot + 1) % n;
        if (right) this.selectCell({ zone: 'bag', index: Math.min(this.dollSlot * COLS, count - 1) });
      }
      return;
    }
    let idx = this.bagIndex;
    if (left) {
      if (idx % COLS === 0) {
        if (!stacked) {
          this.zone = 'doll';
          this.dollSlot = Math.min(Math.floor(idx / COLS), DOLL_SLOTS.length - 1);
          return;
        }
      } else idx--;
    }
    if (right && idx % COLS < COLS - 1 && idx + 1 < count) idx++;
    if (down && idx + COLS < count) idx += COLS;
    if (up) {
      if (idx >= COLS) idx -= COLS;
      else if (stacked) {
        this.zone = 'doll';
        this.dollSlot = Math.min(idx, DOLL_SLOTS.length - 1);
        return;
      }
    }
    this.selectCell({ zone: 'bag', index: idx });
  }

  // ---------------------------------------------------------------- render

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);
    if (!this.ui) this.ui = this.buildUi();
    const ui = this.ui;

    const input = this.game.input;
    const player = this.previous.player;
    const classId = player.classDef.id;
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const ptr = input.pointerIsMouse ? input.pointer : null;
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);
    const p = ui.panel;
    drawPanel(ctx, p.x, p.y, p.w, p.h);
    drawPanelTitle(ctx, 'Inventory', p.x + 20, p.y + 34);

    const tipCell = this.tipCell;
    const cur = this.currentCell();
    const isCur = (cell: Cell) =>
      cell.zone === cur.zone && (cell.zone === 'doll' ? cell.slot === (cur as { slot: number }).slot : cell.index === (cur as { index: number }).index);
    const isTip = (cell: Cell) =>
      !!tipCell && this.hoverActive && cell.zone === tipCell.zone && (cell.zone === 'doll' ? cell.slot === (tipCell as { slot: number }).slot : cell.index === (tipCell as { index: number }).index);

    // --- Paper doll
    if (ui.charRect) {
      const cr = ui.charRect;
      const tNow = performance.now() / 1000;
      if (player.classDef.id === 'paladin') {
        const idleAtlas = IsoPaladinAtlas.idle;
        const atlasReady = idleAtlas.image.complete && idleAtlas.image.naturalWidth > 0;
        const size = Math.min(cr.w, cr.h) * 0.96;
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(cr.x + cr.w / 2, cr.y + cr.h / 2 + size * 0.42, 28, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        const glowRgb =
          player.equippedItem.rarity === 'mythic'
            ? '215,125,255'
            : player.equippedItem.rarity === 'legendary'
              ? '255,195,90'
              : player.equippedWeaponTheme.glowRgb;
        if (glowRgb) {
          const pulse = 0.5 + 0.5 * Math.sin(tNow * 3.5);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const gx = cr.x + cr.w / 2;
          const gy = cr.y + cr.h / 2 + size * 0.4;
          const gr = 36 + pulse * 6;
          const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
          grad.addColorStop(0, `rgba(${glowRgb},${0.3 + pulse * 0.12})`);
          grad.addColorStop(1, `rgba(${glowRgb},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(gx, gy, gr, gr * 0.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        if (atlasReady) {
          const sheet = getGearedPaladinSheet(
            idleAtlas.image,
            player.isoPaladinLook,
            idleAtlas.frameW,
            idleAtlas.frameH,
            idleAtlas.mask,
          );
          const fIdx = Math.floor(tNow * 10) % idleAtlas.frames;
          const dx = Math.round(cr.x + cr.w / 2 - size / 2);
          const dy = Math.round(cr.y + cr.h / 2 - size / 2);
          // Show SE heroic 3/4 view (row 7) on the paper doll + live 3D Holdout weapon & helmet!
          ctx.drawImage(
            sheet,
            fIdx * idleAtlas.frameW,
            7 * idleAtlas.frameH,
            idleAtlas.frameW,
            idleAtlas.frameH,
            dx,
            dy,
            size,
            size,
          );
          drawPaladinGearLayer(
            ctx,
            IsoPaladinGearLayers.weapons[player.paladinWeaponLayerIndex],
            'idle',
            7,
            fIdx,
            dx,
            dy,
            size,
            size,
          );
          const helmIdx = player.paladinHelmetLayerIndex;
          if (helmIdx !== undefined) {
            drawPaladinGearLayer(
              ctx,
              IsoPaladinGearLayers.helmets[helmIdx],
              'idle',
              7,
              fIdx,
              dx,
              dy,
              size,
              size,
            );
          }
        } else {
          const palImg = getGearedPaladinFrame(
            IsoPaladin.idle[Math.floor(tNow / 0.18) % IsoPaladin.idle.length],
            player.isoPaladinLook,
          );
          const ready = palImg instanceof HTMLCanvasElement || (palImg.complete && palImg.naturalWidth > 0);
          if (ready) {
            ctx.drawImage(palImg, Math.round(cr.x + cr.w / 2 - size / 2), Math.round(cr.y + cr.h / 2 - size / 2), size, size);
          }
        }
      } else {
        const frame = heroFrame(player.heroFrames, 'idle', tNow);
        const scale = Math.max(1, Math.floor(Math.min(cr.w, cr.h) / frame.height));
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(cr.x + cr.w / 2, cr.y + cr.h / 2 + frame.height * scale * 0.5 - 2, 22, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          frame,
          Math.round(cr.x + cr.w / 2 - (frame.width * scale) / 2),
          Math.round(cr.y + cr.h / 2 - (frame.height * scale) / 2),
          frame.width * scale,
          frame.height * scale,
        );
        ctx.restore();
      }
    }
    DOLL_SLOTS.forEach((slot, i) => {
      const r = ui.dollRects[i];
      const entry = this.dollEntry(i);
      const cell: Cell = { zone: 'doll', slot: i };
      if (entry) {
        drawItemFrame(ctx, itemIcon(entry.item as IconSubject, classId), r.x, r.y, r.w, RARITY_COLOR[entry.item.rarity], isCur(cell), isTip(cell));
        this.drawMarks(ctx, r, entry, false, false);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeStyle = isCur(cell) ? '#ffe082' : 'rgba(255,255,255,0.25)';
        ctx.lineWidth = isCur(cell) ? 2 : 1.5;
        ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
        ctx.font = `10px ${FONT}`;
        ctx.fillStyle = '#6a5c82';
        ctx.textAlign = 'center';
        ctx.fillText(DOLL_SHORT[slot], r.x + r.w / 2, r.y + r.h / 2 + 3);
      }
    });

    // --- Stats (wide layout, as many lines as fit)
    if (!ui.stacked) {
      const stats = [
        `Level ${player.level}`,
        `Attack ${player.attackDamage}`,
        `Crit ${Math.round(player.critChance * 100)}%  Dmg +${Math.round((player.critMultiplier - 1) * 100)}%`,
        `Armor ${player.totalArmor} (${Math.round(player.damageReduction * 100)}% red.)`,
        `HP ${Math.round(player.health)} / ${player.maxHealth}`,
        `Move +${Math.round(player.moveSpeedBonus * 100)}%  Atk spd +${Math.round(player.attackSpeedBonus * 100)}%`,
        `Lifesteal ${Math.round(player.lifestealPercent * 100)}%  CDR ${Math.round(player.cooldownReduction * 100)}%`,
        `Talent pts ${player.talentPoints}`,
      ];
      ctx.font = `12px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f5e6c8';
      stats.forEach((line, i) => {
        const y = ui.statsTop + i * 17;
        if (y <= ui.statsBottom) ctx.fillText(line, ui.statsX, y);
      });
    }

    // --- Bag grid
    for (const r of ui.cells) {
      const cell: Cell = { zone: 'bag', index: r.index };
      const entry = this.entries[r.index];
      if (entry) {
        drawItemFrame(ctx, itemIcon(entry.item as IconSubject, classId), r.x, r.y, r.w, RARITY_COLOR[entry.item.rarity], isCur(cell), isTip(cell));
        this.drawMarks(ctx, r, entry, this.isUpgrade(entry), !!entry.item.isNew);
      } else {
        ctx.fillStyle = 'rgba(10,7,16,0.6)';
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeStyle = isCur(cell) ? '#ffe082' : 'rgba(255,255,255,0.1)';
        ctx.lineWidth = isCur(cell) ? 2 : 1;
        ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      }
    }
    if (ui.maxScroll > 0 && ui.cells.length > 0) {
      const last = ui.cells[ui.cells.length - 1];
      const first = ui.cells[0];
      const trackX = last.x + last.w + 3;
      const trackH = last.y + last.h - first.y;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(trackX, first.y, 3, trackH);
      const thumbH = Math.max(12, trackH * (ui.visibleRows / (ui.visibleRows + ui.maxScroll)));
      ctx.fillStyle = '#c9a84c';
      ctx.fillRect(trackX, first.y + (trackH - thumbH) * (this.bagScroll / ui.maxScroll), 3, thumbH);
    }

    // --- Materials, bag count, message
    const mx = ui.cells.length > 0 ? ui.cells[0].x : p.x + 20;
    drawContained(ctx, materialsPouchIcon(), mx - 2, ui.matY - 2, 22, 22);
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d8cbe8';
    const matText = `Scrap ${player.materials.scrap}   Essence ${player.materials.essence}   Core ${player.materials.core}`;
    ctx.fillText(matText, mx + 24, ui.matY + 13);
    const bagText = `Bag ${player.bagCount}/${BAG_LIMIT}`;
    ctx.fillStyle = player.bagCount >= BAG_LIMIT ? '#ff8a80' : '#a89bc2';
    ctx.textAlign = 'left';
    ctx.fillText(bagText, mx + 24 + ctx.measureText(matText).width + 16, ui.matY + 13);
    if (this.messageTimer > 0) {
      ctx.globalAlpha = Math.min(1, this.messageTimer);
      ctx.font = `bold 12px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(this.message, mx, ui.msgY + 6);
      ctx.globalAlpha = 1;
    }

    // --- Buttons
    for (const b of [ui.closeBtn, ...ui.buttons]) {
      const hot = !!ptr && inside(b, ptr.x, ptr.y);
      ctx.fillStyle = b.hot ? 'rgba(255,224,130,0.22)' : hot ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      ctx.globalAlpha = 1;
      ctx.font = BTN_FONT;
      ctx.fillStyle = b.color;
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 4);
    }

    // --- Hints
    ctx.font = BTN_FONT;
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ui.hintLines.forEach((line, i) => ctx.fillText(line, p.x + p.w / 2, ui.hintY + i * 13));

    this.renderTooltip(ctx, w, h);
  }

  private drawMarks(ctx: CanvasRenderingContext2D, r: Rect, entry: BagEntry, arrow: boolean, fresh: boolean) {
    const s = Math.max(6, Math.round(r.w * 0.22));
    ctx.save();
    if (entry.item.mark === 'junk') {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    if (arrow) {
      const ax = r.x + r.w - 3 - s;
      const ay = r.y + 3;
      ctx.beginPath();
      ctx.moveTo(ax + s / 2, ay);
      ctx.lineTo(ax + s, ay + s * 0.6);
      ctx.lineTo(ax + s * 0.72, ay + s * 0.6);
      ctx.lineTo(ax + s * 0.72, ay + s);
      ctx.lineTo(ax + s * 0.28, ay + s);
      ctx.lineTo(ax + s * 0.28, ay + s * 0.6);
      ctx.lineTo(ax, ay + s * 0.6);
      ctx.closePath();
      ctx.fillStyle = '#6fe08f';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    }
    if (fresh) {
      ctx.beginPath();
      ctx.arc(r.x + 6, r.y + 6, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#4fc3f7';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    }
    if (entry.item.mark === 'favorite') {
      const cx = r.x + r.w - s / 2 - 3;
      const cy = r.y + r.h - s / 2 - 3;
      const outer = s * 0.62;
      const inner = outer * 0.45;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? outer : inner;
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    } else if (entry.item.mark === 'junk') {
      ctx.font = `bold ${s + 3}px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff6b6b';
      ctx.fillText('J', r.x + r.w - 3, r.y + r.h - 3);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- tooltip

  private tipLines(ctx: CanvasRenderingContext2D, entry: BagEntry, counter: BagEntry | null, pw: number, isSelected: boolean, caption?: string): TipLine[] {
    const item = entry.item;
    const innerW = pw - TIP_PAD * 2;
    const lines: TipLine[] = [];
    const color = RARITY_COLOR[item.rarity];
    const mono = `12px ${FONT}`;

    if (caption) lines.push({ text: caption, font: `10px ${FONT}`, color: '#8a7a9a', h: 14 });
    ctx.font = `bold 14px ${FONT}`;
    for (const l of wrapText(ctx, item.name, innerW)) lines.push({ text: l, font: `bold 14px ${FONT}`, color, h: 18 });
    const slotName = entry.kind === 'weapon' ? 'Weapon' : ARMOR_SLOT_LABEL[entry.item.slot];
    lines.push({ text: `${cap(item.rarity)} ${slotName}${this.isEquipped(entry) ? ' - Equipped' : ''}`, font: `11px ${FONT}`, color: '#a89bc2', h: 15 });
    if (item.mark === 'favorite') lines.push({ text: 'Favorite - protected from salvage', font: `11px ${FONT}`, color: '#ffd54a', h: 15 });
    if (item.mark === 'junk') lines.push({ text: 'Junk - included in Salvage junk', font: `11px ${FONT}`, color: '#ff6b6b', h: 15 });

    const baseNow = entry.kind === 'weapon' ? entry.item.bonusDamage : entry.item.armorValue;
    const baseThen = counter ? (counter.kind === 'weapon' ? counter.item.bonusDamage : (counter.item as ArmorItem).armorValue) : 0;
    const baseText = entry.kind === 'weapon' ? (baseNow > 0 ? `+${baseNow} Damage` : 'Base weapon') : `${baseNow} Armor`;
    lines.push({ text: baseText, font: `bold 12px ${FONT}`, color: '#f5e6c8', h: 18, delta: counter ? baseNow - baseThen : undefined });
    if (!counter && !this.isEquipped(entry)) {
      lines.push({ text: 'Nothing equipped in this slot', font: `10px ${FONT}`, color: '#6fe08f', h: 14 });
    }
    lines.push({ text: '', font: mono, color: '#fff', h: 4 });

    item.affixes.forEach((a, i) => {
      const delta = counter ? a.value - affixTotal(counter.item.affixes, a.stat) : undefined;
      lines.push({
        text: affixLabel(a),
        font: mono,
        color: '#8be9a8',
        h: 17,
        delta,
        quality: affixRollQuality(a.stat, a.value, item.depth),
        marker: isSelected && this.cursor === i,
      });
    });
    if (counter) {
      for (const a of counter.item.affixes) {
        if (affixTotal(item.affixes, a.stat) === 0) {
          lines.push({ text: `Loses ${affixLabel(a)}`, font: `11px ${FONT}`, color: '#ff6b6b', h: 15 });
        }
      }
    }
    if (item.mythicEffect) {
      ctx.font = `12px ${FONT}`;
      const wrapped = wrapText(ctx, MYTHIC_EFFECT_LABEL[item.mythicEffect], innerW);
      wrapped.forEach((l, i) =>
        lines.push({ text: l, font: mono, color: RARITY_COLOR.mythic, h: 16, marker: i === 0 && isSelected && this.cursor === item.affixes.length }),
      );
    }
    if (counter && counter.item.mythicEffect && !item.mythicEffect) {
      lines.push({ text: 'Loses the Mythic proc', font: `11px ${FONT}`, color: '#ff6b6b', h: 15 });
    }
    lines.push({ text: '', font: mono, color: '#fff', h: 4 });
    lines.push({
      text: `Depth ${item.depth}  -  Crafted ${item.crafts}x${item.undo ? '  -  Undo ready' : ''}`,
      font: `10px ${FONT}`,
      color: '#8a7a9a',
      h: 14,
    });
    return lines;
  }

  private drawTipPanel(ctx: CanvasRenderingContext2D, lines: TipLine[], x: number, y: number, pw: number, borderColor: string) {
    const height = lines.reduce((s, l) => s + l.h, 0) + TIP_PAD * 2;
    ctx.fillStyle = 'rgba(14,10,24,0.97)';
    ctx.fillRect(x, y, pw, height);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, pw - 2, height - 2);
    let ly = y + TIP_PAD;
    const right = x + pw - TIP_PAD;
    for (const l of lines) {
      const base = ly + l.h - 4;
      ctx.font = l.font;
      ctx.textAlign = 'left';
      ctx.fillStyle = l.color;
      if (l.marker) {
        ctx.fillStyle = '#ffe082';
        ctx.fillText('>', x + 2, base);
        ctx.fillStyle = l.color;
      }
      ctx.fillText(l.text, x + TIP_PAD, base);
      ctx.textAlign = 'right';
      if (l.delta !== undefined && l.delta !== 0) {
        ctx.font = `bold 11px ${FONT}`;
        ctx.fillStyle = l.delta > 0 ? '#6fe08f' : '#ff6b6b';
        ctx.fillText(l.delta > 0 ? `+${l.delta}` : `${l.delta}`, right, base);
      }
      if (l.quality !== undefined) {
        const pct = Math.round(l.quality * 100);
        const barColor = l.quality >= 0.85 ? '#ffd54a' : l.quality >= 0.5 ? '#8be9a8' : '#8a8aa8';
        ctx.font = `10px ${FONT}`;
        ctx.fillStyle = barColor;
        ctx.fillText(`${pct}%`, right - 30, base);
        const bx = right - 30 - 32 - 26;
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(bx, base - 7, 26, 4);
        ctx.fillStyle = barColor;
        ctx.fillRect(bx, base - 7, Math.max(1, Math.round(26 * l.quality)), 4);
      }
      ly += l.h;
    }
    return height;
  }

  private renderTooltip(ctx: CanvasRenderingContext2D, w: number, h: number) {
    this.tipRect = null;
    const cell = this.tipCell;
    const anchor = cell ? this.cellRect(cell) : null;
    if (!cell || !anchor) return;
    const entry = this.entryOfCell(cell);
    const isSelected = isSameCell(cell, this.currentCell());
    const panels: Array<{ lines: TipLine[]; border: string }> = [];

    if (!entry) {
      const label = cell.zone === 'doll' ? `${DOLL_SHORT[DOLL_SLOTS[cell.slot]]} slot - empty` : 'Empty slot';
      panels.push({ lines: [{ text: label, font: `12px ${FONT}`, color: '#8a7a9a', h: 18 }], border: '#4a3f6b' });
    } else {
      const counter = this.isEquipped(entry) ? null : this.equippedCounterpart(entry);
      const dual = !!counter && w >= TIP_W * 2 + 24;
      const pw = dual ? TIP_W : Math.min(TIP_W, w - 16);
      panels.push({ lines: this.tipLines(ctx, entry, counter, pw, isSelected), border: RARITY_COLOR[entry.item.rarity] });
      if (dual && counter) {
        panels.push({ lines: this.tipLines(ctx, counter, null, pw, false, 'Currently equipped'), border: RARITY_COLOR[counter.item.rarity] });
      }
    }

    const emptyOnly = !entry;
    const pw = emptyOnly ? 170 : panels.length > 1 || w >= TIP_W + 16 ? TIP_W : w - 16;
    const gap = 6;
    const totalW = panels.length * pw + (panels.length - 1) * gap;
    const heights = panels.map((pn) => pn.lines.reduce((s, l) => s + l.h, 0) + TIP_PAD * 2);
    const maxH = Math.max(...heights);

    let x = anchor.x + anchor.w + 8;
    if (x + totalW > w - 4) x = anchor.x - 8 - totalW;
    x = Math.max(4, Math.min(x, w - 4 - totalW));
    const actionsTop = this.ui && this.ui.buttons.length > 0 ? Math.min(...this.ui.buttons.map((b) => b.y)) - 4 : h - 4;
    const limit = maxH <= actionsTop - 4 ? actionsTop : h - 4;
    let y = anchor.y;
    if (y + maxH > limit) y = limit - maxH;
    y = Math.max(4, y);

    panels.forEach((pn, i) => {
      this.drawTipPanel(ctx, pn.lines, x + i * (pw + gap), y, pw, pn.border);
    });
    this.tipRect = { x, y, w: totalW, h: maxH };
  }
}

function isSameCell(a: Cell, b: Cell): boolean {
  if (a.zone !== b.zone) return false;
  return a.zone === 'doll' ? a.slot === (b as { slot: number }).slot : a.index === (b as { index: number }).index;
}
