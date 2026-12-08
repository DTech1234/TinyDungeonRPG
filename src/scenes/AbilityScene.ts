import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel, drawPanelTitle } from '../core/UiPanel';
import { drawSkillBadge } from '../core/Hud';
import { skillIcon } from '../core/Icons';
import type { AbilitySlot } from '../core/InputManager';
import { MAX_ABILITY_RANK } from '../entities/Classes';
import { SFX } from '../core/Audio';

const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

export class AbilityScene implements Scene {
  private selected = 0;

  constructor(private game: Game, private previous: GameplayScene) {
    // Drop clicks queued during gameplay so they can't spend a point the moment this opens.
    game.input.consumeUiClicks();
  }

  /** Screen rect of each ability card - shared by click hit-testing and drawing. */
  private layout() {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelW = Math.min(680, w - 40);
    const panelH = Math.min(420, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    const colW = panelW / 4;
    const cards = SLOTS.map((_, i) => ({ x: panelX + i * colW + 16, y: panelY + 58, w: colW - 32, h: 280 }));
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
    if (input.pointer && input.pointerIsMouse) {
      const hover = this.cardAt(input.pointer.x, input.pointer.y);
      if (hover >= 0) this.selected = hover;
    }
    for (const click of input.consumeUiClicks()) {
      const i = this.cardAt(click.x, click.y);
      if (i < 0) continue;
      this.selected = i;
      this.upgrade(i);
    }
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
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, w, h);

    const panelW = Math.min(680, w - 40);
    const panelH = Math.min(420, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;

    drawPanel(ctx, panelX, panelY, panelW, panelH);
    drawPanelTitle(
      ctx,
      `${player.classDef.name} Abilities - ${player.abilityPoints} point${player.abilityPoints === 1 ? '' : 's'} available`,
      panelX + 20,
      panelY + 34,
    );

    const colW = panelW / 4;
    SLOTS.forEach((slot, i) => {
      const colX = panelX + i * colW;
      const isSelected = i === this.selected;
      const def = player.classDef.abilities.find((a) => a.slot === slot)!;
      const rank = player.abilityRanks[slot];
      const locked = rank === 0;

      const boxX = colX + 16;
      const boxW = colW - 32;
      const iconSize = 56;
      const iconY = panelY + 70;

      ctx.fillStyle = isSelected ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(boxX, panelY + 58, boxW, 280);
      ctx.strokeStyle = isSelected ? '#ffe082' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.strokeRect(boxX, panelY + 58, boxW, 280);

      drawSkillBadge(ctx, skillIcon(player.classDef.id, slot), player.classDef.id, colX + colW / 2 - iconSize / 2, iconY, iconSize, locked);
      ctx.strokeStyle = '#c9a84c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(colX + colW / 2 - iconSize / 2 + 1, iconY + 1, iconSize - 2, iconSize - 2, iconSize * 0.22);
      ctx.stroke();

      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = '#f5e6c8';
      ctx.textAlign = 'center';
      ctx.fillText(slot, colX + colW / 2, iconY - 8);

      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = locked ? '#9a8fae' : '#fff';
      ctx.fillText(def.name, colX + colW / 2, iconY + iconSize + 22);

      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = '#a89bc2';
      wrapText(ctx, def.description, colX + colW / 2, iconY + iconSize + 40, boxW - 16, 14);

      // Rank pips
      const pipY = iconY + iconSize + 92;
      const pipSize = 14;
      const pipGap = 6;
      const totalPipW = MAX_ABILITY_RANK * pipSize + (MAX_ABILITY_RANK - 1) * pipGap;
      let pipX = colX + colW / 2 - totalPipW / 2;
      for (let r = 0; r < MAX_ABILITY_RANK; r++) {
        ctx.fillStyle = r < rank ? '#ffe082' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(pipX, pipY, pipSize, pipSize);
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.strokeRect(pipX, pipY, pipSize, pipSize);
        pipX += pipSize + pipGap;
      }

      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = locked ? '#e86a5c' : '#8be9a8';
      ctx.fillText(locked ? 'Locked' : `Rank ${rank} / ${MAX_ABILITY_RANK}`, colX + colW / 2, pipY + 30);

      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = '#766a88';
      ctx.fillText(`Cooldown ${def.cooldown}s`, colX + colW / 2, pipY + 46);

      if (player.canLevelAbility(slot)) {
        const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 250);
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = `rgba(255,224,130,${pulse})`;
        ctx.fillText(locked ? 'Click to unlock' : 'Click to upgrade', colX + colW / 2, pipY + 68);
      }
    });

    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Click an ability to spend a point - B/Esc: close',
      panelX + panelW / 2,
      panelY + panelH - 16,
    );
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, lineY);
      line = word;
      lineY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line, x, lineY);
}
