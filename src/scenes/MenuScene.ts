import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { CreatorScene, sessionAppearanceFor } from './CreatorScene';
import { getHeroFrames, heroFrame } from '../core/HeroRenderer';
import {
  drawPaladinGearLayer,
  IsoPaladin,
  IsoPaladinAtlas,
  IsoPaladinGearLayers,
  IsoUi,
} from '../core/IsoSprites';
import { SFX, audioSettings } from '../core/Audio';
import { Ambience } from '../core/Ambience';
import { Music } from '../core/Music';
import { getMinimapDefaultVisible, setMinimapDefaultVisible } from '../core/Minimap';
import { CLASSES, type ClassId } from '../entities/Classes';

type MenuMode = 'title' | 'heroes' | 'options' | 'controls';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

const CLASS_ORDER: ClassId[] = ['paladin', 'mage', 'archer'];
const AVAILABLE_CLASSES = new Set<ClassId>(['paladin']);
const CARD_W = 158;
const CARD_H = 204;
const CARD_GAP = 24;

const TITLE_ACTIONS: { id: 'play' | 'options' | 'controls'; label: string }[] = [
  { id: 'play', label: 'New Adventure' },
  { id: 'options', label: 'Options' },
  { id: 'controls', label: 'Controls & Guide' },
];

const CONTROLS_LIST: [string, string][] = [
  ['W A S D / Arrows', 'Move in 2:1 isometric world'],
  ['Left Click / Space', 'Move or melee attack'],
  ['Q / W / E / R', 'Cast class abilities'],
  ['I or Bag Icon', 'Inventory, 5-slot gear & crafting'],
  ['B or T', 'Ability ranks & talent tree'],
  ['M / N', 'Full isometric map / toggle radar'],
  ['Esc or P', 'Pause & audio mixer'],
];

interface MenuMote {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
}

export class MenuScene implements Scene {
  private mode: MenuMode = 'title';
  private titleIndex = 0;
  private selectedClass = 0;
  private optIndex = 0;
  private draggingSlider = -1;
  private lastSfxPreview = 0;
  private lockedNotice = 0;
  private lockedNoticeClass: ClassId | null = null;
  private motes: MenuMote[];

