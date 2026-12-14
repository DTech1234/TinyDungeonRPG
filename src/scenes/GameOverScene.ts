import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { MenuScene } from './MenuScene';
import { CreatorScene } from './CreatorScene';
import { Music } from '../core/Music';
import { Ambience } from '../core/Ambience';
import { biomeForDepth } from '../world/Biomes';
import {
  drawPaladinGearLayer,
  IsoPaladinAtlas,
  IsoPaladinGearLayers,
  IsoUi,
} from '../core/IsoSprites';
import type { ClassId } from '../entities/Classes';

const INPUT_DELAY = 0.75;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

interface AshEmber {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  hot: boolean;
}

export class GameOverScene implements Scene {
  private t = 0;
  private selected = 0;
  private embers: AshEmber[];

  constructor(
    private game: Game,
    private levelReached: number,
    private depthReached: number = 1,
    private classId: ClassId = 'paladin',
  ) {
    game.input.consumeUiClicks();
    game.input.consumeClick();
    this.embers = Array.from({ length: 44 }, (_, i) => ({
      x: ((i * 97.3) % 100) / 100,
      y: ((i * 53.7) % 100) / 100,
      r: 1.5 + (i % 4) * 0.75,
      vy: 0.025 + (i % 5) * 0.01,
      vx: ((i % 7) - 3) * 0.005,
      phase: i * 0.9,
      hot: i % 3 === 0,
    }));
  }

  enter() {
    document.body.classList.remove('scene-gameplay');
    Ambience.stop(0.8);
    Music.stop(2);
  }

  private buttonRects(panelX: number, panelY: number, panelW: number, panelH: number): { id: 'retry' | 'menu'; label: string; rect: Rect }[] {
    const gap = 14;
    const bw = Math.min(182, (panelW - 48 - gap) / 2);
    const bh = 38;
    const totalW = bw * 2 + gap;
    const x0 = panelX + (panelW - totalW) / 2;
    const y = panelY + panelH - 56;
    return [
      { id: 'retry', label: 'Try Again', rect: { x: x0, y, w: bw, h: bh } },
      { id: 'menu', label: 'Return to Title', rect: { x: x0 + bw + gap, y, w: bw, h: bh } },
    ];
  }

  private activate(id: 'retry' | 'menu') {
    if (id === 'retry') this.game.scenes.change(new CreatorScene(this.game, this.classId));
    else this.game.scenes.change(new MenuScene(this.game));
  }

