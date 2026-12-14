import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel } from '../core/UiPanel';
import { SFX, audioSettings } from '../core/Audio';
import { Ambience } from '../core/Ambience';
import { Music } from '../core/Music';

const PANEL_W = 380;
const PANEL_H = 250;
const SEG_H = 20;
const BAR_W = 200;
/** Arrow-key step, in percent. */
const KEY_STEP = 5;

interface Row {
  label: string;
  get: () => number;
  set: (v: number) => void;
}

export class PauseScene implements Scene {
  private selected = 0;
  /** Row being dragged with the mouse/finger, or -1. */
  private dragging = -1;
  private lastSfxPreview = 0;
  private rows: Row[] = [
    { label: 'Music', get: () => audioSettings.music, set: (v) => Music.setVolume(v) },
    {
      label: 'Effects',
      get: () => audioSettings.sfx,
      set: (v) => {
        SFX.setSfxVolume(v);
        // Audible feedback for the new level, throttled so dragging doesn't machine-gun it.
        const now = performance.now();
        if (now - this.lastSfxPreview > 120) {
          this.lastSfxPreview = now;
          SFX.pickup();
        }
      },
    },
  ];

  constructor(private game: Game, private previous: GameplayScene) {}

  enter() {
    Music.duck(true);
    Ambience.duck(true);
  }

  exit() {
    Music.duck(false);
    Ambience.duck(false);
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
        if (click.y < y - 8 || click.y > y + SEG_H + 8) return;
        if (click.x < lay.barX - 12 || click.x > lay.barX + BAR_W + 12) return;
        this.selected = i;
        this.dragging = i;
        row.set(this.valueAt(click.x, lay.barX));
      });
    }

    // Drag: follow the pointer while the button/finger stays down.
    if (this.dragging >= 0) {
      if (!input.pointerHeld || !input.pointer) this.dragging = -1;
      else {
        const row = this.rows[this.dragging];
        const v = this.valueAt(input.pointer.x, lay.barX);
        if (v !== row.get()) row.set(v);
      }
    }
  }

  /** Slider value (0..1, whole percents) under screen x; the ends snap to 0% / 100%. */
  private valueAt(x: number, barX: number): number {
    return Math.round(Math.min(1, Math.max(0, (x - barX) / BAR_W)) * 100) / 100;
  }

  private step(index: number, dir: number) {
    const row = this.rows[index];
    row.set(Math.min(100, Math.max(0, Math.round(row.get() * 100) + dir * KEY_STEP)) / 100);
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
      const pct = Math.round(row.get() * 100);
      const isSel = i === this.selected;
      ctx.textAlign = 'left';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillStyle = isSel ? '#ffe082' : '#d8cbe8';
      ctx.fillText(row.label, panelX + 24, y + 15);
      // Track, fill and a round handle.
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(barX, y + 6, BAR_W, SEG_H - 12);
      ctx.fillStyle = isSel ? '#e8c766' : '#b89a4a';
      ctx.fillRect(barX, y + 6, (BAR_W * pct) / 100, SEG_H - 12);
      ctx.beginPath();
      ctx.arc(barX + (BAR_W * pct) / 100, y + SEG_H / 2, isSel ? 9 : 8, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? '#ffe9a0' : '#d8c08a';
      ctx.fill();
      ctx.strokeStyle = '#2a1f14';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillStyle = '#d8cbe8';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText(`${pct}%`, panelX + PANEL_W - 14, y + 15);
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
    ctx.fillText('Click or drag the sliders (or arrows, 5% steps) - Esc / P / Space to resume', w / 2, panelY + PANEL_H - 10);
  }
}
