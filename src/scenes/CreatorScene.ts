import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { GameplayScene } from './GameplayScene';
import { MenuScene } from './MenuScene';
import { drawPanel, drawPanelTitle } from '../core/UiPanel';
import { Music } from '../core/Music';
import { Ambience } from '../core/Ambience';
import { CLASSES, type ClassId } from '../entities/Classes';
import { HERO_BODIES, HAIR_PRESETS, CLOTHING_PRESETS, type HeroBody, type Ramp } from '../core/HeroPalettes';
import {
  defaultAppearance,
  getHeroFrames,
  heroFrame,
  randomAppearance,
  skinPresets,
  type Appearance,
  type HeroGear,
} from '../core/HeroRenderer';
import {
  drawPaladinGearLayer,
  IsoPaladin,
  IsoPaladinAtlas,
  IsoPaladinGearLayers,
  IsoUi,
} from '../core/IsoSprites';
import { getGearedPaladinSheet, type IsoPaladinLook } from '../core/IsoPaladinGear';

const FONT = 'system-ui, sans-serif';

/** Preview-only gear tiers matching all 6 painted armor sets + 7 3D Holdout weapons. */
const GEAR_TIERS: { label: string; gear: HeroGear; look: IsoPaladinLook; wepIdx: number }[] = [
  { label: 'Starter (Bare)', gear: {}, look: {}, wepIdx: 0 },
  { label: 'Traveler Leather', gear: { chest: 0, helmet: 0, boots: 0 }, look: { chest: 0, helmet: 0, gloves: 0, boots: 0 }, wepIdx: 1 },
  { label: 'Militia Iron', gear: { chest: 1, helmet: 1, boots: 1 }, look: { chest: 1, helmet: 1, gloves: 1, boots: 1 }, wepIdx: 2 },
  { label: 'Sylvan Warden', gear: { chest: 2, helmet: 2, boots: 2 }, look: { chest: 2, helmet: 2, gloves: 2, boots: 2 }, wepIdx: 3 },
  { label: 'Royal Cobalt', gear: { chest: 3, helmet: 3, boots: 3 }, look: { chest: 3, helmet: 3, gloves: 3, boots: 3 }, wepIdx: 4 },
  { label: 'Crimson Vanguard', gear: { chest: 4, helmet: 4, boots: 4 }, look: { chest: 4, helmet: 4, gloves: 4, boots: 4 }, wepIdx: 5 },
  { label: 'Sunforged', gear: { chest: 5, helmet: 5, boots: 5 }, look: { chest: 5, helmet: 5, gloves: 5, boots: 5 }, wepIdx: 6 },
];

/** Choices live for the session only (no persistence), one look per class. */
const sessionAppearance: Partial<Record<ClassId, Appearance>> = {};

export function sessionAppearanceFor(classId: ClassId): Appearance {
  return sessionAppearance[classId] ?? defaultAppearance(classId);
}

interface Rect { x: number; y: number; w: number; h: number; }
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

interface Row {
  label: string;
  value: () => string;
  swatch?: () => Ramp;
  step: (dir: number) => void;
}

interface Layout {
  panel: Rect;
  preview: Rect;
  rows: { rect: Rect; left: Rect; right: Rect }[];
  buttons: { id: 'back' | 'random' | 'start'; label: string; rect: Rect }[];
}

const cycle = (i: number, dir: number, n: number) => (((i + dir) % n) + n) % n;

export class CreatorScene implements Scene {
  private appearance: Appearance;
  private selectedRow = 0;
  private gearTier = 0;
  /** 8-direction turntable row for the 3D Paladin preview (7 = heroic SE 3/4 stance). */
  private previewDir = 7;
  private readonly rows: Row[];

