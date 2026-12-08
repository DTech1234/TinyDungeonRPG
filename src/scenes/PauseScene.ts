import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel } from '../core/UiPanel';
import { SFX, audioSettings } from '../core/Audio';
import { Music } from '../core/Music';

const PANEL_W = 380;
const PANEL_H = 250;
const SEG_W = 20;
const SEG_GAP = 4;
const SEG_H = 20;
const BAR_W = 10 * SEG_W + 9 * SEG_GAP;

interface Row {
  label: string;
  get: () => number;
  set: (v: number) => void;
}

export class PauseScene implements Scene {
  private selected = 0;
  private rows: Row[] = [
    { label: 'Music', get: () => audioSettings.music, set: (v) => Music.setVolume(v) },
    {
      label: 'Effects',
      get: () => audioSettings.sfx,
      set: (v) => {
        SFX.setSfxVolume(v);
        SFX.pickup(); // audible feedback for the new level
      },
    },
  ];

  constructor(private game: Game, private previous: GameplayScene) {}

  enter() {
    Music.duck(true);
  }

  exit() {
    Music.duck(false);
  }

  private layout() {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelX = (w - PANEL_W) / 2;
    const panelY = (h - PANEL_H) / 2;
    const barX = panelX + 120;
    const rowY = (i: number) => panelY + 100 + i * 44;
    const resume = { x: panelX + PANEL_W / 2 - 70, y: panelY + PANEL_H - 56, w: 140, h: 34 };
    return { w, h, panelX, panelY, barX, rowY, resume };
  }

  update() {
    const input = this.game.input;
    const lay = this.layout();

    // Not wasConfirmPressed(): it treats any canvas tap as confirm, which would resume on slider clicks.
    const confirm = input.wasJustPressed('Space') || input.wasJustPressed('Enter');
    input.consumeAttackPressed();
    if (input.wasPausePressed() || confirm) {
      this.game.scenes.change(this.previous);
      return;
    }
    input.consumeClick();

    if (input.wasJustPressed('ArrowUp')) this.selected = (this.selected + this.rows.length - 1) % this.rows.length;
    if (input.wasJustPressed('ArrowDown')) this.selected = (this.selected + 1) % this.rows.length;
    const dir = (input.wasJustPressed('ArrowRight') ? 1 : 0) - (input.wasJustPressed('ArrowLeft') ? 1 : 0);
    if (dir !== 0) this.step(this.selected, dir);

    for (const click of input.consumeUiClicks()) {
      if (click.button !== 0) continue;
      const r = lay.resume;
      if (click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h) {
        this.game.scenes.change(this.previous);
        return;
      }
      this.rows.forEach((row, i) => {
        const y = lay.rowY(i);
        if (click.y < y - 4 || click.y > y + SEG_H + 4) return;
        // The first segment doubles as the "0%" click target when already at 10%.
        const seg = Math.floor((click.x - lay.barX) / (SEG_W + SEG_GAP));
        if (click.x < lay.barX - 6 || click.x > lay.barX + BAR_W + 6 || seg < -1 || seg > 9) return;
        this.selected = i;
        const target = Math.min(10, Math.max(0, seg + 1)) / 10;
        row.set(target === row.get() && target === 0.1 ? 0 : target);
      });
    }
  }

  private step(index: number, dir: number) {
    const row = this.rows[index];
    row.set(Math.min(10, Math.max(0, Math.round(row.get() * 10) + dir)) / 10);
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);
    const { w, h, panelX, panelY, barX, rowY, resume } = this.layout();

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, w, h);
    drawPanel(ctx, panelX, panelY, PANEL_W, PANEL_H);

    ctx.fillStyle = '#e8c766';
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText('Paused', w / 2, panelY + 50);

    this.rows.forEach((row, i) => {
      const y = rowY(i);
      const level = Math.round(row.get() * 10);
      const isSel = i === this.selected;
      ctx.textAlign = 'left';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillStyle = isSel ? '#ffe082' : '#d8cbe8';
      ctx.fillText(row.label, panelX + 24, y + 15);
      for (let s = 0; s < 10; s++) {
        ctx.fillStyle = s < level ? (isSel ? '#e8c766' : '#b89a4a') : 'rgba(255,255,255,0.12)';
        ctx.fillRect(barX + s * (SEG_W + SEG_GAP), y, SEG_W, SEG_H);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#d8cbe8';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText(`${level * 10}%`, panelX + PANEL_W - 14, y + 15);
    });

    ctx.fillStyle = 'rgba(232,199,102,0.15)';
    ctx.fillRect(resume.x, resume.y, resume.w, resume.h);
    ctx.strokeStyle = '#e8c766';
    ctx.lineWidth = 1;
    ctx.strokeRect(resume.x, resume.y, resume.w, resume.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5e6c8';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('Resume', resume.x + resume.w / 2, resume.y + 22);

    ctx.fillStyle = '#8a7a9a';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Up/Down + Left/Right or click to adjust - Esc / P / Space to resume', w / 2, panelY + PANEL_H - 10);
  }
}
