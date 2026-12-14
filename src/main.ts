import './style.css';
import { Game } from './core/Game';
import { MenuScene } from './scenes/MenuScene';
import { spritesReady } from './core/Sprites';
import { iconsReady } from './core/Icons';
import { heroFramesReady } from './core/HeroRenderer';
import { isoSpritesReady } from './core/IsoSprites';
import { SFX } from './core/Audio';
import { Ambience } from './core/Ambience';
import { Music } from './core/Music';

// Browsers block audio until a real user gesture - unlock on the first one, whichever comes first.
const unlockAudio = () => {
  SFX.unlock();
  Ambience.onUnlock();
  Music.onUnlock();
};
window.addEventListener('keydown', unlockAudio, { once: true });
window.addEventListener('pointerdown', unlockAudio, { once: true });

const canvasEl = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvasEl) throw new Error('Could not find #game-canvas in the page.');
const canvas: HTMLCanvasElement = canvasEl;

const game = new Game(canvas);
// Dev-only handle for automated testing (stripped from production builds).
if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
game.ctx.imageSmoothingEnabled = true;
game.ctx.imageSmoothingQuality = 'high';

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  game.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.ctx.imageSmoothingEnabled = true;
  game.ctx.imageSmoothingQuality = 'high';
}

window.addEventListener('resize', resize);
resize();

game.ctx.fillStyle = '#0d0a14';
game.ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);

Promise.all([spritesReady(), iconsReady(), heroFramesReady(), isoSpritesReady()]).then(() => {
  game.scenes.change(new MenuScene(game));

  let lastTime = performance.now();
  function loop(now: number) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    game.scenes.update(dt);
    game.scenes.render(game.ctx);
    game.input.endFrame();

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
});