  constructor(private game: Game, private classId: ClassId) {
    this.appearance = { ...sessionAppearanceFor(classId) };
    this.rows = [
      {
        label: 'Body',
        value: () => HERO_BODIES.find((b) => b.id === this.appearance.body)!.label,
        step: (dir) => {
          const i = HERO_BODIES.findIndex((b) => b.id === this.appearance.body);
          const body: HeroBody = HERO_BODIES[cycle(i, dir, HERO_BODIES.length)].id;
          this.appearance = { ...this.appearance, body, skin: Math.min(this.appearance.skin, skinPresets(body).length - 1) };
        },
      },
      {
        label: 'Skin / Scales',
        value: () => skinPresets(this.appearance.body)[this.appearance.skin].label,
        swatch: () => skinPresets(this.appearance.body)[this.appearance.skin].ramp,
        step: (dir) => {
          this.appearance = { ...this.appearance, skin: cycle(this.appearance.skin, dir, skinPresets(this.appearance.body).length) };
        },
      },
      {
        label: 'Hair',
        value: () => HAIR_PRESETS[this.appearance.hair].label,
        swatch: () => HAIR_PRESETS[this.appearance.hair].ramp,
        step: (dir) => {
          this.appearance = { ...this.appearance, hair: cycle(this.appearance.hair, dir, HAIR_PRESETS.length) };
        },
      },
      {
        label: 'Clothing',
        value: () => CLOTHING_PRESETS[this.appearance.clothing].label,
        swatch: () => CLOTHING_PRESETS[this.appearance.clothing].torso,
        step: (dir) => {
          this.appearance = { ...this.appearance, clothing: cycle(this.appearance.clothing, dir, CLOTHING_PRESETS.length) };
        },
      },
      {
        label: 'Preview gear',
        value: () => GEAR_TIERS[this.gearTier].label,
        step: (dir) => {
          this.gearTier = cycle(this.gearTier, dir, GEAR_TIERS.length);
        },
      },
    ];
  }

  enter() {
    document.body.classList.remove('scene-gameplay');
    Ambience.stop(0.5);
    Music.play('menu');
  }

  private stepRow(index: number, dir: number) {
    this.rows[index].step(dir);
    sessionAppearance[this.classId] = this.appearance;
  }

  private randomize() {
    this.appearance = randomAppearance();
    sessionAppearance[this.classId] = this.appearance;
  }

  private start() {
    sessionAppearance[this.classId] = this.appearance;
    this.game.scenes.change(new GameplayScene(this.game, 1, undefined, this.classId, { ...this.appearance }));
  }

  private back() {
    this.game.scenes.change(new MenuScene(this.game));
  }

  private layout(w: number, h: number): Layout {
    const pw = Math.min(w - 16, 780);
    const ph = Math.min(h - 16, 470);
    const panel: Rect = { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph };
    const stacked = pw < 560;
    const buttonsY = panel.y + panel.h - 56;

    let preview: Rect;
    let rowsX: number;
    let rowsY: number;
    let rowsW: number;
    if (stacked) {
      preview = { x: panel.x + 16, y: panel.y + 48, w: pw - 32, h: Math.max(120, ph * 0.3) };
      rowsX = panel.x + 16;
      rowsY = preview.y + preview.h + 8;
      rowsW = pw - 32;
    } else {
      preview = { x: panel.x + 16, y: panel.y + 52, w: pw * 0.38, h: ph - 52 - 68 };
      rowsX = preview.x + preview.w + 20;
      rowsY = panel.y + 52;
      rowsW = panel.x + pw - 16 - rowsX;
    }
    const rowH = Math.max(30, Math.min(46, (buttonsY - 8 - rowsY) / this.rows.length));
    const arrow = Math.max(28, rowH - 8);
    const labelW = stacked ? 84 : 104;
    const rows = this.rows.map((_, i) => {
      const y = rowsY + i * rowH;
      const rect: Rect = { x: rowsX, y, w: rowsW, h: rowH - 4 };
      return {
        rect,
        left: { x: rowsX + labelW, y: y + (rowH - 4 - arrow) / 2, w: arrow, h: arrow },
        right: { x: rowsX + rowsW - arrow - 4, y: y + (rowH - 4 - arrow) / 2, w: arrow, h: arrow },
      };
    });

    const gap = 10;
    const btnW = (pw - 32 - gap * 2) / 3;
    const defs: { id: 'back' | 'random' | 'start'; label: string }[] = [
      { id: 'back', label: 'Back (Esc)' },
      { id: 'random', label: 'Randomize (R)' },
      { id: 'start', label: 'Start (Enter)' },
    ];
    const buttons = defs.map((d, i) => ({ ...d, rect: { x: panel.x + 16 + i * (btnW + gap), y: buttonsY, w: btnW, h: 40 } }));
    return { panel, preview, rows, buttons };
  }

