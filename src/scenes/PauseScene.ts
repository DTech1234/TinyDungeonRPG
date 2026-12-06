import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import type { GameplayScene } from './GameplayScene';
import { drawPanel } from '../core/UiPanel';

export class PauseScene implements Scene {
  constructor(private game: Game, private previous: GameplayScene) {}

  update() {
    if (this.game.input.wasPausePressed() || this.game.input.wasConfirmPressed()) {
      this.game.scenes.change(this.previous);
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    this.previous.render(ctx);

    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, w, h);

    const panelW = 360;
    const panelH = 150;
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    drawPanel(ctx, panelX, panelY, panelW, panelH);

    ctx.fillStyle = '#e8c766';
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText('Paused', w / 2, panelY + 60);

    ctx.fillStyle = '#d8cbe8';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Esc / P or Tap to Resume', w / 2, panelY + 100);
  }
}
