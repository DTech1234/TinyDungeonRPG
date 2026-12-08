import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { MenuScene } from './MenuScene';
import { drawPanel } from '../core/UiPanel';
import { Music } from '../core/Music';

export class GameOverScene implements Scene {
  constructor(private game: Game, private levelReached: number, private depthReached: number = 1) {}

  enter() {
    document.body.classList.remove('scene-gameplay');
    Music.stop(2);
  }

  update() {
    if (this.game.input.wasConfirmPressed()) {
      this.game.scenes.change(new MenuScene(this.game));
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3a1010');
    grad.addColorStop(1, '#0d0a0a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const panelW = 380;
    const panelH = 170;
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    drawPanel(ctx, panelX, panelY, panelW, panelH);

    ctx.fillStyle = '#e86a5c';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('You Fell...', w / 2, panelY + 56);

    ctx.fillStyle = '#f5e6c8';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(`Reached Level ${this.levelReached} - Depth ${this.depthReached}`, w / 2, panelY + 92);

    ctx.fillStyle = '#d8cbe8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('Press Space or Tap to Try Again', w / 2, panelY + 128);
  }
}
