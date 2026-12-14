import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { MenuScene } from './MenuScene';
import { Music } from '../core/Music';
import { Ambience } from '../core/Ambience';
import { SFX } from '../core/Audio';
import {
  drawPaladinGearLayer,
  IsoPaladinAtlas,
  IsoPaladinGearLayers,
  IsoUi,
} from '../core/IsoSprites';

/** Seconds before Space/tap can leave, so a held attack key doesn't skip the screen. */
const INPUT_DELAY = 2.2;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

interface Spark {
  x: number;
  y: number;
  speed: number;
  size: number;
  phase: number;
  star: boolean;
}

/** Triumphant ending screen after defeating the Zone-50 final boss. */
export class VictoryScene implements Scene {
  private t = 0;
  private sparks: Spark[] = [];

  constructor(
    private game: Game,
    private level: number,
    private className: string,
  ) {
    game.input.consumeUiClicks();
    game.input.consumeClick();
    for (let i = 0; i < 64; i++) {
      this.sparks.push({
        x: Math.random(),
        y: Math.random(),
        speed: 0.02 + Math.random() * 0.048,
        size: 1.8 + Math.random() * 3.2,
        phase: Math.random() * Math.PI * 2,
        star: i % 3 === 0,
      });
    }
  }

  enter() {
    document.body.classList.remove('scene-gameplay');
    Ambience.stop(0.6);
    Music.play('menu');
    SFX.levelUp();
  }

