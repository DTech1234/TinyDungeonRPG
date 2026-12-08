import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { CreatorScene, sessionAppearanceFor } from './CreatorScene';
import { getHeroFrames, heroFrame } from '../core/HeroRenderer';
import { ICON_ATTRIBUTION } from '../core/Icons';
import { Music, MUSIC_ATTRIBUTION } from '../core/Music';
import { CLASSES, type ClassId } from '../entities/Classes';

const CLASS_ORDER: ClassId[] = ['paladin', 'mage', 'archer'];
/** Classes that can be played right now. Mage/Archer are shown but locked until their
 * ability ranks, skill talents and VFX reach the Paladin's level. */
const AVAILABLE_CLASSES = new Set<ClassId>(['paladin']);
const CARD_W = 150;
const CARD_H = 190;
const CARD_GAP = 24;

export class MenuScene implements Scene {
  private selected = 0;
  /** "Coming soon" toast shown after clicking a locked class (seconds left). */
  private lockedNotice = 0;
  private lockedNoticeClass: ClassId | null = null;

  constructor(private game: Game) {
    game.input.consumeUiClicks();
  }

  private cardRect(i: number) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const totalW = CLASS_ORDER.length * CARD_W + (CLASS_ORDER.length - 1) * CARD_GAP;
    return { x: w / 2 - totalW / 2 + i * (CARD_W + CARD_GAP), y: h / 2 - 150, w: CARD_W, h: CARD_H };
  }

  /** Moves the selection to the next playable class in the given direction. */
  private step(dir: number) {
    for (let n = 1; n <= CLASS_ORDER.length; n++) {
      const i = (this.selected + dir * n + CLASS_ORDER.length * n) % CLASS_ORDER.length;
      if (AVAILABLE_CLASSES.has(CLASS_ORDER[i])) {
        this.selected = i;
        return;
      }
    }
  }

  enter() {
    document.body.classList.remove('scene-gameplay');
    Music.play('menu');
  }

  update(dt: number) {
    const input = this.game.input;
    this.lockedNotice = Math.max(0, this.lockedNotice - dt);
    // Clicking a locked class card shows a notice instead of starting (and must not fall
    // through to the generic "tap anywhere to start" confirm below).
    for (const click of input.consumeUiClicks()) {
      const i = CLASS_ORDER.findIndex((_, idx) => {
        const r = this.cardRect(idx);
        return click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h;
      });
      if (i >= 0 && !AVAILABLE_CLASSES.has(CLASS_ORDER[i])) {
        this.lockedNotice = 2.5;
        this.lockedNoticeClass = CLASS_ORDER[i];
        input.consumeClick();
      } else if (i >= 0) {
        this.selected = i;
      }
    }
    if (input.wasJustPressed('ArrowLeft')) this.step(-1);
    if (input.wasJustPressed('ArrowRight')) this.step(1);
    if (input.wasConfirmPressed() && AVAILABLE_CLASSES.has(CLASS_ORDER[this.selected])) {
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
    const cardW = CARD_W;
    const cardH = CARD_H;
    const cardY = this.cardRect(0).y;

    CLASS_ORDER.forEach((id, i) => {
      const def = CLASSES[id];
      const isSelected = i === this.selected;
      const locked = !AVAILABLE_CLASSES.has(id);
      const cardX = this.cardRect(i).x;
      ctx.save();
      if (locked) ctx.globalAlpha = 0.45;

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
      if (locked) ctx.filter = 'grayscale(1)';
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
      ctx.restore();

      if (locked) {
        // Banner across the card so it reads at a glance.
        const by = cardY + 90; // covers the class name line
        ctx.fillStyle = 'rgba(20,14,30,0.9)';
        ctx.fillRect(cardX, by, cardW, 28);
        ctx.strokeStyle = '#c9a84c';
        ctx.lineWidth = 1;
        ctx.strokeRect(cardX + 0.5, by + 0.5, cardW - 1, 27);
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillStyle = '#e8c766';
        ctx.textAlign = 'center';
        ctx.fillText('COMING SOON', cardX + cardW / 2, by + 19);
      }
    });

    if (this.lockedNotice > 0 && this.lockedNoticeClass) {
      ctx.globalAlpha = Math.min(1, this.lockedNotice / 0.4);
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = '#ffcf6b';
      ctx.textAlign = 'center';
      ctx.fillText(
        `The ${CLASSES[this.lockedNoticeClass].name} will be released soon - play the Paladin for now!`,
        w / 2,
        cardY - 18,
      );
      ctx.globalAlpha = 1;
    }

    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = '#c9b8e0';
    ctx.fillText('Space or Tap to Create your Paladin', w / 2, cardY + cardH + 40);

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