  update() {
    const input = this.game.input;
    // Swallow the generic tap/attack state so it can't leak into gameplay as a phantom move/attack.
    input.consumeClick();
    input.consumeAttackPressed();

    if (input.wasJustPressed('Escape')) return this.back();
    if (input.wasJustPressed('ArrowUp')) this.selectedRow = cycle(this.selectedRow, -1, this.rows.length);
    if (input.wasJustPressed('ArrowDown')) this.selectedRow = cycle(this.selectedRow, 1, this.rows.length);
    if (input.wasJustPressed('ArrowLeft')) this.stepRow(this.selectedRow, -1);
    if (input.wasJustPressed('ArrowRight')) this.stepRow(this.selectedRow, 1);
    if (input.wasJustPressed('KeyR')) this.randomize();
    if (input.wasJustPressed('Enter') || input.wasJustPressed('Space')) return this.start();

    const lay = this.layout(this.game.canvas.clientWidth, this.game.canvas.clientHeight);
    for (const click of input.consumeUiClicks()) {
      if (click.button !== 0) continue;
      const btn = lay.buttons.find((b) => inside(b.rect, click.x, click.y));
      if (btn) {
        if (btn.id === 'back') return this.back();
        if (btn.id === 'start') return this.start();
        this.randomize();
        continue;
      }
      if (this.classId === 'paladin' && inside(lay.preview, click.x, click.y)) {
        this.previewDir = (this.previewDir + 1) % 8;
        continue;
      }
      lay.rows.forEach((r, i) => {
        if (inside(r.left, click.x, click.y)) {
          this.selectedRow = i;
          this.stepRow(i, -1);
        } else if (inside(r.right, click.x, click.y)) {
          this.selectedRow = i;
          this.stepRow(i, 1);
        } else if (inside(r.rect, click.x, click.y)) {
          this.selectedRow = i;
        }
      });
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const lay = this.layout(w, h);
    const ptr = this.game.input.pointerIsMouse ? this.game.input.pointer : null;

    const keyArt = IsoUi.menuKeyArt;
    if (keyArt.complete && keyArt.naturalWidth > 0) {
      const sc = Math.max(w / keyArt.naturalWidth, h / keyArt.naturalHeight);
      const dw = keyArt.naturalWidth * sc;
      const dh = keyArt.naturalHeight * sc;
      ctx.drawImage(keyArt, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(10,12,24,0.68)';
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1c2440');
      grad.addColorStop(1, '#0d0a14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    const { panel, preview } = lay;
    drawPanel(ctx, panel.x, panel.y, panel.w, panel.h);
    drawPanelTitle(ctx, `Create your ${CLASSES[this.classId].name}`, panel.x + 20, panel.y + 34);
    ctx.textBaseline = 'alphabetic';

    // --- Animated 8-dir 3D preview: 2.2s idle, 2.2s run, repeating; click hero to rotate 360 deg
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(preview.x, preview.y, preview.w, preview.h, 8);
    ctx.fillStyle = 'rgba(10,12,22,0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,168,76,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    const t = performance.now() / 1000;
    const running = Math.floor(t / 2.2) % 2 === 1;
    const cx = preview.x + preview.w / 2;
    if (this.classId === 'paladin') {
      const tier = GEAR_TIERS[this.gearTier];
      const clipId = running ? 'run' : 'idle';
      const sheet = running ? IsoPaladinAtlas.run : IsoPaladinAtlas.idle;
      const size = Math.min(preview.w - 18, preview.h - 42);
      const feetY = preview.y + preview.h / 2 + size * 0.44;

      // Subtle sunlit pedestal & shadow
      ctx.fillStyle = 'rgba(255,214,112,0.12)';
      ctx.beginPath();
      ctx.ellipse(cx, feetY + 2, size * 0.34, size * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(cx, feetY + 2, size * 0.24, size * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();

      if (sheet.image.complete && sheet.image.naturalWidth > 0) {
        const frame = Math.floor(t * (running ? 14 : 8)) % sheet.frames;
        const geared = getGearedPaladinSheet(sheet.image, tier.look, sheet.frameW, sheet.frameH, sheet.mask);
        const sx = frame * sheet.frameW;
        const sy = this.previewDir * sheet.frameH;
        const dx = Math.round(cx - size / 2);
        const dy = Math.round(feetY - size + 16);
        ctx.drawImage(geared, sx, sy, sheet.frameW, sheet.frameH, dx, dy, size, size);
        drawPaladinGearLayer(ctx, IsoPaladinGearLayers.weapons[tier.wepIdx], clipId, this.previewDir, frame, dx, dy, size, size);
        if (tier.look.helmet !== undefined) {
          drawPaladinGearLayer(ctx, IsoPaladinGearLayers.helmets[tier.look.helmet], clipId, this.previewDir, frame, dx, dy, size, size);
        }
      } else {
        const list = running ? IsoPaladin.run : IsoPaladin.idle;
        const palFrame = list[Math.floor(t / (running ? 0.11 : 0.18)) % list.length];
        if (palFrame.complete && palFrame.naturalWidth > 0) {
          ctx.drawImage(palFrame, Math.round(cx - size / 2), Math.round(feetY - size), size, size);
        }
      }
    } else {
      const frame = heroFrame(getHeroFrames(this.appearance, GEAR_TIERS[this.gearTier].gear), running ? 'run' : 'idle', t);
      const scale = Math.max(1, Math.min(10, Math.floor(Math.min(preview.w - 16, preview.h - 40) / frame.height)));
      const fw = frame.width * scale;
      const fh = frame.height * scale;
      const feetY = preview.y + preview.h / 2 + fh / 2 - 8;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(cx, feetY + 2, fw * 0.55, scale * 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(frame, Math.round(cx - fw / 2), Math.round(feetY - fh), fw, fh);
      ctx.restore();
    }
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = '#b4a8c8';
    ctx.textAlign = 'center';
    ctx.fillText(
      this.classId === 'paladin'
        ? `${running ? 'Running' : 'Idle'} • Click hero to rotate`
        : running
          ? 'Running'
          : 'Idle',
      cx,
      preview.y + preview.h - 10,
    );

    // --- Rows
    lay.rows.forEach((r, i) => {
      const row = this.rows[i];
      const selected = i === this.selectedRow;
      ctx.fillStyle = selected ? 'rgba(232,199,102,0.12)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h);
      ctx.strokeStyle = selected ? '#e8c766' : 'rgba(255,255,255,0.15)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(r.rect.x + 0.5, r.rect.y + 0.5, r.rect.w - 1, r.rect.h - 1);

      ctx.textAlign = 'left';
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillStyle = selected ? '#ffe082' : '#d8cbe8';
      ctx.fillText(row.label, r.rect.x + 8, r.rect.y + r.rect.h / 2 + 4);

      for (const [rect, glyph] of [[r.left, '<'], [r.right, '>']] as [Rect, string][]) {
        const hot = !!ptr && inside(rect, ptr.x, ptr.y);
        ctx.fillStyle = hot ? 'rgba(232,199,102,0.35)' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeStyle = hot ? '#ffe082' : 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
        ctx.fillStyle = '#f5e6c8';
        ctx.textAlign = 'center';
        ctx.font = `bold 16px ${FONT}`;
        ctx.fillText(glyph, rect.x + rect.w / 2, rect.y + rect.h / 2 + 5);
      }

      const vx = (r.left.x + r.left.w + r.right.x) / 2;
      const tall = r.rect.h >= 36;
      ctx.textAlign = 'center';
      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = '#f5e6c8';
      ctx.fillText(row.value(), vx, r.rect.y + r.rect.h / 2 + (row.swatch && tall ? -1 : 5));
      if (row.swatch && tall) {
        const ramp = row.swatch();
        ramp.forEach((c, k) => {
          ctx.fillStyle = c;
          ctx.fillRect(Math.round(vx - 22 + k * 11), Math.round(r.rect.y + r.rect.h / 2 + 7), 10, 8);
        });
      }
    });

    // --- Buttons
    for (const b of lay.buttons) {
      const hot = !!ptr && inside(b.rect, ptr.x, ptr.y);
      const primary = b.id === 'start';
      ctx.fillStyle = hot ? 'rgba(232,199,102,0.3)' : primary ? 'rgba(232,199,102,0.15)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h);
      ctx.strokeStyle = primary || hot ? '#e8c766' : 'rgba(255,255,255,0.3)';
      ctx.lineWidth = primary ? 2 : 1;
      ctx.strokeRect(b.rect.x + 0.5, b.rect.y + 0.5, b.rect.w - 1, b.rect.h - 1);
      ctx.fillStyle = primary ? '#ffe082' : '#d8cbe8';
      ctx.textAlign = 'center';
      ctx.font = `bold 14px ${FONT}`;
      ctx.fillText(b.label, b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2 + 5);
    }
  }
}
