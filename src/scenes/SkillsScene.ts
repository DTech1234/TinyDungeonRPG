import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel } from '../core/UiPanel';
import { TALENT_BRANCH_MILESTONE_RANKS, type TalentBranch } from '../entities/Player';
import { SKILL_TREES, type SkillNodeId } from '../entities/SkillNodes';
import type { AbilitySlot } from '../core/InputManager';
import { drawSkillBadge } from '../core/Hud';
import { skillIcon } from '../core/Icons';
import { MAX_ABILITY_RANK, type StatRow } from '../entities/Classes';
import { wrapLines } from '../core/renderUtils';
import { SFX } from '../core/Audio';

const BRANCHES: { key: TalentBranch; label: string; color: string; nodes: string[]; tailLabel: string }[] = [
  {
    key: 'offense',
    label: 'Offense',
    color: '#e86a5c',
    nodes: ['Keen Edge\n+15% attack damage', 'Precision\n+8% crit chance', 'Swift Strikes\n+15% attack speed', 'Bloodlust\n+20% dmg, +10% lifesteal'],
    tailLabel: '+3% attack damage per point',
  },
  {
    key: 'defense',
    label: 'Defense',
    color: '#5c9ee8',
    nodes: ['Thick Skin\n+20 max HP', 'Iron Will\n+10% dmg reduction', 'Vitality\n+30 max HP', 'Unbreakable\n+15% reduction, +15 HP'],
    tailLabel: '+4 max HP per point',
  },
  {
    key: 'utility',
    label: 'Utility',
    color: '#6fd17c',
    nodes: ['Fleet Foot\n+15% move speed', 'Quick Recovery\n+20% cooldown reduction', 'Treasure Hunter\n+1 pickup radius', 'Adrenaline\n+20% atk speed, +15% move'],
    tailLabel: '+2% move speed per point',
  },
];

