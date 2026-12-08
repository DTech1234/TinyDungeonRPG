import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel, drawPanelTitle } from '../core/UiPanel';
import { drawSkillBadge } from '../core/Hud';
import { skillIcon } from '../core/Icons';
import type { AbilitySlot } from '../core/InputManager';
import { MAX_ABILITY_RANK, type StatRow } from '../entities/Classes';
import { SKILL_TREES } from '../entities/SkillNodes';
import { wrapLines } from '../core/renderUtils';
import { SFX } from '../core/Audio';

const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

export class AbilityScene implements Scene {
  private selected = 0;
  /** Pointer position last frame - hover only changes the selection when the mouse actually
   * moves, so a cursor resting on a card can't override arrow-key selection every frame. */
  private lastPointer: { x: number; y: number } | null = null;

  constructor(private game: Game, private previous: GameplayScene) {
    // Drop clicks queued during gameplay so they can't spend a point the moment this opens.
    game.input.consumeUiClicks();
  }

  /** Screen rect of each ability card - shared by click hit-testing and drawing. */
  private layout() {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelW = Math.min(860, w - 40);
    const panelH = Math.min(600, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    const colW = panelW / 4;
    const cards = SLOTS.map((_, i) => ({ x: panelX + i * colW + 12, y: panelY + 52, w: colW - 24, h: panelH - 52 - 40 }));
    return { w, h, panelW, panelH, panelX, panelY, colW, cards };
  }

  private cardAt(x: number, y: number): number {
    return this.layout().cards.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  }

  private upgrade(i: number) {
    const player = this.previous.player;
    const slot = SLOTS[i];
    if (!player.canLevelAbility(slot)) return;
    player.levelAbility(slot);
    SFX.pickup();
  }

  update() {
    const input = this.game.input;
    if (input.wasAbilityScreenTogglePressed() || input.wasPausePressed()) {
      this.game.scenes.change(this.previous);
      return;
    }
    // Mouse/touch: hovering a card selects it, clicking/tapping it spends a point.
    const p = input.pointer;
    if (p && input.pointerIsMouse && (!this.lastPointer || p.x !== this.lastPointer.x || p.y !== this.lastPointer.y)) {
      const hover = this.cardAt(p.x, p.y);
      if (hover >= 0) this.selected = hover;
    }
    this.lastPointer = p ? { x: p.x, y: p.y } : null;
    for (const click of input.consumeUiClicks()) {
      const i = this.cardAt(click.x, click.y);
      if (i < 0) continue;
      this.selected = i;
      this.upgrade(i);
    }
    // A click is also queued as a generic "confirm" (see InputManager.wasConfirmPressed) -
    // drop it, or every click would spend a second point on the same card.
    input.consumeClick();
    if (input.wasJustPressed('ArrowLeft')) {
      this.selected = (this.selected - 1 + SLOTS.length) % SLOTS.length;
    }
    if (input.wasJustPressed('ArrowRight')) {
      this.selected = (this.selected + 1) % SLOTS.length;
    }
    if (input.wasConfirmPressed()) this.upgrade(this.selected);
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);

    const player = this.previous.player;
    const { w, h, panelW, panelH, panelX, panelY, colW, cards } = this.layout();

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);

    drawPanel(ctx, panelX, panelY, panelW, panelH);
    drawPanelTitle(
      ctx,
      `${player.classDef.name} Abilities - ${player.abilityPoints} point${player.abilityPoints === 1 ? '' : 's'} available`,
      panelX + 20,
      panelY + 34,
    );