  constructor(private game: Game, initialMode: MenuMode = 'title') {
    this.mode = initialMode;
    game.input.consumeUiClicks();
    this.motes = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 137.5) % 100) / 100,
      y: ((i * 71.3) % 100) / 100,
      r: 1.4 + (i % 4) * 0.7,
      vy: 0.015 + (i % 5) * 0.006,
      phase: i * 1.1,
    }));
  }

  enter() {
    document.body.classList.remove('scene-gameplay');
    Ambience.stop(0.8);
    Music.play('menu');
  }

  private titleButtonRects(w: number, h: number): { id: (typeof TITLE_ACTIONS)[number]['id']; label: string; rect: Rect }[] {
    const bw = Math.min(264, w - 48);
    const bh = 42;
    const gap = 12;
    const startY = Math.max(228, h / 2 - 22);
    return TITLE_ACTIONS.map((a, i) => ({
      ...a,
      rect: { x: w / 2 - bw / 2, y: startY + i * (bh + gap), w: bw, h: bh },
    }));
  }

  private heroCardRect(i: number): Rect {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const totalW = CLASS_ORDER.length * CARD_W + (CLASS_ORDER.length - 1) * CARD_GAP;
    return { x: w / 2 - totalW / 2 + i * (CARD_W + CARD_GAP), y: h / 2 - 110, w: CARD_W, h: CARD_H };
  }

  private modalRect(w: number, h: number, mw = 440, mh = 310): Rect {
    const rw = Math.min(mw, w - 28);
    const rh = Math.min(mh, h - 36);
    return { x: (w - rw) / 2, y: (h - rh) / 2, w: rw, h: rh };
  }

  private optionSliderMetrics(modal: Rect) {
    const barW = Math.max(140, modal.w - 196);
    const barX = modal.x + 132;
    const rowY = (i: number) => modal.y + 84 + i * 52;
    return { barX, barW, rowY };
  }

  private stepClass(dir: number) {
    for (let n = 1; n <= CLASS_ORDER.length; n++) {
      const i = (this.selectedClass + dir * n + CLASS_ORDER.length * n) % CLASS_ORDER.length;
      if (AVAILABLE_CLASSES.has(CLASS_ORDER[i])) {
        this.selectedClass = i;
        return;
      }
    }
  }

  private previewSfx() {
    const now = performance.now();
    if (now - this.lastSfxPreview > 120) {
      this.lastSfxPreview = now;
      SFX.uiClick();
    }
  }

  private activateTitleAction(id: (typeof TITLE_ACTIONS)[number]['id']) {
    SFX.uiClick();
    if (id === 'play') this.mode = 'heroes';
    else if (id === 'options') {
      this.mode = 'options';
      this.optIndex = 0;
    } else this.mode = 'controls';
  }

  update(dt: number) {
    const input = this.game.input;
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    this.lockedNotice = Math.max(0, this.lockedNotice - dt);
    for (const m of this.motes) {
      m.y -= m.vy * dt;
      if (m.y < -0.04) m.y = 1.04;
    }

    input.consumeAttackPressed();
    const clicks = input.consumeUiClicks();
    input.consumeClick();

    if (this.mode === 'title') {
      if (input.wasJustPressed('ArrowUp') || input.wasJustPressed('KeyW')) {
        this.titleIndex = (this.titleIndex + TITLE_ACTIONS.length - 1) % TITLE_ACTIONS.length;
      }
      if (input.wasJustPressed('ArrowDown') || input.wasJustPressed('KeyS')) {
        this.titleIndex = (this.titleIndex + 1) % TITLE_ACTIONS.length;
      }
      if (input.wasJustPressed('Enter') || input.wasJustPressed('Space')) {
        this.activateTitleAction(TITLE_ACTIONS[this.titleIndex].id);
        return;
      }
      const btns = this.titleButtonRects(w, h);
      for (const c of clicks) {
        if (c.button !== 0) continue;
        const hit = btns.find((b) => inside(b.rect, c.x, c.y));
        if (hit) {
          this.titleIndex = btns.indexOf(hit);
          this.activateTitleAction(hit.id);
          return;
        }
      }
      return;
    }

    if (this.mode === 'heroes') {
      if (input.wasJustPressed('Escape')) {
        this.mode = 'title';
        return;
      }
      if (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA')) this.stepClass(-1);
      if (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD')) this.stepClass(1);
      if (input.wasJustPressed('Enter') || input.wasJustPressed('Space')) {
        if (AVAILABLE_CLASSES.has(CLASS_ORDER[this.selectedClass])) {
          this.game.scenes.change(new CreatorScene(this.game, CLASS_ORDER[this.selectedClass]));
          return;
        }
      }
      const cardY = this.heroCardRect(0).y;
      const startBtn: Rect = { x: w / 2 - 140, y: cardY + CARD_H + 22, w: 280, h: 40 };
      const backBtn: Rect = { x: w / 2 - 80, y: cardY + CARD_H + 74, w: 160, h: 32 };
      for (const c of clicks) {
        if (c.button !== 0) continue;
        if (inside(backBtn, c.x, c.y)) {
          this.mode = 'title';
          return;
        }
        if (inside(startBtn, c.x, c.y) && AVAILABLE_CLASSES.has(CLASS_ORDER[this.selectedClass])) {
          this.game.scenes.change(new CreatorScene(this.game, CLASS_ORDER[this.selectedClass]));
          return;
        }
        const i = CLASS_ORDER.findIndex((_, idx) => inside(this.heroCardRect(idx), c.x, c.y));
        if (i >= 0) {
          if (!AVAILABLE_CLASSES.has(CLASS_ORDER[i])) {
            this.lockedNotice = 2.5;
            this.lockedNoticeClass = CLASS_ORDER[i];
          } else {
            this.selectedClass = i;
            this.game.scenes.change(new CreatorScene(this.game, CLASS_ORDER[i]));
            return;
          }
        }
      }
      return;
    }

    if (this.mode === 'options') {
      const modal = this.modalRect(w, h, 440, 300);
      const { barX, barW, rowY } = this.optionSliderMetrics(modal);
      const closeBtn: Rect = { x: modal.x + modal.w / 2 - 75, y: modal.y + modal.h - 52, w: 150, h: 34 };

      if (input.wasJustPressed('Escape')) {
        this.draggingSlider = -1;
        this.mode = 'title';
        return;
      }
      if (input.wasJustPressed('ArrowUp') || input.wasJustPressed('KeyW')) this.optIndex = (this.optIndex + 2) % 3;
      if (input.wasJustPressed('ArrowDown') || input.wasJustPressed('KeyS')) this.optIndex = (this.optIndex + 1) % 3;

      const dir =
        (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD') ? 1 : 0) -
        (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA') ? 1 : 0);
      if (dir !== 0) {
        if (this.optIndex === 0) {
          Music.setVolume(Math.min(100, Math.max(0, Math.round(audioSettings.music * 100) + dir * 5)) / 100);
        } else if (this.optIndex === 1) {
          SFX.setSfxVolume(Math.min(100, Math.max(0, Math.round(audioSettings.sfx * 100) + dir * 5)) / 100);
          this.previewSfx();
        } else {
          setMinimapDefaultVisible(!getMinimapDefaultVisible());
          this.previewSfx();
        }
      }
      if ((input.wasJustPressed('Enter') || input.wasJustPressed('Space')) && this.optIndex === 2) {
        setMinimapDefaultVisible(!getMinimapDefaultVisible());
        this.previewSfx();
      }

      const sliderVal = (px: number) => Math.round(Math.min(1, Math.max(0, (px - barX) / barW)) * 100) / 100;
      for (const c of clicks) {
        if (c.button !== 0) continue;
        if (inside(closeBtn, c.x, c.y) || !inside(modal, c.x, c.y)) {
          this.draggingSlider = -1;
          this.mode = 'title';
          return;
        }
        for (let i = 0; i < 2; i++) {
          const y = rowY(i);
          if (c.y >= y - 12 && c.y <= y + 28 && c.x >= barX - 12 && c.x <= barX + barW + 12) {
            this.optIndex = i;
            this.draggingSlider = i;
            const v = sliderVal(c.x);
            if (i === 0) Music.setVolume(v);
            else {
              SFX.setSfxVolume(v);
              this.previewSfx();
            }
          }
        }
        const toggleRect: Rect = { x: barX, y: rowY(2) - 4, w: 96, h: 28 };
        if (inside(toggleRect, c.x, c.y)) {
          this.optIndex = 2;
          setMinimapDefaultVisible(!getMinimapDefaultVisible());
          this.previewSfx();
        }
      }
      if (this.draggingSlider >= 0) {
        if (!input.pointerHeld || !input.pointer) this.draggingSlider = -1;
        else {
          const v = sliderVal(input.pointer.x);
          if (this.draggingSlider === 0 && v !== audioSettings.music) Music.setVolume(v);
          if (this.draggingSlider === 1 && v !== audioSettings.sfx) {
            SFX.setSfxVolume(v);
            this.previewSfx();
          }
        }
      }
      return;
    }

    // Controls modal
    const modal = this.modalRect(w, h, 490, 350);
    const closeBtn: Rect = { x: modal.x + modal.w / 2 - 75, y: modal.y + modal.h - 50, w: 150, h: 34 };
    if (input.wasJustPressed('Escape') || input.wasJustPressed('Enter') || input.wasJustPressed('Space')) {
      this.mode = 'title';
      return;
    }
    for (const c of clicks) {
      if (c.button !== 0) continue;
      if (inside(closeBtn, c.x, c.y) || !inside(modal, c.x, c.y)) {
        this.mode = 'title';
        return;
      }
    }
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, tNow: number) {
    const keyArt = IsoUi.menuKeyArt;
    if (keyArt.complete && keyArt.naturalWidth > 0) {
      const zoom = 1.02 + 0.02 * Math.sin(tNow * 0.25);
      const scale = Math.max(w / keyArt.naturalWidth, h / keyArt.naturalHeight) * zoom;
      const dw = keyArt.naturalWidth * scale;
      const dh = keyArt.naturalHeight * scale;
      ctx.drawImage(keyArt, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, 'rgba(10,12,24,0.48)');
      scrim.addColorStop(0.45, 'rgba(12,14,26,0.34)');
      scrim.addColorStop(1, 'rgba(8,10,18,0.82)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);
    } else {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#16213b');
      sky.addColorStop(0.48, '#263254');
      sky.addColorStop(0.78, '#3f364c');
      sky.addColorStop(1, '#10131e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const sun = ctx.createRadialGradient(w * 0.5, h * 0.34, 14, w * 0.5, h * 0.34, Math.max(w, h) * 0.52);
      sun.addColorStop(0, 'rgba(255,214,120,0.24)');
      sun.addColorStop(0.45, 'rgba(210,150,82,0.09)');
      sun.addColorStop(1, 'rgba(16,18,32,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const mx = m.x * w + Math.sin(tNow * 0.9 + m.phase) * 18;
      const my = m.y * h;
      const a = 0.24 + 0.38 * (0.5 + 0.5 * Math.sin(tNow * 2.1 + m.phase));
      ctx.fillStyle = `rgba(255,232,148,${a})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTitleEmblem(ctx: CanvasRenderingContext2D, w: number, titleY: number, subtitle = 'OPEN-REALM ISOMETRIC ACTION RPG') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 58px Georgia, "Times New Roman", serif';
    ctx.shadowColor = 'rgba(0,0,0,0.82)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.strokeStyle = '#181326';
    ctx.lineWidth = 7.5;
    ctx.lineJoin = 'round';
    ctx.strokeText('Tiny RPG', w / 2, titleY);

    const titleGrad = ctx.createLinearGradient(0, titleY - 48, 0, titleY + 6);
    titleGrad.addColorStop(0, '#fff7cf');
    titleGrad.addColorStop(0.48, '#f0be4a');
    titleGrad.addColorStop(1, '#b6751c');
    ctx.fillStyle = titleGrad;
    ctx.fillText('Tiny RPG', w / 2, titleY);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    const ruleW = 154;
    const ruleY = titleY + 16;
    const ruleGrad = ctx.createLinearGradient(w / 2 - ruleW, ruleY, w / 2 + ruleW, ruleY);
    ruleGrad.addColorStop(0, 'rgba(218,176,78,0)');
    ruleGrad.addColorStop(0.5, 'rgba(255,230,138,0.92)');
    ruleGrad.addColorStop(1, 'rgba(218,176,78,0)');
    ctx.strokeStyle = ruleGrad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(w / 2 - ruleW, ruleY);
    ctx.lineTo(w / 2 + ruleW, ruleY);
    ctx.stroke();

    ctx.fillStyle = '#f2e6c8';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(subtitle, w / 2, ruleY + 20);
    ctx.restore();
  }

  private drawFantasyButton(ctx: CanvasRenderingContext2D, r: Rect, label: string, active: boolean, primary = false) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 10);
    const bg = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    if (primary && active) {
      bg.addColorStop(0, 'rgba(222,168,54,0.94)');
      bg.addColorStop(1, 'rgba(154,98,22,0.96)');
    } else if (active) {
      bg.addColorStop(0, 'rgba(48,54,86,0.95)');
      bg.addColorStop(1, 'rgba(26,30,52,0.96)');
    } else if (primary) {
      bg.addColorStop(0, 'rgba(72,56,28,0.9)');
      bg.addColorStop(1, 'rgba(38,28,16,0.92)');
    } else {
      bg.addColorStop(0, 'rgba(22,26,44,0.84)');
      bg.addColorStop(1, 'rgba(14,16,28,0.88)');
    }
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.strokeStyle = '#121422';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = active ? '#ffea9c' : primary ? '#d8a642' : 'rgba(196,174,122,0.48)';
    ctx.lineWidth = active ? 2 : 1.3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${r.h >= 38 ? 15 : 13}px system-ui, sans-serif`;
    ctx.fillStyle = primary && active ? '#1b1206' : active ? '#fff4cc' : '#e6dcc2';
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 0.5);
    ctx.restore();
  }

  private drawModalFrame(ctx: CanvasRenderingContext2D, r: Rect, title: string) {
    ctx.save();
    ctx.fillStyle = 'rgba(6,8,16,0.62)';
    ctx.fillRect(0, 0, this.game.canvas.clientWidth, this.game.canvas.clientHeight);

    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 14);
    const bg = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    bg.addColorStop(0, 'rgba(24,28,48,0.96)');
    bg.addColorStop(1, 'rgba(12,14,26,0.98)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#10121e';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#d6a844';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillStyle = '#ffe58f';
    ctx.fillText(title, r.x + r.w / 2, r.y + 42);
    ctx.restore();
  }

  private draw3DPaladin(ctx: CanvasRenderingContext2D, cx: number, pedY: number, size: number, tNow: number, helmIdx = 3, wepIdx = 1) {
    ctx.fillStyle = 'rgba(255,214,112,0.16)';
    ctx.beginPath();
    ctx.ellipse(cx, pedY, size * 0.34, size * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, pedY, size * 0.24, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    const idleSheet = IsoPaladinAtlas.idle;
    if (idleSheet.image.complete && idleSheet.image.naturalWidth > 0) {
      const frame = Math.floor(tNow * 8) % idleSheet.frames;
      const dirRow = 7;
      const sx = frame * idleSheet.frameW;
      const sy = dirRow * idleSheet.frameH;
      const dx = Math.round(cx - size / 2);
      const dy = Math.round(pedY - size + 16);
      ctx.drawImage(idleSheet.image, sx, sy, idleSheet.frameW, idleSheet.frameH, dx, dy, size, size);
      drawPaladinGearLayer(ctx, IsoPaladinGearLayers.weapons[wepIdx], 'idle', dirRow, frame, dx, dy, size, size);
      drawPaladinGearLayer(ctx, IsoPaladinGearLayers.helmets[helmIdx], 'idle', dirRow, frame, dx, dy, size, size);
    } else {
      const palImg = IsoPaladin.idle[Math.floor(tNow / 0.18) % IsoPaladin.idle.length];
      if (palImg.complete && palImg.naturalWidth > 0) {
        ctx.drawImage(palImg, Math.round(cx - size * 0.4), Math.round(pedY - size * 0.8), size * 0.8, size * 0.8);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const tNow = performance.now() / 1000;
    const ptr = this.game.input.pointerIsMouse ? this.game.input.pointer : null;

    this.drawBackdrop(ctx, w, h, tNow);

    if (this.mode === 'title') {
      const titleY = Math.max(82, h / 2 - 178);
      this.drawTitleEmblem(ctx, w, titleY);

      // Live 3D Paladin standing guard proudly between title and menu buttons
      this.draw3DPaladin(ctx, w / 2, Math.max(204, h / 2 - 42), 112, tNow, 3, 1);

      const btns = this.titleButtonRects(w, h);
      btns.forEach((b, i) => {
        const hovered = !!ptr && inside(b.rect, ptr.x, ptr.y);
        if (hovered) this.titleIndex = i;
        this.drawFantasyButton(ctx, b.rect, b.label, hovered || i === this.titleIndex, b.id === 'play');
      });

      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(210,204,226,0.68)';
      ctx.fillText('Use Arrow Keys + Enter, or Click / Tap an option', w / 2, h - 18);
      ctx.restore();
      return;
    }

    if (this.mode === 'heroes') {
      this.drawTitleEmblem(ctx, w, Math.max(70, h / 2 - 196), 'CHOOSE YOUR HERO');
      const cardY = this.heroCardRect(0).y;

      CLASS_ORDER.forEach((id, i) => {
        const def = CLASSES[id];
        const isSelected = i === this.selectedClass;
        const locked = !AVAILABLE_CLASSES.has(id);
        const r = this.heroCardRect(i);
        const cx = r.x + r.w / 2;

        ctx.save();
        if (locked) ctx.globalAlpha = 0.56;
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 12);
        const cardBg = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
        cardBg.addColorStop(0, isSelected ? 'rgba(34, 38, 64, 0.94)' : 'rgba(20, 22, 38, 0.84)');
        cardBg.addColorStop(1, isSelected ? 'rgba(16, 18, 32, 0.96)' : 'rgba(12, 14, 24, 0.9)');
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.strokeStyle = '#121422';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = isSelected ? '#f2c453' : 'rgba(180,164,132,0.35)';
        ctx.lineWidth = isSelected ? 2.2 : 1.2;
        ctx.stroke();

        if (id === 'paladin') {
          this.draw3DPaladin(ctx, cx, r.y + 94, 104, tNow, 3, 1);
        } else {
          const heroImg = heroFrame(getHeroFrames(sessionAppearanceFor(id), {}), 'idle', tNow);
          const heroScale = Math.max(1, Math.floor(64 / heroImg.height));
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          if (locked) ctx.filter = 'grayscale(0.85)';
          ctx.drawImage(
            heroImg,
            Math.round(cx - (heroImg.width * heroScale) / 2),
            Math.round(r.y + 24 + (64 - heroImg.height * heroScale) / 2),
            heroImg.width * heroScale,
            heroImg.height * heroScale,
          );
          ctx.restore();
        }

        ctx.textAlign = 'center';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.fillStyle = isSelected ? '#ffe58c' : '#d8cbe8';
        ctx.fillText(def.name, cx, r.y + 120);

        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = isSelected ? '#c6c0d8' : '#8a829e';
        def.abilities.forEach((ability, ai) => {
          ctx.fillText(`${ability.slot}: ${ability.name}`, cx, r.y + 140 + ai * 15);
        });
        ctx.restore();

        if (locked) {
          const by = r.y + 96;
          ctx.save();
          ctx.fillStyle = 'rgba(14,16,28,0.92)';
          ctx.fillRect(r.x + 4, by, r.w - 8, 26);
          ctx.strokeStyle = '#c9a84c';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(r.x + 4.5, by + 0.5, r.w - 9, 25);
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.fillStyle = '#f0c85c';
          ctx.textAlign = 'center';
          ctx.fillText('COMING SOON', cx, by + 17);
          ctx.restore();
        }
      });

      if (this.lockedNotice > 0 && this.lockedNoticeClass) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.lockedNotice / 0.4);
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillStyle = '#ffcf6b';
        ctx.textAlign = 'center';
        ctx.fillText(
          `The ${CLASSES[this.lockedNoticeClass].name} joins in the upcoming 10-Hero Roster — play the Paladin now!`,
          w / 2,
          cardY - 16,
        );
        ctx.restore();
      }

      const startBtn: Rect = { x: w / 2 - 140, y: cardY + CARD_H + 22, w: 280, h: 40 };
      const backBtn: Rect = { x: w / 2 - 80, y: cardY + CARD_H + 74, w: 160, h: 32 };
      this.drawFantasyButton(ctx, startBtn, 'Customize Paladin', !!ptr && inside(startBtn, ptr.x, ptr.y), true);
      this.drawFantasyButton(ctx, backBtn, 'Back (Esc)', !!ptr && inside(backBtn, ptr.x, ptr.y), false);
      return;
    }

    if (this.mode === 'options') {
      const modal = this.modalRect(w, h, 440, 300);
      this.drawModalFrame(ctx, modal, 'Options');
      const { barX, barW, rowY } = this.optionSliderMetrics(modal);
      const sliders: { label: string; val: number }[] = [
        { label: 'Music', val: audioSettings.music },
        { label: 'Effects', val: audioSettings.sfx },
      ];

      ctx.save();
      sliders.forEach((s, i) => {
        const y = rowY(i);
        const pct = Math.round(s.val * 100);
        const sel = i === this.optIndex;
        ctx.textAlign = 'left';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillStyle = sel ? '#ffe58f' : '#d8d0e4';
        ctx.fillText(s.label, modal.x + 26, y + 14);

        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.roundRect(barX, y + 6, barW, 8, 4);
        ctx.fill();

        ctx.fillStyle = sel ? '#f2c453' : '#b89442';
        ctx.beginPath();
        ctx.roundRect(barX, y + 6, (barW * pct) / 100, 8, 4);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(barX + (barW * pct) / 100, y + 10, sel ? 9 : 8, 0, Math.PI * 2);
        ctx.fillStyle = sel ? '#fff2b2' : '#dec482';
        ctx.fill();
        ctx.strokeStyle = '#181422';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.font = '13px system-ui, sans-serif';
        ctx.fillStyle = '#e8dfc8';
        ctx.fillText(`${pct}%`, modal.x + modal.w - 22, y + 14);
      });

      // Row 2: Minimap toggle
      const my = rowY(2);
      const mapOn = getMinimapDefaultVisible();
      ctx.textAlign = 'left';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = this.optIndex === 2 ? '#ffe58f' : '#d8d0e4';
      ctx.fillText('Minimap', modal.x + 26, my + 14);
      const toggleRect: Rect = { x: barX, y: my - 4, w: 96, h: 28 };
      this.drawFantasyButton(ctx, toggleRect, mapOn ? 'Shown' : 'Hidden', this.optIndex === 2 || (!!ptr && inside(toggleRect, ptr.x, ptr.y)), mapOn);

      const closeBtn: Rect = { x: modal.x + modal.w / 2 - 75, y: modal.y + modal.h - 52, w: 150, h: 34 };
      this.drawFantasyButton(ctx, closeBtn, 'Done (Esc)', !!ptr && inside(closeBtn, ptr.x, ptr.y), true);
      ctx.restore();
      return;
    }

    // Controls modal
    const modal = this.modalRect(w, h, 490, 350);
    this.drawModalFrame(ctx, modal, 'Controls & Guide');
    ctx.save();
    CONTROLS_LIST.forEach(([key, desc], i) => {
      const y = modal.y + 82 + i * 30;
      ctx.textAlign = 'left';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#ffd978';
      ctx.fillText(key, modal.x + 28, y);
      ctx.textAlign = 'right';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = '#e0d8ec';
      ctx.fillText(desc, modal.x + modal.w - 28, y);
    });
    const closeBtn: Rect = { x: modal.x + modal.w / 2 - 75, y: modal.y + modal.h - 50, w: 150, h: 34 };
    this.drawFantasyButton(ctx, closeBtn, 'Close (Esc)', !!ptr && inside(closeBtn, ptr.x, ptr.y), true);
    ctx.restore();
  }
}