export type SkillsTab = 'abilities' | 'talents';
const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];
/** Row 0 is the ability card, then the ability's perks (perk 1, perk 2, keystone A, keystone B). */
const ROW_IDS: (SkillNodeId | null)[] = [null, 'n1', 'n2', 'a', 'b'];
const ABILITY_POINT_COLOR = '#8be9a8';
const TALENT_POINT_COLOR = '#ffd45e';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const inRect = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export class SkillsScene implements Scene {
  private tab: SkillsTab;
  private selectedBranch: TalentBranch = 'offense';
  private selCol = 0;
  private selRow = 0;
  /** Hover only changes the selection when the mouse moves, so a cursor resting on a box
   * can't override arrow-key selection every frame. */
  private lastPointer: { x: number; y: number } | null = null;

  constructor(private game: Game, private previous: GameplayScene, tab: SkillsTab) {
    this.tab = tab;
    // Drop clicks queued during gameplay so they can't spend a point the moment this opens.
    game.input.consumeUiClicks();
    game.input.consumeClick();
  }

  private layout() {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelW = Math.min(1200, w - 40);
    const panelH = Math.min(680, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    const tabs: Record<SkillsTab, Rect> = {
      abilities: { x: panelX + 20, y: panelY + 46, w: 150, h: 26 },
      talents: { x: panelX + 178, y: panelY + 46, w: 150, h: 26 },
    };
    return { w, h, panelW, panelH, panelX, panelY, tabs };
  }

  /** Abilities tab: the card rect on top of a column and the four perk boxes below it. */
  private column(index: number) {
    const { panelX, panelY, panelW, panelH } = this.layout();
    const colW = panelW / SLOTS.length;
    const x = panelX + index * colW + 10;
    const w = colW - 20;
    const top = panelY + 84;
    const bottom = panelY + panelH - 30;
    const nodeH = 56;
    const keyH = 94;
    const talH = 18 + nodeH * 2 + 4 + 18 + keyH;
    const talTop = bottom - talH;
    const halfW = (w - 6) / 2;
    return {
      card: { x, y: top, w, h: talTop - top - 4 } as Rect,
      keyLabelY: talTop + 18 + nodeH * 2 + 4 + 12,
      talLabelY: talTop + 11,
      nodes: {
        n1: { x, y: talTop + 18, w, h: nodeH },
        n2: { x, y: talTop + 18 + nodeH + 4, w, h: nodeH },
        a: { x, y: bottom - keyH, w: halfW, h: keyH },
        b: { x: x + halfW + 6, y: bottom - keyH, w: halfW, h: keyH },
      } as Record<SkillNodeId, Rect>,
    };
  }

  /** Talents tab: the column, node boxes and mastery box of one branch. */
  private branchRects(index: number) {
    const { panelX, panelY, panelW } = this.layout();
    const colW = panelW / BRANCHES.length;
    const colX = panelX + index * colW;
    const boxX = colX + 16;
    const boxW = colW - 32;
    const top = panelY + 130;
    return {
      colX,
      colW,
      nodes: Array.from({ length: TALENT_BRANCH_MILESTONE_RANKS }, (_, i): Rect => ({ x: boxX, y: top + i * 88, w: boxW, h: 72 })),
      tail: { x: boxX, y: top + TALENT_BRANCH_MILESTONE_RANKS * 88, w: boxW, h: 54 } as Rect,
    };
  }

  private hasTree(): boolean {
    return !!SKILL_TREES[this.previous.player.classDef.id];
  }

  /** Which (column, row) is under a point on the Abilities tab. */
  private skillHit(x: number, y: number): { col: number; row: number } | null {
    for (let col = 0; col < SLOTS.length; col++) {
      const c = this.column(col);
      if (this.hasTree()) {
        for (let row = 1; row < ROW_IDS.length; row++) {
          if (inRect(c.nodes[ROW_IDS[row]!], x, y)) return { col, row };
        }
      }
      if (inRect(c.card, x, y)) return { col, row: 0 };
    }
    return null;
  }

  private branchAt(x: number, y: number): number {
    const { panelX, panelY, panelW, panelH } = this.layout();
    if (y < panelY + 84 || y > panelY + panelH - 30) return -1;
    const i = Math.floor((x - panelX) / (panelW / BRANCHES.length));
    return i >= 0 && i < BRANCHES.length ? i : -1;
  }

  private upgradeAbility(col: number) {
    const player = this.previous.player;
    const slot = SLOTS[col];
    if (!player.canLevelAbility(slot)) return;
    player.levelAbility(slot);
    SFX.pickup();
  }

  private activate(col: number, row: number) {
    const id = ROW_IDS[row];
    if (id === null) this.upgradeAbility(col);
    else if (this.previous.player.spendSkillNode(SLOTS[col], id)) SFX.pickup();
  }

  private handleClick(x: number, y: number) {
    const player = this.previous.player;
    const { tabs } = this.layout();
    for (const t of ['abilities', 'talents'] as SkillsTab[]) {
      if (inRect(tabs[t], x, y)) {
        this.tab = t;
        return;
      }
    }
    if (this.tab === 'abilities') {
      const hit = this.skillHit(x, y);
      if (!hit) return;
      this.selCol = hit.col;
      this.selRow = hit.row;
      this.activate(hit.col, hit.row);
    } else {
      const col = this.branchAt(x, y);
      if (col < 0) return;
      this.selectedBranch = BRANCHES[col].key;
      const rects = this.branchRects(col);
      const rank = player.talentRanks[BRANCHES[col].key];
      const target = rank < TALENT_BRANCH_MILESTONE_RANKS ? rects.nodes[rank] : rects.tail;
      if (inRect(target, x, y)) player.spendTalent(BRANCHES[col].key);
    }
  }

  update() {
    const input = this.game.input;
    const player = this.previous.player;
    if (input.wasPausePressed()) {
      this.game.scenes.change(this.previous);
      return;
    }
    const wantsTab: SkillsTab | null = input.wasAbilityScreenTogglePressed() ? 'abilities' : input.wasTalentTogglePressed() ? 'talents' : null;
    if (wantsTab) {
      if (wantsTab === this.tab) {
        this.game.scenes.change(this.previous);
        return;
      }
      this.tab = wantsTab;
    }
    if (input.wasJustPressed('Tab')) this.tab = this.tab === 'abilities' ? 'talents' : 'abilities';

    const p = input.pointer;
    if (p && input.pointerIsMouse && (!this.lastPointer || p.x !== this.lastPointer.x || p.y !== this.lastPointer.y)) {
      if (this.tab === 'abilities') {
        const hit = this.skillHit(p.x, p.y);
        if (hit) {
          this.selCol = hit.col;
          this.selRow = hit.row;
        }
      } else {
        const hover = this.branchAt(p.x, p.y);
        if (hover >= 0) this.selectedBranch = BRANCHES[hover].key;
      }
    }
    this.lastPointer = p ? { x: p.x, y: p.y } : null;
    for (const click of input.consumeUiClicks()) {
      if (click.button === 0) this.handleClick(click.x, click.y);
    }
    // A click is also queued as a generic "confirm" (see InputManager.wasConfirmPressed) -
    // drop it, or every click would spend a second point.
    input.consumeClick();

    const dx = (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD') ? 1 : 0) - (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA') ? 1 : 0);
    if (this.tab === 'talents') {
      if (dx !== 0) {
        const idx = BRANCHES.findIndex((b) => b.key === this.selectedBranch);
        this.selectedBranch = BRANCHES[(idx + dx + BRANCHES.length) % BRANCHES.length].key;
      }
      if (input.wasConfirmPressed()) player.spendTalent(this.selectedBranch);
      return;
    }
    if (dx !== 0) this.selCol = (this.selCol + dx + SLOTS.length) % SLOTS.length;
    const maxRow = this.hasTree() ? ROW_IDS.length - 1 : 0;
    if (input.wasJustPressed('ArrowDown')) this.selRow = Math.min(maxRow, this.selRow + 1);
    if (input.wasJustPressed('ArrowUp')) this.selRow = Math.max(0, this.selRow - 1);
    this.selRow = Math.min(this.selRow, maxRow);
    if (input.wasConfirmPressed()) this.activate(this.selCol, this.selRow);
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);

    const player = this.previous.player;
    const { w, h, panelW, panelH, panelX, panelY, tabs } = this.layout();

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);
    drawPanel(ctx, panelX, panelY, panelW, panelH);

    ctx.textAlign = 'left';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = '#f5e6c8';
    ctx.fillText(`${player.classDef.name} - Skills`, panelX + 20, panelY + 34);

    const ap =
      player.abilityPoints === 0 && player.abilitySinkRemaining() === 0
        ? 'Abilities maxed'
        : `${player.abilityPoints} ability point${player.abilityPoints === 1 ? '' : 's'}`;
    const tp = `${player.talentPoints} talent point${player.talentPoints === 1 ? '' : 's'}`;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    const right = panelX + panelW - 20;
    ctx.fillStyle = TALENT_POINT_COLOR;
    ctx.fillText(tp, right, panelY + 32);
    const tpW = ctx.measureText(tp).width;
    ctx.fillStyle = '#8a7a9a';
    ctx.fillText(' · ', right - tpW, panelY + 32);
    const sepW = ctx.measureText(' · ').width;
    ctx.fillStyle = ABILITY_POINT_COLOR;
    ctx.fillText(ap, right - tpW - sepW, panelY + 32);

    for (const t of ['abilities', 'talents'] as SkillsTab[]) {
      const r = tabs[t];
      const active = this.tab === t;
      ctx.fillStyle = active ? 'rgba(232,199,102,0.22)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = active ? '#e8c766' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = active ? '#ffe9a0' : '#a89bc2';
      ctx.fillText(t === 'abilities' ? 'Abilities & Perks (B)' : 'Talents (T)', r.x + r.w / 2, r.y + 18);
    }

    if (this.tab === 'abilities') this.renderAbilities(ctx);
    else this.renderGeneral(ctx);

    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      this.tab === 'abilities'
        ? 'Click/Space: spend point - arrows: move - keystones swap free - Tab/T: Talents - B/Esc: close'
        : 'Click a node or A/D + Space: spend point - Tab/B: Abilities - T/Esc: close',
      panelX + panelW / 2,
      panelY + panelH - 12,
    );
  }

  private renderAbilities(ctx: CanvasRenderingContext2D) {
    const player = this.previous.player;
    const tree = SKILL_TREES[player.classDef.id];
    SLOTS.forEach((slot, i) => {
      const c = this.column(i);
      const card = c.card;
      const def = player.classDef.abilities.find((a) => a.slot === slot)!;
      const rank = player.abilityRanks[slot];
      const locked = rank === 0;
      const maxed = rank >= MAX_ABILITY_RANK;
      const cardSel = this.selCol === i && this.selRow === 0;
      const canLevel = player.canLevelAbility(slot);

      ctx.fillStyle = cardSel ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.strokeStyle = cardSel ? '#ffe082' : canLevel ? 'rgba(139,233,168,0.6)' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = cardSel ? 2 : 1;
      ctx.strokeRect(card.x, card.y, card.w, card.h);

      const iconSize = 40;
      const iconX = card.x + 8;
      const iconY = card.y + 8;
      drawSkillBadge(ctx, skillIcon(player.classDef.id, slot), player.classDef.id, iconX, iconY, iconSize, locked);
      ctx.strokeStyle = '#c9a84c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(iconX + 1, iconY + 1, iconSize - 2, iconSize - 2, iconSize * 0.22);
      ctx.stroke();

      const tx = iconX + iconSize + 10;
      ctx.textAlign = 'left';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = locked ? '#9a8fae' : '#fff';
      ctx.fillText(`${slot} - ${def.name}`, tx, iconY + 15);

      const pipSize = 10;
      let pipX = tx;
      for (let r = 0; r < MAX_ABILITY_RANK; r++) {
        ctx.fillStyle = r < rank ? '#ffe082' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(pipX, iconY + 22, pipSize, pipSize);
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.strokeRect(pipX, iconY + 22, pipSize, pipSize);
        pipX += pipSize + 4;
      }
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = locked ? '#e86a5c' : maxed ? '#ffe082' : ABILITY_POINT_COLOR;
      ctx.fillText(locked ? 'Locked' : maxed ? 'MAX' : `Rank ${rank}/${MAX_ABILITY_RANK}`, pipX + 4, iconY + 31);

      let y = iconY + iconSize + 14;
      const left = card.x + 10;
      const rightX = card.x + card.w - 10;
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = '#a89bc2';
      for (const line of wrapLines(ctx, def.description, card.w - 20)) {
        ctx.fillText(line, left, y);
        y += 12;
      }
      y += 6;

      const limit = card.y + card.h - 24;
      const cur = def.ranks && rank > 0 ? def.ranks[rank - 1] : null;
      const next = def.ranks && !maxed ? def.ranks[rank] : null;
      if (def.ranks) {
        const rows: { label: string; cur: string; next: string }[] = [
          { label: 'Cooldown', cur: cur ? formatStat('sec', cur.cooldown) : '-', next: next ? formatStat('sec', next.cooldown) : '' },
        ];
        for (const row of def.statRows ?? []) {
          const cv = cur?.stats[row.key] ?? 0;
          const nv = next?.stats[row.key] ?? 0;
          if (!cv && !nv) continue;
          rows.push({ label: row.label, cur: cv ? formatStat(row.fmt, cv) : '-', next: next ? (nv ? formatStat(row.fmt, nv) : '-') : '' });
        }
        for (const row of rows) {
          if (y > limit) break;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#a89bc2';
          ctx.fillText(row.label, left, y);
          ctx.textAlign = 'right';
          if (row.next) {
            ctx.fillStyle = row.next !== row.cur ? ABILITY_POINT_COLOR : '#c9c0d8';
            ctx.fillText(row.next, rightX, y);
            ctx.fillStyle = '#e8dfc8';
            ctx.fillText(`${row.cur} →`, rightX - ctx.measureText(row.next).width - 4, y);
          } else {
            ctx.fillStyle = '#e8dfc8';
            ctx.fillText(row.cur, rightX, y);
          }
          y += 13;
        }
        y += 4;

        ctx.textAlign = 'left';
        const perkLines: { text: string; color: string }[] = [];
        for (let r = 0; r < rank; r++) for (const perk of def.ranks[r].perks) perkLines.push({ text: `✓ ${perk}`, color: '#f0e8d8' });
        if (next) for (const perk of next.perks) perkLines.push({ text: `+ ${perk}`, color: ABILITY_POINT_COLOR });
        for (const perk of perkLines) {
          ctx.fillStyle = perk.color;
          for (const line of wrapLines(ctx, perk.text, card.w - 20)) {
            if (y > limit) break;
            ctx.fillText(line, left, y);
            y += 11;
          }
          y += 2;
        }
      } else {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#766a88';
        ctx.fillText(`Cooldown ${def.cooldown}s`, left, y);
      }

      ctx.textAlign = 'center';
      if (canLevel) {
        const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 250);
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = `rgba(255,224,130,${pulse})`;
        ctx.fillText(locked ? '+ Unlock' : '+ Upgrade', card.x + card.w / 2, card.y + card.h - 8);
      }

      if (!tree) return;
      ctx.textAlign = 'left';
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = '#c9a84c';
      ctx.fillText(`Perks ${player.skillNodeCount(slot)}/3`, card.x, c.talLabelY);
      ctx.fillText('Keystone - pick one, swap free', card.x, c.keyLabelY);

      ROW_IDS.forEach((id, row) => {
        if (id === null) return;
        const box = c.nodes[id];
        const node = tree[slot][id];
        const owned = player.hasNode(slot, id);
        const lock = player.skillNodeLock(slot, id);
        const canBuy = player.canSpendSkillNode(slot, id);
        const isKey = id === 'a' || id === 'b';
        const swap = isKey && canBuy && player.skillNodes[slot].key !== null;
        const sel = this.selCol === i && this.selRow === row;

        ctx.fillStyle = owned ? 'rgba(232,199,102,0.2)' : sel ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.strokeStyle = sel ? '#ffffff' : owned ? '#e8c766' : canBuy ? '#ffe082' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = sel ? 2.5 : owned || canBuy ? 2 : 1;
        ctx.strokeRect(box.x, box.y, box.w, box.h);

        ctx.textAlign = 'left';
        const pad = 6;
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillStyle = owned ? '#fff' : lock ? '#7d7392' : '#e8dfc8';
        ctx.fillText(isKey ? `${id === 'a' ? 'A' : 'B'}: ${node.name}` : node.name, box.x + pad, box.y + 14);

        const fs = isKey ? 9 : 10;
        const lh = isKey ? 10.5 : 11;
        ctx.font = `${fs}px system-ui, sans-serif`;
        ctx.fillStyle = owned ? '#d8cbe8' : lock ? '#6a6080' : '#b8aed0';
        wrapLines(ctx, node.desc, box.w - pad * 2).forEach((line, li) => ctx.fillText(line, box.x + pad, box.y + 27 + li * lh));

        ctx.font = `bold ${fs}px system-ui, sans-serif`;
        let status: string;
        if (owned) {
          ctx.fillStyle = '#e8c766';
          status = isKey ? 'ACTIVE' : 'TAKEN';
        } else if (lock) {
          ctx.fillStyle = '#e86a5c';
          status = lock;
        } else if (canBuy) {
          ctx.fillStyle = swap ? '#8be9a8' : ABILITY_POINT_COLOR;
          status = swap ? 'Click: swap (free)' : 'Click: 1 ability pt';
        } else {
          ctx.fillStyle = '#c9a84c';
          status = 'Cost: 1 ability pt';
        }
        const lines = wrapLines(ctx, status, box.w - pad * 2);
        lines.forEach((line, li) => ctx.fillText(line, box.x + pad, box.y + box.h - 6 - (lines.length - 1 - li) * lh));
      });
    });

    if (!tree) {
      const { panelX, panelW } = this.layout();
      const c = this.column(0);
      ctx.textAlign = 'center';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = '#a89bc2';
      ctx.fillText('Perks coming soon', panelX + panelW / 2, c.card.y + c.card.h + 24);
    }
  }

  private renderGeneral(ctx: CanvasRenderingContext2D) {
    const player = this.previous.player;
    BRANCHES.forEach((branch, colIndex) => {
      const rects = this.branchRects(colIndex);
      const { colX, colW } = rects;
      const isSelected = branch.key === this.selectedBranch;
      const rank = player.talentRanks[branch.key];

      ctx.textAlign = 'center';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = isSelected ? branch.color : '#f5e6c8';
      ctx.fillText(branch.label, colX + colW / 2, rects.nodes[0].y - 14);

      branch.nodes.forEach((text, nodeIndex) => {
        const box = rects.nodes[nodeIndex];
        const unlocked = rank > nodeIndex;
        const isNext = rank === nodeIndex;

        ctx.fillStyle = unlocked ? `${branch.color}33` : 'rgba(255,255,255,0.05)';
        ctx.fillRect(box.x, box.y, box.w, box.h);

        ctx.strokeStyle = isSelected && isNext && player.talentPoints > 0 ? '#ffe082' : unlocked ? branch.color : 'rgba(255,255,255,0.25)';
        ctx.lineWidth = isSelected && isNext ? 3 : 1.5;
        ctx.strokeRect(box.x, box.y, box.w, box.h);

        const lines = text.split('\n');
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = unlocked ? '#fff' : '#9a8fae';
        ctx.fillText(lines[0], box.x + box.w / 2, box.y + 26);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = unlocked ? '#d8cbe8' : '#766a88';
        ctx.fillText(lines[1], box.x + box.w / 2, box.y + 46);

        if (unlocked) {
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.fillStyle = branch.color;
          ctx.fillText('UNLOCKED', box.x + box.w / 2, box.y + 64);
        }
      });

      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 2;
      for (let i = 0; i < TALENT_BRANCH_MILESTONE_RANKS - 1; i++) {
        ctx.beginPath();
        ctx.moveTo(colX + colW / 2, rects.nodes[i].y + 72);
        ctx.lineTo(colX + colW / 2, rects.nodes[i + 1].y);
        ctx.stroke();
      }

      // Infinite sink: once all 4 milestones are unlocked, further points keep buying a
      // smaller version of the branch's bonus forever, so points never run out of a use.
      const bonusRanks = Math.max(0, rank - TALENT_BRANCH_MILESTONE_RANKS);
      const tail = rects.tail;
      const tailReady = isSelected && rank >= TALENT_BRANCH_MILESTONE_RANKS && player.talentPoints > 0;

      ctx.fillStyle = bonusRanks > 0 ? `${branch.color}22` : 'rgba(255,255,255,0.03)';
      ctx.fillRect(tail.x, tail.y, tail.w, tail.h);
      ctx.strokeStyle = tailReady ? '#ffe082' : bonusRanks > 0 ? branch.color : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = tailReady ? 3 : 1.5;
      ctx.strokeRect(tail.x, tail.y, tail.w, tail.h);

      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillStyle = bonusRanks > 0 ? '#fff' : '#9a8fae';
      ctx.fillText(`Mastery x${bonusRanks}`, tail.x + tail.w / 2, tail.y + 22);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = bonusRanks > 0 ? '#d8cbe8' : '#766a88';
      ctx.fillText(branch.tailLabel, tail.x + tail.w / 2, tail.y + 40);
    });
  }
}

function formatStat(fmt: StatRow['fmt'], v: number): string {
  const n = Math.round(v * 100) / 100;
  switch (fmt) {
    case 'pct':
      return `${Math.round(v * 100)}%`;
    case 'sec':
      return `${n}s`;
    default:
      return `${n}`;
  }
}