  update(dt: number) {
    this.t += dt;
    for (const e of this.embers) {
      e.y -= e.vy * dt;
      e.x += e.vx * dt;
      if (e.y < -0.04) {
        e.y = 1.04;
        e.x = Math.random();
      }
    }

    const input = this.game.input;
    input.consumeAttackPressed();
    if (this.t < INPUT_DELAY) {
      input.consumeUiClicks();
      input.consumeClick();
      return;
    }

    if (input.wasJustPressed('ArrowLeft') || input.wasJustPressed('KeyA')) this.selected = 0;
    if (input.wasJustPressed('ArrowRight') || input.wasJustPressed('KeyD')) this.selected = 1;
    if (input.wasJustPressed('Escape')) {
      this.activate('menu');
      return;
    }
    if (input.wasJustPressed('Enter') || input.wasJustPressed('Space')) {
      this.activate(this.selected === 0 ? 'retry' : 'menu');
      return;
    }

    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const panelW = Math.min(480, w - 28);
    const panelH = 310;
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    const btns = this.buttonRects(panelX, panelY, panelW, panelH);

    for (const c of input.consumeUiClicks()) {
      if (c.button !== 0) continue;
      const hit = btns.find((b) => inside(b.rect, c.x, c.y));
      if (hit) {
        this.activate(hit.id);
        return;
      }
    }
    input.consumeClick();
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const fade = Math.min(1, this.t / 0.8);
    const ptr = this.game.input.pointerIsMouse ? this.game.input.pointer : null;

    // Full-bleed painted Defeat Key Art (or atmospheric twilight-crimson fallback)
    const art = IsoUi.gameoverArt;
    if (art.complete && art.naturalWidth > 0) {
      const sc = Math.max(w / art.naturalWidth, h / art.naturalHeight) * (1.03 - 0.015 * Math.min(1, this.t / 4));
      const dw = art.naturalWidth * sc;
      const dh = art.naturalHeight * sc;
      ctx.drawImage(art, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, 'rgba(18,8,12,0.55)');
      scrim.addColorStop(1, 'rgba(8,5,10,0.86)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#36131c');
      grad.addColorStop(0.55, '#1b0d14');
      grad.addColorStop(1, '#09070b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Smooth rising crimson & warm ash embers (zero blocky squares)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.embers) {
      const a = (0.28 + 0.35 * Math.sin(this.t * 2.8 + e.phase)) * fade;
      ctx.fillStyle = e.hot ? `rgba(255,112,72,${a})` : `rgba(210,165,155,${a * 0.65})`;
      ctx.beginPath();
      ctx.arc(e.x * w + Math.sin(this.t + e.phase) * 10, e.y * h, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = fade;
    const panelW = Math.min(480, w - 28);
    const panelH = 310;
    const panelX = (w - panelW) / 2;
    const panelY = (h - panelH) / 2;
    const cx = w / 2;

    // Ornate obsidian & crimson-gold frame
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 14);
    const bg = ctx.createLinearGradient(panelX, panelY, panelX, panelY + panelH);
    bg.addColorStop(0, 'rgba(30,16,24,0.92)');
    bg.addColorStop(1, 'rgba(14,10,16,0.96)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#120a10';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(218,118,92,0.82)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Battle-worn 3D Paladin medallion at top of panel
    const medY = panelY + 62;
    const aura = ctx.createRadialGradient(cx, medY, 4, cx, medY, 44);
    aura.addColorStop(0, 'rgba(220,76,64,0.34)');
    aura.addColorStop(1, 'rgba(220,76,64,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, medY, 44, 0, Math.PI * 2);
    ctx.fill();

    const hitSheet = IsoPaladinAtlas.hit;
    if (hitSheet.image.complete && hitSheet.image.naturalWidth > 0) {
      const sz = 88;
      const frame = hitSheet.frames - 1;
      const dirRow = 7;
      const dx = Math.round(cx - sz / 2);
      const dy = Math.round(medY - sz / 2 - 4);
      ctx.drawImage(hitSheet.image, frame * hitSheet.frameW, dirRow * hitSheet.frameH, hitSheet.frameW, hitSheet.frameH, dx, dy, sz, sz);
      drawPaladinGearLayer(ctx, IsoPaladinGearLayers.weapons[1], 'hit', dirRow, frame, dx, dy, sz, sz);
      drawPaladinGearLayer(ctx, IsoPaladinGearLayers.helmets[3], 'hit', dirRow, frame, dx, dy, sz, sz);
    }

    // Sculpted Defeat Heading
    ctx.textAlign = 'center';
    ctx.font = '900 34px Georgia, serif';
    ctx.strokeStyle = '#18090c';
    ctx.lineWidth = 5;
    ctx.strokeText('YOU FELL IN BATTLE', cx, panelY + 136);
    const titleGrad = ctx.createLinearGradient(0, panelY + 106, 0, panelY + 142);
    titleGrad.addColorStop(0, '#ffd4c4');
    titleGrad.addColorStop(0.55, '#eb6f5b');
    titleGrad.addColorStop(1, '#a8342a');
    ctx.fillStyle = titleGrad;
    ctx.fillText('YOU FELL IN BATTLE', cx, panelY + 136);

    // Run summary stat pills
    const biomeName = biomeForDepth(this.depthReached).name;
    const stats = [
      { label: 'LEVEL', val: `${this.levelReached}` },
      { label: 'REALM REACHED', val: `Zone ${this.depthReached} • ${biomeName}` },
    ];
    const pillY = panelY + 162;
    const pillH = 54;
    const pGap = 12;
    const leftW = 104;
    const rightW = panelW - 48 - pGap - leftW;
    const pillX0 = panelX + 24;
    [
      { ...stats[0], x: pillX0, w: leftW },
      { ...stats[1], x: pillX0 + leftW + pGap, w: rightW },
    ].forEach((p) => {
      ctx.beginPath();
      ctx.roundRect(p.x, pillY, p.w, pillH, 8);
      ctx.fillStyle = 'rgba(10,6,12,0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(218,142,102,0.34)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillStyle = '#c29a8e';
      ctx.fillText(p.label, p.x + p.w / 2, pillY + 19);
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillStyle = '#f8e9d2';
      ctx.fillText(p.val, p.x + p.w / 2, pillY + 40);
    });

    // Action buttons
    const btns = this.buttonRects(panelX, panelY, panelW, panelH);
    btns.forEach((b, i) => {
      const hovered = !!ptr && inside(b.rect, ptr.x, ptr.y);
      if (hovered) this.selected = i;
      const active = hovered || i === this.selected;
      const primary = b.id === 'retry';
      ctx.beginPath();
      ctx.roundRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h, 9);
      ctx.fillStyle = primary && active ? 'rgba(216,102,72,0.92)' : active ? 'rgba(62,38,48,0.95)' : 'rgba(26,18,26,0.88)';
      ctx.fill();
      ctx.strokeStyle = active ? '#ffdca8' : primary ? '#d47458' : 'rgba(196,154,142,0.42)';
      ctx.lineWidth = active ? 2 : 1.2;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = primary && active ? '#1b0a08' : '#f8ece0';
      ctx.fillText(b.label, b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2 + 0.5);
      ctx.textBaseline = 'alphabetic';
    });

    ctx.restore();
  }
}
