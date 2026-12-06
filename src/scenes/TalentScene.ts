import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel, drawPanelTitle } from '../core/UiPanel';
import { TALENT_BRANCH_MILESTONE_RANKS, type TalentBranch } from '../entities/Player';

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

export class TalentScene implements Scene {
  private selectedBranch: TalentBranch = 'offense';

  constructor(private game: Game, private previous: GameplayScene) {}

  update() {
    const input = this.game.input;
    if (input.wasTalentTogglePressed() || input.wasPausePressed()) {
      this.game.scenes.change(this.previous);
      return;
    }
    if (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA')) {
      const idx = BRANCHES.findIndex((b) => b.key === this.selectedBranch);
      this.selectedBranch = BRANCHES[(idx - 1 + BRANCHES.length) % BRANCHES.length].key;
    }
    if (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD')) {
      const idx = BRANCHES.findIndex((b) => b.key === this.selectedBranch);
      this.selectedBranch = BRANCHES[(idx + 1) % BRANCHES.length].key;
    }
    if (input.wasConfirmPressed()) {
      this.previous.player.spendTalent(this.selectedBranch);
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
    const panelH = Math.min(560, h - 40);
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;

    drawPanel(ctx, panelX, panelY, panelW, panelH);
    drawPanelTitle(ctx, `Talents - ${player.talentPoints} point${player.talentPoints === 1 ? '' : 's'} available`, panelX + 20, panelY + 34);

    const colW = panelW / 3;
    BRANCHES.forEach((branch, colIndex) => {
      const colX = panelX + colIndex * colW;
      const isSelected = branch.key === this.selectedBranch;
      const rank = player.talentRanks[branch.key];

      ctx.textAlign = 'center';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = isSelected ? branch.color : '#f5e6c8';
      ctx.fillText(branch.label, colX + colW / 2, panelY + 70);

      branch.nodes.forEach((text, nodeIndex) => {
        const nodeY = panelY + 100 + nodeIndex * 88;
        const unlocked = rank > nodeIndex;
        const isNext = rank === nodeIndex;
        const boxX = colX + 16;
        const boxW = colW - 32;
        const boxH = 72;

        ctx.fillStyle = unlocked ? `${branch.color}33` : 'rgba(255,255,255,0.05)';
        ctx.fillRect(boxX, nodeY, boxW, boxH);

        ctx.strokeStyle = isSelected && isNext && player.talentPoints > 0 ? '#ffe082' : unlocked ? branch.color : 'rgba(255,255,255,0.25)';
        ctx.lineWidth = isSelected && isNext ? 3 : 1.5;
        ctx.strokeRect(boxX, nodeY, boxW, boxH);

        const lines = text.split('\n');
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = unlocked ? '#fff' : '#9a8fae';
        ctx.fillText(lines[0], boxX + boxW / 2, nodeY + 26);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = unlocked ? '#d8cbe8' : '#766a88';
        ctx.fillText(lines[1], boxX + boxW / 2, nodeY + 46);

        if (unlocked) {
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.fillStyle = branch.color;
          ctx.fillText('UNLOCKED', boxX + boxW / 2, nodeY + 64);
        }
      });

      // connecting line between nodes
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 2;
      for (let i = 0; i < TALENT_BRANCH_MILESTONE_RANKS - 1; i++) {
        const y1 = panelY + 100 + i * 88 + 72;
        const y2 = panelY + 100 + (i + 1) * 88;
        ctx.beginPath();
        ctx.moveTo(colX + colW / 2, y1);
        ctx.lineTo(colX + colW / 2, y2);
        ctx.stroke();
      }

      // Infinite sink: once all 4 milestones are unlocked, further points keep buying a
      // smaller version of the branch's bonus forever, so points never run out of a use.
      const bonusRanks = Math.max(0, rank - TALENT_BRANCH_MILESTONE_RANKS);
      const tailY = panelY + 100 + TALENT_BRANCH_MILESTONE_RANKS * 88;
      const tailBoxX = colX + 16;
      const tailBoxW = colW - 32;
      const tailReady = isSelected && rank >= TALENT_BRANCH_MILESTONE_RANKS && player.talentPoints > 0;

      ctx.fillStyle = bonusRanks > 0 ? `${branch.color}22` : 'rgba(255,255,255,0.03)';
      ctx.fillRect(tailBoxX, tailY, tailBoxW, 54);
      ctx.strokeStyle = tailReady ? '#ffe082' : bonusRanks > 0 ? branch.color : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = tailReady ? 3 : 1.5;
      ctx.strokeRect(tailBoxX, tailY, tailBoxW, 54);

      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillStyle = bonusRanks > 0 ? '#fff' : '#9a8fae';
      ctx.fillText(`Mastery x${bonusRanks}`, tailBoxX + tailBoxW / 2, tailY + 22);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = bonusRanks > 0 ? '#d8cbe8' : '#766a88';
      ctx.fillText(branch.tailLabel, tailBoxX + tailBoxW / 2, tailY + 40);
    });

    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.textAlign = 'center';
    ctx.fillText(
      'A/D or Arrows: choose branch - Space/Enter/Tap: spend point - T/Esc: close',
      panelX + panelW / 2,
      panelY + panelH - 14,
    );
  }
}