    const hasSkillTree = !!SKILL_TREES[player.classDef.id];
    SLOTS.forEach((slot, i) => {
      const colX = panelX + i * colW;
      const card = cards[i];
      const cx = card.x + card.w / 2;
      const isSelected = i === this.selected;
      const def = player.classDef.abilities.find((a) => a.slot === slot)!;
      const rank = player.abilityRanks[slot];
      const locked = rank === 0;
      const maxed = rank >= MAX_ABILITY_RANK;

      const iconSize = 44;
      const iconY = card.y + 22;

      ctx.fillStyle = isSelected ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.strokeStyle = isSelected ? '#ffe082' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.strokeRect(card.x, card.y, card.w, card.h);

      drawSkillBadge(ctx, skillIcon(player.classDef.id, slot), player.classDef.id, cx - iconSize / 2, iconY, iconSize, locked);
      ctx.strokeStyle = '#c9a84c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - iconSize / 2 + 1, iconY + 1, iconSize - 2, iconSize - 2, iconSize * 0.22);
      ctx.stroke();

      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = '#f5e6c8';
      ctx.textAlign = 'center';
      ctx.fillText(slot, cx, iconY - 7);

      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = locked ? '#9a8fae' : '#fff';
      ctx.fillText(def.name, cx, iconY + iconSize + 18);

      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = '#a89bc2';
      const descLines = wrapLines(ctx, def.description, card.w - 16);
      descLines.forEach((line, li) => ctx.fillText(line, cx, iconY + iconSize + 34 + li * 12));

      // Rank pips
      const pipY = iconY + iconSize + 34 + Math.max(2, descLines.length) * 12 + 6;
      const pipSize = 12;
      const pipGap = 6;
      const totalPipW = MAX_ABILITY_RANK * pipSize + (MAX_ABILITY_RANK - 1) * pipGap;
      let pipX = cx - totalPipW / 2;
      for (let r = 0; r < MAX_ABILITY_RANK; r++) {
        ctx.fillStyle = r < rank ? '#ffe082' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(pipX, pipY, pipSize, pipSize);
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.strokeRect(pipX, pipY, pipSize, pipSize);
        pipX += pipSize + pipGap;
      }

      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = locked ? '#e86a5c' : maxed ? '#ffe082' : '#8be9a8';
      ctx.fillText(locked ? 'Locked' : maxed ? `Rank ${rank} / ${MAX_ABILITY_RANK} - MAX` : `Rank ${rank} / ${MAX_ABILITY_RANK}`, cx, pipY + 28);

      // Stat table: current rank -> next rank (next in green).
      let y = pipY + 50;
      const left = card.x + 10;
      const right = card.x + card.w - 10;
      const cur = def.ranks && rank > 0 ? def.ranks[rank - 1] : null;
      const next = def.ranks && !maxed ? def.ranks[rank] : null;
      ctx.font = '10px system-ui, sans-serif';
      if (def.ranks) {
        const rows: { label: string; cur: string; next: string }[] = [
          {
            label: 'Cooldown',
            cur: cur ? formatStat('sec', cur.cooldown) : '-',
            next: next ? formatStat('sec', next.cooldown) : '',
          },
        ];
        for (const row of def.statRows ?? []) {
          const cv = cur?.stats[row.key] ?? 0;
          const nv = next?.stats[row.key] ?? 0;
          if (!cv && !nv) continue;
          rows.push({ label: row.label, cur: cv ? formatStat(row.fmt, cv) : '-', next: next ? (nv ? formatStat(row.fmt, nv) : '-') : '' });
        }
        for (const row of rows) {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#a89bc2';
          ctx.fillText(row.label, left, y);
          ctx.textAlign = 'right';
          if (row.next) {
            const changed = row.next !== row.cur;
            ctx.fillStyle = changed ? '#8be9a8' : '#c9c0d8';
            ctx.fillText(row.next, right, y);
            ctx.fillStyle = '#e8dfc8';
            ctx.fillText(`${row.cur} →`, right - ctx.measureText(row.next).width - 4, y);
          } else {
            ctx.fillStyle = '#e8dfc8';
            ctx.fillText(row.cur, right, y);
          }
          y += 14;
        }
        y += 6;

        // Perk lines: gained ones in white with a check, next rank's in green with a plus.
        ctx.textAlign = 'left';
        const perkLines: { text: string; color: string }[] = [];
        for (let r = 0; r < rank; r++) for (const perk of def.ranks[r].perks) perkLines.push({ text: `\u2713 ${perk}`, color: '#f0e8d8' });
        if (next) for (const perk of next.perks) perkLines.push({ text: `+ ${perk}`, color: '#8be9a8' });
        for (const perk of perkLines) {
          ctx.fillStyle = perk.color;
          for (const line of wrapLines(ctx, perk.text, card.w - 20)) {
            ctx.fillText(line, left, y);
            y += 12;
          }
          y += 2;
        }
      } else {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#766a88';
        ctx.fillText(`Cooldown ${def.cooldown}s`, cx, y);
      }

      ctx.textAlign = 'center';
      if (hasSkillTree) {
        ctx.font = '10px system-ui, sans-serif';
        ctx.fillStyle = '#c9a84c';
        ctx.fillText(`Skill talents: ${player.skillNodeCount(slot)}/3 (T)`, cx, card.y + card.h - 30);
      }
      if (player.canLevelAbility(slot)) {
        const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 250);
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = `rgba(255,224,130,${pulse})`;
        ctx.fillText(locked ? 'Click to unlock' : 'Click to upgrade', cx, card.y + card.h - 11);
      }
    });

    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Click an ability to spend a point - T: talents - B/Esc: close',
      panelX + panelW / 2,
      panelY + panelH - 16,
    );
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
