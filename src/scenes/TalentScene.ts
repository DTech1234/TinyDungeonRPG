import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel, drawPanelTitle } from '../core/UiPanel';
import { TALENT_BRANCH_MILESTONE_RANKS, type TalentBranch } from '../entities/Player';
import { SKILL_TREES, type SkillNodeId } from '../entities/SkillNodes';
import type { AbilitySlot } from '../core/InputManager';
import { drawSkillBadge } from '../core/Hud';
import { skillIcon } from '../core/Icons';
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

type Tab = 'general' | 'skills';
const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];
/** Vertical space the tab bar adds above the original column layout. */
const TAB_OFFSET = 36;
const SKILL_NODE_ORDER: SkillNodeId[] = ['n1', 'n2', 'a', 'b'];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const inRect = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export class TalentScene implements Scene {
  private selectedBranch: TalentBranch = 'offense';
  private selectedSlot = 0;
  private tab: Tab = 'general';
  /** Hover only changes the selection when the mouse moves (see AbilityScene). */
  private lastPointer: { x: number; y: number } | null = null;

  constructor(private game: Game, private previous: GameplayScene) {
    // Drop clicks queued during gameplay so they can't spend a point the moment this opens.
    game.input.consumeUiClicks();
    game.input.consumeClick();
  }

  private layout() {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelW = Math.min(780, w - 40);
    const panelH = Math.min(600, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    const tabs: Record<Tab, Rect> = {
      general: { x: panelX + 20, y: panelY + 48, w: 130, h: 26 },
      skills: { x: panelX + 158, y: panelY + 48, w: 130, h: 26 },
    };
    return { w, h, panelW, panelH, panelX, panelY, tabs };
  }

  /** General tab: the column, node boxes and mastery box of one branch. */
  private branchRects(index: number) {
    const { panelX, panelY, panelW } = this.layout();
    const colW = panelW / BRANCHES.length;
    const colX = panelX + index * colW;
    const boxX = colX + 16;
    const boxW = colW - 32;
    const top = panelY + 100 + TAB_OFFSET;
    return {
      colX,
      colW,
      nodes: Array.from({ length: TALENT_BRANCH_MILESTONE_RANKS }, (_, i): Rect => ({ x: boxX, y: top + i * 88, w: boxW, h: 72 })),
      tail: { x: boxX, y: top + TALENT_BRANCH_MILESTONE_RANKS * 88, w: boxW, h: 54 } as Rect,
    };
  }

  /** Skills tab: header and the four node boxes of one ability column. */
  private skillRects(index: number) {
    const { panelX, panelY, panelW } = this.layout();
    const colW = panelW / SLOTS.length;
    const colX = panelX + index * colW;
    const boxX = colX + 10;
    const boxW = colW - 20;
    const sy = panelY + 48 + TAB_OFFSET;
    return {
      colX,
      colW,
      cx: colX + colW / 2,
      sy,
      keyLabelY: sy + 260,
      nodes: {
        n1: { x: boxX, y: sy + 78, w: boxW, h: 78 },
        n2: { x: boxX, y: sy + 164, w: boxW, h: 78 },
        a: { x: boxX, y: sy + 268, w: boxW, h: 88 },
        b: { x: boxX, y: sy + 364, w: boxW, h: 88 },
      } as Record<SkillNodeId, Rect>,
    };
  }

  private columnAt(x: number, y: number): number {
    const { panelX, panelY, panelW, panelH } = this.layout();
    if (y < panelY + 80 || y > panelY + panelH - 30) return -1;
    const count = this.tab === 'general' ? BRANCHES.length : SLOTS.length;
    const i = Math.floor((x - panelX) / (panelW / count));
    return i >= 0 && i < count ? i : -1;
  }

  private selectColumn(i: number) {
    if (this.tab === 'general') this.selectedBranch = BRANCHES[i].key;
    else this.selectedSlot = i;
  }

  private handleClick(x: number, y: number) {
    const player = this.previous.player;
    const { tabs } = this.layout();
    for (const t of ['general', 'skills'] as Tab[]) {
      if (inRect(tabs[t], x, y)) {
        this.tab = t;
        return;
      }
    }
    const col = this.columnAt(x, y);
    if (col < 0) return;
    this.selectColumn(col);
    if (this.tab === 'general') {
      const rects = this.branchRects(col);
      const rank = player.talentRanks[BRANCHES[col].key];
      const target = rank < TALENT_BRANCH_MILESTONE_RANKS ? rects.nodes[rank] : rects.tail;
      if (inRect(target, x, y)) player.spendTalent(BRANCHES[col].key);
    } else {
      const rects = this.skillRects(col);
      for (const id of SKILL_NODE_ORDER) {
        if (inRect(rects.nodes[id], x, y)) {
          if (player.spendSkillNode(SLOTS[col], id)) SFX.pickup();
          return;
        }
      }
    }
  }

  update() {
    const input = this.game.input;
    const player = this.previous.player;
    if (input.wasTalentTogglePressed() || input.wasPausePressed()) {
      this.game.scenes.change(this.previous);
      return;
    }
    if (input.wasJustPressed('Tab')) this.tab = this.tab === 'general' ? 'skills' : 'general';

    const p = input.pointer;
    if (p && input.pointerIsMouse && (!this.lastPointer || p.x !== this.lastPointer.x || p.y !== this.lastPointer.y)) {
      const hover = this.columnAt(p.x, p.y);
      if (hover >= 0) this.selectColumn(hover);
    }
    this.lastPointer = p ? { x: p.x, y: p.y } : null;
    for (const click of input.consumeUiClicks()) {
      if (click.button === 0) this.handleClick(click.x, click.y);
    }
    // Taps are handled above; clear the generic pending click so it can't also count as a confirm.
    input.consumeClick();

    const dir = (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD') ? 1 : 0) - (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA') ? 1 : 0);
    if (this.tab === 'general') {
      if (dir !== 0) {
        const idx = BRANCHES.findIndex((b) => b.key === this.selectedBranch);
        this.selectedBranch = BRANCHES[(idx + dir + BRANCHES.length) % BRANCHES.length].key;
      }
      if (input.wasConfirmPressed()) player.spendTalent(this.selectedBranch);
    } else {
      if (dir !== 0) this.selectedSlot = (this.selectedSlot + dir + SLOTS.length) % SLOTS.length;
      const slot = SLOTS[this.selectedSlot];
      if (input.wasJustPressed('Digit1')) player.spendSkillNode(slot, 'a');
      if (input.wasJustPressed('Digit2')) player.spendSkillNode(slot, 'b');
      if (input.wasConfirmPressed()) {
        for (const id of ['n1', 'n2', 'a'] as SkillNodeId[]) {
          if (!player.hasNode(slot, id) && player.canSpendSkillNode(slot, id)) {
            player.spendSkillNode(slot, id);
            break;
          }
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);

    const player = this.previous.player;
    const { w, h, panelW, panelH, panelX, panelY, tabs } = this.layout();

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);

    drawPanel(ctx, panelX, panelY, panelW, panelH);
    drawPanelTitle(ctx, `Talents - ${player.talentPoints} point${player.talentPoints === 1 ? '' : 's'} available`, panelX + 20, panelY + 34);

    for (const t of ['general', 'skills'] as Tab[]) {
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
      ctx.fillText(t === 'general' ? 'General' : 'Skills', r.x + r.w / 2, r.y + 18);
    }

    if (this.tab === 'general') this.renderGeneral(ctx);
    else this.renderSkills(ctx);

    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      this.tab === 'general'
        ? 'Click a node or A/D + Space: spend point - Tab: Skills tab - T/Esc: close'
        : 'Click a node (or Space; 1/2 = keystone) - keystones swap free - Tab: General - T/Esc: close',
      panelX + panelW / 2,
      panelY + panelH - 14,
    );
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
      ctx.fillText(branch.label, colX + colW / 2, rects.nodes[0].y - 30);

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

      // connecting line between nodes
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

  private renderSkills(ctx: CanvasRenderingContext2D) {
    const player = this.previous.player;
    const tree = SKILL_TREES[player.classDef.id];
    const { panelX, panelY, panelW } = this.layout();
    if (!tree) {
      ctx.textAlign = 'center';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillStyle = '#a89bc2';
      ctx.fillText(`Skill talents for the ${player.classDef.name} are coming soon.`, panelX + panelW / 2, panelY + 200);
      return;
    }
    SLOTS.forEach((slot, i) => {
      const rects = this.skillRects(i);
      const def = player.classDef.abilities.find((a) => a.slot === slot)!;
      const rank = player.abilityRanks[slot];
      const isSelected = i === this.selectedSlot;
      const iconSize = 36;

      drawSkillBadge(ctx, skillIcon(player.classDef.id, slot), player.classDef.id, rects.cx - iconSize / 2, rects.sy, iconSize, rank === 0);
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = isSelected ? '#ffe9a0' : '#f5e6c8';
      ctx.fillText(`${slot} - ${def.name}`, rects.cx, rects.sy + 54);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = rank === 0 ? '#e86a5c' : '#8be9a8';
      ctx.fillText(rank === 0 ? 'Ability locked' : `Rank ${rank}/3 - ${player.skillNodeCount(slot)}/3 talents`, rects.cx, rects.sy + 69);

      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = '#c9a84c';
      ctx.fillText('Keystone - pick one, swap free', rects.cx, rects.keyLabelY);

      for (const id of SKILL_NODE_ORDER) {
        const box = rects.nodes[id];
        const node = tree[slot][id];
        const owned = player.hasNode(slot, id);
        const lock = player.skillNodeLock(slot, id);
        const canBuy = player.canSpendSkillNode(slot, id);
        const isKey = id === 'a' || id === 'b';
        const swap = isKey && canBuy && player.skillNodes[slot].key !== null;

        ctx.fillStyle = owned ? 'rgba(232,199,102,0.2)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.strokeStyle = owned ? '#e8c766' : canBuy ? '#ffe082' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = owned || canBuy ? 2 : 1;
        ctx.strokeRect(box.x, box.y, box.w, box.h);

        ctx.textAlign = 'center';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = owned ? '#fff' : lock ? '#7d7392' : '#e8dfc8';
        ctx.fillText(isKey ? `${id === 'a' ? '1' : '2'}. ${node.name}` : node.name, box.x + box.w / 2, box.y + 17);
        ctx.font = '10px system-ui, sans-serif';
        ctx.fillStyle = owned ? '#d8cbe8' : lock ? '#6a6080' : '#b8aed0';
        wrapLines(ctx, node.desc, box.w - 12).forEach((line, li) => ctx.fillText(line, box.x + box.w / 2, box.y + 32 + li * 12));

        ctx.font = 'bold 10px system-ui, sans-serif';
        if (owned) {
          ctx.fillStyle = '#e8c766';
          ctx.fillText(isKey ? 'ACTIVE' : 'TAKEN', box.x + box.w / 2, box.y + box.h - 7);
        } else if (lock) {
          ctx.fillStyle = '#e86a5c';
          ctx.fillText(lock, box.x + box.w / 2, box.y + box.h - 7);
        } else if (canBuy) {
          ctx.fillStyle = '#8be9a8';
          ctx.fillText(swap ? 'Click to swap (free)' : 'Click: spend 1 point', box.x + box.w / 2, box.y + box.h - 7);
        } else {
          ctx.fillStyle = '#c9a84c';
          ctx.fillText('Needs a talent point', box.x + box.w / 2, box.y + box.h - 7);
        }
      }
    });
  }
}
