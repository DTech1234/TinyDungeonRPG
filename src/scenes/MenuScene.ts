import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { CreatorScene, sessionAppearanceFor } from './CreatorScene';
import { getHeroFrames, heroFrame } from '../core/HeroRenderer';
import { ICON_ATTRIBUTION } from '../core/Icons';
import { Music, MUSIC_ATTRIBUTION } from '../core/Music';
import { CLASSES, type ClassId } from '../entities/Classes';

const CLASS_ORDER: ClassId[] = ['paladin', 'mage', 'archer'];

export class MenuScene implements Scene {
  private selected = 0;

  constructor(private game: Game) {}

  enter() {
    document.body.classList.remove('scene-gameplay');
    Music.play('menu');
  }

  update() {
    const input = this.game.input;
    if (input.wasJustPressed('ArrowLeft')) {
      this.selected = (this.selected - 1 + CLASS_ORDER.length) % CLASS_ORDER.length;
    }
    if (input.wasJustPressed('ArrowRight')) {
      this.selected = (this.selected + 1) % CLASS_ORDER.length;
    }
    if (input.wasConfirmPressed()) {
      this.game.scenes.change(new CreatorScene(this.game, CLASS_ORDER[this.selected]));
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#231a38');
    grad.addColorStop(1, '#0d0a14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText('Tiny Dungeon RPG', w / 2 + 2, h / 2 - 198);
    ctx.fillStyle = '#e8c766';
    ctx.fillText('Tiny Dungeon RPG', w / 2, h / 2 - 200);

    // --- Class selection row ---
    const cardW = 150;
    const cardH = 190;
    const cardGap = 24;
    const totalW = CLASS_ORDER.length * cardW + (CLASS_ORDER.length - 1) * cardGap;
    const startX = w / 2 - totalW / 2;
    const cardY = h / 2 - 150;

    CLASS_ORDER.forEach((id, i) => {
      const def = CLASSES[id];
      const isSelected = i === this.selected;
      const cardX = startX + i * (cardW + cardGap);

      ctx.fillStyle = isSelected ? 'rgba(232,199,102,0.12)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(cardX, cardY, cardW, cardH);
      ctx.strokeStyle = isSelected ? '#e8c766' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = isSelected ? 3 : 1;
      ctx.strokeRect(cardX, cardY, cardW, cardH);

      const iconBox = 64;
      const heroImg = heroFrame(getHeroFrames(sessionAppearanceFor(id), {}), 'idle', performance.now() / 1000);
      const heroScale = Math.max(1, Math.floor(iconBox / heroImg.height));
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        heroImg,
        Math.round(cardX + cardW / 2 - (heroImg.width * heroScale) / 2),
        Math.round(cardY + 16 + (iconBox - heroImg.height * heroScale) / 2),
        heroImg.width * heroScale,
        heroImg.height * heroScale,
      );
      ctx.restore();

      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = isSelected ? '#ffe082' : '#d8cbe8';
      ctx.fillText(def.name, cardX + cardW / 2, cardY + 108);

      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = '#8a7a9a';
      def.abilities.forEach((ability, ai) => {
        ctx.fillText(`${ability.slot}: ${ability.name}`, cardX + cardW / 2, cardY + 128 + ai * 16);
      });
    });

    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = '#c9b8e0';
    ctx.fillText('Left/Right: choose class - Space or Tap to Create your Hero', w / 2, cardY + cardH + 40);

    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#7a6d94';
    ctx.fillText('A procedurally-generated dungeon awaits', w / 2, cardY + cardH + 68);

    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(168,155,194,0.6)';
    const lines = wrapLines(ctx, `${ICON_ATTRIBUTION} ${MUSIC_ATTRIBUTION}`,Math.min(w - 32, 560));
    const lineH = 13;
    lines.forEach((line, i) => ctx.fillText(line, w / 2, h - 14 - (lines.length - 1 - i) * lineH));
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}
