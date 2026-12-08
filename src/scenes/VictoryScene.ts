import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { MenuScene } from './MenuScene';
import { drawPanel } from '../core/UiPanel';
import { Music } from '../core/Music';
import { SFX } from '../core/Audio';

/** First playtester to take on all 50 floors - credited on the end screen. */
const SPECIAL_THANKS = 'Tristezinha Sofia';

/** Seconds before Space/tap can leave, so a held attack key doesn't skip the screen. */
const INPUT_DELAY = 2.5;

interface Spark {
  x: number;
  y: number;
  speed: number;
  size: number;
  phase: number;
}

/** End screen after defeating the floor-50 boss - the end of the first dungeon. */
export class VictoryScene implements Scene {
  private t = 0;
  private sparks: Spark[] = [];

  constructor(
    private game: Game,
    private level: number,
    private className: string,
  ) {
    // Drain clicks/keys from the fight so they don't skip the screen instantly.
    game.input.consumeUiClicks();
    game.input.consumeClick();
    for (let i = 0; i < 70; i++) {
      this.sparks.push({ x: Math.random(), y: Math.random(), speed: 0.02 + Math.random() * 0.05, size: 1 + Math.random() * 2.5, phase: Math.random() * Math.PI * 2 });
    }
  }

  enter() {
    document.body.classList.remove('scene-gameplay');
    Music.play('menu');
    SFX.levelUp();
  }

  update(dt: number) {
    this.t += dt;
    for (const s of this.sparks) {
      s.y -= s.speed * dt;
      if (s.y < -0.02) {
        s.y = 1.02;
        s.x = Math.random();
      }
    }
    const input = this.game.input;
    if (this.t < INPUT_DELAY) {
      input.consumeUiClicks();
      input.consumeClick();
      return;
    }
    if (input.wasConfirmPressed()) this.game.scenes.change(new MenuScene(this.game));
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const fade = Math.min(1, this.t / 1.2);

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2a1f08');
    grad.addColorStop(0.55, '#140d1e');
    grad.addColorStop(1, '#07050c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Rising golden embers.
    for (const s of this.sparks) {
      const a = (0.35 + 0.35 * Math.sin(this.t * 3 + s.phase)) * fade;
      ctx.fillStyle = `rgba(255,214,120,${a})`;
      ctx.fillRect(s.x * w, s.y * h, s.size, s.size);
    }

    ctx.globalAlpha = fade;
    const panelW = Math.min(560, w - 32);
    const panelH = 330;
    const panelX = (w - panelW) / 2;
    const panelY = Math.max(16, (h - panelH) / 2);
    drawPanel(ctx, panelX, panelY, panelW, panelH);
    const cx = w / 2;
    ctx.textAlign = 'center';

    const pulse = 0.85 + 0.15 * Math.sin(this.t * 2.2);
    ctx.shadowColor = 'rgba(255,200,80,0.8)';
    ctx.shadowBlur = 18 * pulse;
    ctx.fillStyle = '#ffd66b';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText('DUNGEON CONQUERED', cx, panelY + 58);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#f5e6c8';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('The guardian of floor 50 has fallen.', cx, panelY + 92);
    ctx.fillStyle = '#c9b8e0';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(`${this.className} - Level ${this.level} - 50 floors cleared`, cx, panelY + 118);

    // Divider.
    ctx.strokeStyle = 'rgba(232,199,102,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(panelX + 60, panelY + 142);
    ctx.lineTo(panelX + panelW - 60, panelY + 142);
    ctx.stroke();

    ctx.fillStyle = '#e8c766';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('SPECIAL THANKS', cx, panelY + 176);
    ctx.shadowColor = 'rgba(255,170,220,0.7)';
    ctx.shadowBlur = 14 * pulse;
    ctx.fillStyle = '#ffc4e6';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(SPECIAL_THANKS, cx, panelY + 216);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#d8cbe8';
    ctx.font = 'italic 14px system-ui, sans-serif';
    ctx.fillText('for braving the depths and testing every one of the 50 floors.', cx, panelY + 246);
    ctx.fillText('Thank you for playing Tiny Dungeon RPG!', cx, panelY + 268);

    if (this.t >= INPUT_DELAY) {
      ctx.fillStyle = `rgba(216,203,232,${0.6 + 0.4 * Math.sin(this.t * 4)})`;
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('Press Space or Tap to return to the menu', cx, panelY + panelH - 20);
    }
    ctx.globalAlpha = 1;
  }
}