  update(dt: number) {
    this.t += dt;
    for (const s of this.sparks) {
      s.y -= s.speed * dt;
      if (s.y < -0.04) {
        s.y = 1.04;
        s.x = Math.random();
      }
    }
    const input = this.game.input;
    input.consumeAttackPressed();
    if (this.t < INPUT_DELAY) {
      input.consumeUiClicks();
      input.consumeClick();
      return;
    }
    if (input.wasJustPressed('Enter') || input.wasJustPressed('Space') || input.wasJustPressed('Escape')) {
      this.game.scenes.change(new MenuScene(this.game));
      return;
    }
    for (const c of input.consumeUiClicks()) {
      if (c.button === 0) {
        this.game.scenes.change(new MenuScene(this.game));
        return;
      }
    }
    if (input.consumeClick()) {
      this.game.scenes.change(new MenuScene(this.game));
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const fade = Math.min(1, this.t / 1.1);
    const ptr = this.game.input.pointerIsMouse ? this.game.input.pointer : null;

    // Full-bleed painted Victory Key Art (or sunlit-gold royal sky fallback)
    const art = IsoUi.victoryArt;
    if (art.complete && art.naturalWidth > 0) {
      const zoom = 1.01 + 0.025 * Math.sin(this.t * 0.22);
      const sc = Math.max(w / art.naturalWidth, h / art.naturalHeight) * zoom;
      const dw = art.naturalWidth * sc;
      const dh = art.naturalHeight * sc;
      ctx.drawImage(art, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const scrim = ctx.createLinearGradient(0, 0, 0, h);
      scrim.addColorStop(0, 'rgba(24,18,10,0.42)');
      scrim.addColorStop(0.5, 'rgba(14,12,24,0.38)');
      scrim.addColorStop(1, 'rgba(8,8,16,0.82)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#3a2b10');
      grad.addColorStop(0.45, '#1e1a36');
      grad.addColorStop(1, '#090912');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w / 2, h * 0.35, 16, w / 2, h * 0.35, Math.max(w, h) * 0.55);
      glow.addColorStop(0, 'rgba(255,222,120,0.30)');
      glow.addColorStop(0.5, 'rgba(245,180,70,0.10)');
      glow.addColorStop(1, 'rgba(10,10,20,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }

    // Rising golden circular & 4-point star celebration embers (zero blocky squares!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.sparks) {
      const sx = s.x * w + Math.sin(this.t * 1.1 + s.phase) * 14;
      const sy = s.y * h;
      const a = (0.35 + 0.45 * Math.sin(this.t * 3 + s.phase)) * fade;
      ctx.fillStyle = `rgba(255,232,148,${a})`;
      if (s.star) {
        const r = s.size * 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.lineTo(sx + r * 0.28, sy - r * 0.28);
        ctx.lineTo(sx + r, sy);
        ctx.lineTo(sx + r * 0.28, sy + r * 0.28);
        ctx.lineTo(sx, sy + r);
        ctx.lineTo(sx - r * 0.28, sy + r * 0.28);
        ctx.lineTo(sx - r, sy);
        ctx.lineTo(sx - r * 0.28, sy - r * 0.28);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = fade;
    const panelW = Math.min(560, w - 28);
    const panelH = 376;
    const panelX = (w - panelW) / 2;
    const panelY = Math.max(16, (h - panelH) / 2);
    const cx = w / 2;

    // Ornate obsidian + radiant beveled gold card
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 16);
    const bg = ctx.createLinearGradient(panelX, panelY, panelX, panelY + panelH);
    bg.addColorStop(0, 'rgba(30,28,48,0.92)');
    bg.addColorStop(1, 'rgba(12,12,24,0.96)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#12101e';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#f0c452';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Live Celebrating 3D Paladin raising his Astral Greatsword & Sunforged Crown!
    const heroY = panelY + 78;
    const pulse = 0.85 + 0.15 * Math.sin(this.t * 2.4);
    const halo = ctx.createRadialGradient(cx, heroY, 6, cx, heroY, 58);
    halo.addColorStop(0, `rgba(255,235,150,${0.48 * pulse})`);
    halo.addColorStop(0.6, `rgba(240,185,68,${0.18 * pulse})`);
    halo.addColorStop(1, 'rgba(240,185,68,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, heroY, 58, 0, Math.PI * 2);
    ctx.fill();

    const vicSheet = IsoPaladinAtlas.victory;
    if (vicSheet.image.complete && vicSheet.image.naturalWidth > 0) {
      const sz = 114;
      const frame = Math.floor(this.t * 8) % vicSheet.frames;
      const dirRow = 7;
      const dx = Math.round(cx - sz / 2);
      const dy = Math.round(heroY - sz / 2 - 4);
      ctx.drawImage(vicSheet.image, frame * vicSheet.frameW, dirRow * vicSheet.frameH, vicSheet.frameW, vicSheet.frameH, dx, dy, sz, sz);
      drawPaladinGearLayer(ctx, IsoPaladinGearLayers.weapons[6], 'victory', dirRow, frame, dx, dy, sz, sz);
      drawPaladinGearLayer(ctx, IsoPaladinGearLayers.helmets[5], 'victory', dirRow, frame, dx, dy, sz, sz);
    }

    // Sculpted Golden Victory Title
    ctx.textAlign = 'center';
    ctx.font = '900 36px Georgia, serif';
    ctx.shadowColor = 'rgba(255,205,80,0.68)';
    ctx.shadowBlur = 16 * pulse;
    ctx.strokeStyle = '#1a1206';
    ctx.lineWidth = 5.5;
    ctx.strokeText('REALM CONQUERED', cx, panelY + 162);
    const titleGrad = ctx.createLinearGradient(0, panelY + 130, 0, panelY + 168);
    titleGrad.addColorStop(0, '#fff9d6');
    titleGrad.addColorStop(0.5, '#f5c54e');
    titleGrad.addColorStop(1, '#ba791c');
    ctx.fillStyle = titleGrad;
    ctx.fillText('REALM CONQUERED', cx, panelY + 162);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#f5e8cc';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('The Ancient Guardian of Zone 50 has fallen!', cx, panelY + 190);

    // 3 Stat badges
    const pills = [
      { label: 'CHAMPION', val: this.className },
      { label: 'FINAL LEVEL', val: `${this.level}` },
      { label: 'REALMS CLEARED', val: '50 / 50' },
    ];
    const pGap = 10;
    const pW = (panelW - 48 - pGap * 2) / 3;
    const pY = panelY + 208;
    const pH = 54;
    pills.forEach((p, i) => {
      const px = panelX + 24 + i * (pW + pGap);
      ctx.beginPath();
      ctx.roundRect(px, pY, pW, pH, 8);
      ctx.fillStyle = 'rgba(10,12,24,0.62)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,196,82,0.42)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillStyle = '#c8b482';
      ctx.fillText(p.label, px + pW / 2, pY + 19);
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillStyle = '#fff3d0';
      ctx.fillText(p.val, px + pW / 2, pY + 40);
    });

    ctx.fillStyle = '#ded4ec';
    ctx.font = 'italic 14px Georgia, serif';
    ctx.fillText('Thank you for playing Tiny RPG!', cx, panelY + 292);

    if (this.t >= INPUT_DELAY) {
      const btn: Rect = { x: cx - 120, y: panelY + panelH - 58, w: 240, h: 38 };
      const hovered = !!ptr && inside(btn, ptr.x, ptr.y);
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 19);
      ctx.fillStyle = hovered ? 'rgba(228,174,58,0.95)' : 'rgba(64,50,24,0.92)';
      ctx.fill();
      ctx.strokeStyle = hovered ? '#fff0b2' : '#e5b74a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = hovered ? '#1b1206' : '#fff4cc';
      ctx.fillText('Return to Title', cx, btn.y + btn.h / 2 + 0.5);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
  }
}
