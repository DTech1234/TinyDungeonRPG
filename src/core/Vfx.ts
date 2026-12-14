import type { Camera } from './Camera';
import type { ParticleSystem } from './Particles';
import { ISO_HALF_W, TILE_SIZE } from './Grid';

/**
 * Combat VFX layer. Short-lived effects are plain objects ({layer, life, draw}) owned by
 * VfxSystem, which GameplayScene updates (frozen during hit-stop, like everything else) and
 * renders in three passes: 'under' (floor decals, before entities), 'over' (slashes/flashes,
 * after entities, inside the camera transform) and 'screen' (full-screen tints, after the camera).
 *
 * Adding an effect = one helper method that calls spawn() with a draw closure. Positions are
 * world tile coordinates plus an optional pixel offset (dy) so effects can sit at body height
 * instead of on the ground; the camera converts them to screen space every frame.
 */

/** Pixel offset from a hero's world point (tile centre) to the middle of its body. */
export const HERO_BODY_DY = -26;

const TAU = Math.PI * 2;

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/** Inverse of easeOutCubic - used to time hit sparks against an eased sweep. */
export function easeOutCubicInverse(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return 1 - Math.pow(1 - c, 1 / 3);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

type Layer = 'under' | 'over' | 'screen';

interface View {
  w: number;
  h: number;
}

interface Effect {
  layer: Layer;
  age: number;
  life: number;
  update?: (dt: number, age: number) => void;
  draw: (ctx: CanvasRenderingContext2D, camera: Camera, t: number, age: number, view: View) => void;
}

const tintCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

/** Flat-colour silhouette of a sprite, cached per (image, colour) - never re-built per frame. */
function tinted(img: HTMLImageElement | HTMLCanvasElement, color: string): HTMLCanvasElement | null {
  const srcW = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const srcH = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  if ((img instanceof HTMLImageElement && !img.complete) || srcW === 0) return null;
  let byColor = tintCache.get(img);
  if (!byColor) {
    byColor = new Map();
    tintCache.set(img, byColor);
  }
  let canvas = byColor.get(color);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = srcW;
    canvas.height = srcH;
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = color;
    c.fillRect(0, 0, canvas.width, canvas.height);
    byColor.set(color, canvas);
  }
  return canvas;
}

export interface SlashOptions {
  col: number;
  row: number;
  dy: number;
  /** Screen-space angle (radians, 0 = +x/right, +y = down) the sweep starts at. */
  start: number;
  /** Signed sweep in radians; sign sets the direction. 2*PI = full circle. */
  sweep: number;
  /** Outer radius of the crescent in pixels. */
  radius: number;
  thickness: number;
  /** Sweep time (eased with easeOutCubic - keep the weapon animation on the same curve). */
  duration: number;
  fade: number;
  /** Optional vertical squash (e.g. 0.56) so sweeps lie cleanly in 2:1 isometric perspective. */
  isoFlatten?: number;
  /** Visual color theme matching the ability or equipped weapon. */
  palette?: 'holy' | 'silver' | 'crimson' | 'emerald' | 'azure' | 'astral';
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.24, y - r * 0.24);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + r * 0.24, y + r * 0.24);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.24, y + r * 0.24);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - r * 0.24, y - r * 0.24);
  ctx.closePath();
  ctx.fill();
}

export interface GhostOptions {
  col: number;
  row: number;
  img: HTMLImageElement | HTMLCanvasElement;
  flip: boolean;
  w: number;
  h: number;
  /** Optional source rect for drawing a single cell from an 8-dir 3D sprite atlas. */
  sx?: number;
  sy?: number;
  sw?: number;
  sh?: number;
  /** Pixel offset from the world point down to the sprite's feet. */
  feetDy: number;
  color: string;
  alpha: number;
  life: number;
}

/** Active effects cap; the oldest effect is dropped first when more are spawned. */
const MAX_EFFECTS = 160;

export class VfxSystem {
  private effects: Effect[] = [];
  private delayed: { delay: number; fn: () => void }[] = [];
  private pendingHitStop = 0;

  constructor(
    private camera: Camera,
    private particles: ParticleSystem,
  ) {}

  // --- Plumbing ---

  private spawn(
    layer: Layer,
    life: number,
    draw: Effect['draw'],
    update?: Effect['update'],
  ) {
    if (this.effects.length >= MAX_EFFECTS) this.effects.shift();
    this.effects.push({ layer, age: 0, life, draw, update });
  }

  /** Runs fn after `delay` seconds of un-frozen gameplay time. */
  later(delay: number, fn: () => void) {
    if (delay <= 0) fn();
    else this.delayed.push({ delay, fn });
  }

  shake(magnitude: number, duration: number) {
    this.camera.shake(magnitude, duration);
  }

  /** Asks the scene to freeze gameplay updates; the longest request in a frame wins. */
  requestHitStop(seconds: number) {
    this.pendingHitStop = Math.max(this.pendingHitStop, seconds);
  }

  takeHitStop(): number {
    const v = this.pendingHitStop;
    this.pendingHitStop = 0;
    return v;
  }

  update(dt: number) {
    if (this.delayed.length > 0) {
      const due: (() => void)[] = [];
      this.delayed = this.delayed.filter((d) => {
        d.delay -= dt;
        if (d.delay <= 0) {
          due.push(d.fn);
          return false;
        }
        return true;
      });
      for (const fn of due) fn();
    }
    for (const e of this.effects) {
      e.age += dt;
      e.update?.(dt, e.age);
    }
    this.effects = this.effects.filter((e) => e.age < e.life);
  }

  render(ctx: CanvasRenderingContext2D, layer: Layer, view: View) {
    for (const e of this.effects) {
      if (e.layer !== layer) continue;
      ctx.save();
      e.draw(ctx, this.camera, e.age / e.life, e.age, view);
      ctx.restore();
    }
  }

  // --- Effects ---

  /** Multi-layered 16-bit fantasy crescent sweep: royal-blue/gold aura, crisp white blade edge,
   * and trailing diamond star sparkles, projected cleanly into 2:1 isometric perspective. */
  slash(o: SlashOptions) {
    const pal = o.palette ?? 'holy';
    const flatten = o.isoFlatten ?? 0.62;
    const sparks = Array.from({ length: Math.abs(o.sweep) > Math.PI * 1.5 ? 10 : 5 }, () => ({
      frac: rand(0.25, 0.98),
      rOff: rand(-o.thickness * 0.65, 4),
      size: rand(4, 9),
    }));
    this.spawn('over', o.duration + o.fade, (ctx, cam, _t, age) => {
      const progress = easeOutCubic(age / o.duration);
      const head = o.start + o.sweep * progress;
      const span = head - o.start;
      if (Math.abs(span) < 0.01) return;
      const fadeA = age > o.duration ? 1 - (age - o.duration) / o.fade : 1;
      const { x, y } = cam.worldToScreen(o.col, o.row);
      const cy = y + o.dy;
      const ccw = span < 0;
      const n = Math.max(3, Math.ceil(Math.abs(span) / 0.1));

      ctx.translate(x, cy);
      ctx.scale(1, flatten);
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < n; i++) {
        const a0 = o.start + (span * i) / n;
        const a1 = o.start + (span * (i + 1)) / n;
        const along = (i + 1) / n;
        const alpha = Math.pow(along, 1.45) * fadeA;
        if (alpha < 0.01) continue;
        const th = o.thickness * (0.14 + 0.86 * Math.pow(along, 0.78));

        // Outer vibrant energy wash matching the ability or equipped weapon tier
        if (pal === 'silver') {
          ctx.fillStyle = `rgba(${Math.round(lerp(130, 225, along))},${Math.round(lerp(185, 245, along))},255,${alpha * 0.72})`;
        } else if (pal === 'crimson') {
          ctx.fillStyle = `rgba(255,${Math.round(lerp(80, 210, along))},${Math.round(lerp(60, 140, along))},${alpha * 0.84})`;
        } else if (pal === 'emerald') {
          ctx.fillStyle = `rgba(${Math.round(lerp(70, 185, along))},${Math.round(lerp(220, 255, along))},${Math.round(lerp(110, 180, along))},${alpha * 0.8})`;
        } else if (pal === 'azure') {
          ctx.fillStyle = `rgba(${Math.round(lerp(65, 175, along))},${Math.round(lerp(185, 245, along))},255,${alpha * 0.84})`;
        } else if (pal === 'astral') {
          ctx.fillStyle = `rgba(${Math.round(lerp(185, 245, along))},${Math.round(lerp(95, 200, along))},255,${alpha * 0.86})`;
        } else {
          ctx.fillStyle = `rgba(${Math.round(lerp(245, 255, along))},${Math.round(lerp(195, 245, along))},${Math.round(lerp(95, 210, along))},${alpha * 0.82})`;
        }
        ctx.beginPath();
        ctx.arc(0, 0, o.radius, a0, a1, ccw);
        ctx.arc(0, 0, Math.max(1, o.radius - th), a1, a0, !ccw);
        ctx.closePath();
        ctx.fill();

        // Crisp razor-bright leading blade rim
        ctx.fillStyle = `rgba(255,255,248,${alpha * 0.92})`;
        ctx.beginPath();
        ctx.arc(0, 0, o.radius, a0, a1, ccw);
        ctx.arc(0, 0, Math.max(1, o.radius - th * 0.26), a1, a0, !ccw);
        ctx.closePath();
        ctx.fill();
      }

      // 4-point fantasy diamond star motes glittering in the blade's wake
      for (const sp of sparks) {
        if (sp.frac > progress) continue;
        const ang = o.start + o.sweep * sp.frac;
        const rr = Math.max(4, o.radius + sp.rOff);
        const sx = Math.cos(ang) * rr;
        const sy = Math.sin(ang) * rr;
        const sz = sp.size * fadeA;
        if (sz > 1) {
          drawFourPointStar(ctx, sx, sy, sz, pal === 'crimson' ? `rgba(255,235,160,${0.9 * fadeA})` : `rgba(255,255,240,${0.95 * fadeA})`);
        }
      }
    });
  }

  /** Directional spark burst for a melee hit: 4-point fantasy starburst, crisp streak sparks, and pixel debris. */
  impact(col: number, row: number, dy: number, angle: number, crit = false) {
    const count = crit ? 14 : 8;
    const sparks = Array.from({ length: count }, () => ({
      a: angle + rand(-0.9, 0.9),
      speed: rand(95, 215) * (crit ? 1.35 : 1),
      len: rand(8, 18) * (crit ? 1.3 : 1),
      cyan: Math.random() < 0.35,
    }));
    const life = crit ? 0.34 : 0.26;
    this.spawn('over', life, (ctx, cam, t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const cy = y + dy;
      ctx.globalCompositeOperation = 'lighter';
      if (age < 0.14) {
        const f = 1 - age / 0.14;
        const r = (crit ? 30 : 18) * (0.6 + 0.4 * f);
        const grad = ctx.createRadialGradient(x, cy, 0, x, cy, r);
        grad.addColorStop(0, `rgba(255,252,230,${0.95 * f})`);
        grad.addColorStop(0.5, `rgba(140,215,255,${0.45 * f})`);
        grad.addColorStop(1, 'rgba(255,200,90,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, cy, r, 0, TAU);
        ctx.fill();
        // Crisp 4-point JRPG hit star
        drawFourPointStar(ctx, x, cy, (crit ? 24 : 13) * f, `rgba(255,255,245,${0.95 * f})`);
      }
      if (crit && t < 0.65) {
        const f = 1 - t / 0.65;
        ctx.strokeStyle = `rgba(255,236,160,${f})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * TAU) / 8 + 0.2;
          ctx.moveTo(x + Math.cos(a) * 8, cy + Math.sin(a) * 8);
          ctx.lineTo(x + Math.cos(a) * (16 + 32 * (1 - f)), cy + Math.sin(a) * (16 + 32 * (1 - f)));
        }
        ctx.stroke();
      }
      ctx.lineCap = 'round';
      ctx.lineWidth = crit ? 3 : 2;
      for (const s of sparks) {
        const head = s.speed * easeOutCubic(age / life) * 0.45;
        const tail = Math.max(0, head - s.len * (1 - t));
        const cos = Math.cos(s.a);
        const sin = Math.sin(s.a);
        ctx.strokeStyle =
          t < 0.35
            ? `rgba(255,255,240,${1 - t})`
            : s.cyan
              ? `rgba(130,220,255,${1 - t})`
              : `rgba(255,208,95,${1 - t})`;
        ctx.beginPath();
        ctx.moveTo(x + cos * tail, cy + sin * tail);
        ctx.lineTo(x + cos * head, cy + sin * head);
        ctx.stroke();
      }
    });
    const pr = row + dy / TILE_SIZE;
    this.particles.burst(col, pr, crit ? 8 : 4, '#fff6d0', { speed: crit ? 3.2 : 2.4, life: 0.3, size: 3, gravity: 2 });
    this.particles.burst(col, pr, crit ? 8 : 4, '#8ed8ff', { speed: crit ? 3.6 : 2.6, life: 0.36, size: 3, gravity: 3 });
  }

  /** A tinted afterimage of a sprite frame (or atlas cell) that fades out in place. */
  ghost(o: GhostOptions) {
    const silhouette = tinted(o.img, o.color);
    if (!silhouette) return;
    this.spawn('under', o.life, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(o.col, o.row);
      ctx.globalAlpha = o.alpha * (1 - t);
      ctx.translate(x, y + o.feetDy);
      if (o.flip) ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = false;
      if (o.sx !== undefined && o.sy !== undefined && o.sw !== undefined && o.sh !== undefined) {
        ctx.drawImage(silhouette, o.sx, o.sy, o.sw, o.sh, -o.w / 2, -o.h + 6, o.w, o.h);
      } else {
        ctx.drawImage(silhouette, -o.w / 2, -o.h, o.w, o.h);
      }
    });
  }

  /** Blazing front Aegis shockwave cone surging ahead of the Paladin during a Charge dash,
   * paired with parted dust/turf wake puffs thrown to both sides of the travel lane. */
  chargeCone(fromCol: number, fromRow: number, toCol: number, toRow: number, duration: number, rank = 1) {
    const dx = toCol - fromCol;
    const dy = toRow - fromRow;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.25) return;
    const dirX = dx / dist;
    const dirY = dy / dist;
    const perpX = -dirY;
    const perpY = dirX;
    let wakeCarry = 0;
    const scale = [1.0, 1.22, 1.45][rank - 1] ?? 1.0;

    this.spawn(
      'over',
      duration + 0.14,
      (ctx, cam, _t, age) => {
        const p = easeOutCubic(Math.min(1, age / duration));
        const fade = age > duration ? Math.max(0, 1 - (age - duration) / 0.14) : 1;
        const curCol = fromCol + dx * p;
        const curRow = fromRow + dy * p;
        const { x, y } = cam.worldToScreen(curCol, curRow);
        const sd = cam.worldDirToScreen(dirX, dirY);
        const ang = Math.atan2(sd.y, sd.x);
        const cy = y + HERO_BODY_DY * 0.82;

        ctx.translate(x, cy);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = 'lighter';

        // Translucent forward Aegis cone wash
        const coneLen = 46 * scale;
        const coneHalf = 28 * scale;
        const grad = ctx.createLinearGradient(coneLen, 0, -18 * scale, 0);
        grad.addColorStop(0, `rgba(255,252,225,${0.85 * fade})`);
        grad.addColorStop(0.45, `rgba(115,212,255,${0.48 * fade})`);
        grad.addColorStop(1, 'rgba(255,205,90,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(coneLen, 0);
        ctx.lineTo(-18 * scale, -coneHalf);
        ctx.quadraticCurveTo(-4 * scale, 0, -18 * scale, coneHalf);
        ctx.closePath();
        ctx.fill();

        // Crisp double V-chevron shockwave arcs cutting through the air
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(255,248,200,${0.95 * fade})`;
        ctx.lineWidth = 3.2 * fade + 1;
        ctx.beginPath();
        ctx.moveTo(-6 * scale, -coneHalf * 0.82);
        ctx.quadraticCurveTo(coneLen * 0.65, -coneHalf * 0.32, coneLen, 0);
        ctx.quadraticCurveTo(coneLen * 0.65, coneHalf * 0.32, -6 * scale, coneHalf * 0.82);
        ctx.stroke();

        ctx.strokeStyle = `rgba(120,218,255,${0.85 * fade})`;
        ctx.lineWidth = 2.4 * fade + 0.8;
        ctx.beginPath();
        ctx.moveTo(-18 * scale, -coneHalf * 1.05);
        ctx.quadraticCurveTo(coneLen * 0.35, -coneHalf * 0.48, coneLen * 0.68, 0);
        ctx.quadraticCurveTo(coneLen * 0.35, coneHalf * 0.48, -18 * scale, coneHalf * 1.05);
        ctx.stroke();

        drawFourPointStar(ctx, coneLen * 0.88, 0, 12 * scale * fade, `rgba(255,255,245,${0.95 * fade})`);
      },
      (dt, age) => {
        if (age > duration) return;
        wakeCarry += dt * 42;
        const p = easeOutCubic(Math.min(1, age / duration));
        const cCol = fromCol + dx * p;
        const cRow = fromRow + dy * p;
        while (wakeCarry >= 1) {
          wakeCarry -= 1;
          for (const side of [-1, 1]) {
            this.particles.burst(
              cCol + perpX * side * 0.28,
              cRow + perpY * side * 0.28,
              1,
              Math.random() < 0.5 ? '#d9c89e' : '#8ed6ff',
              { speed: 1.35, life: 0.38, size: 4.2, gravity: 0 },
            );
          }
        }
      },
    );
  }

  /** Radial 2:1 isometric ground-crack impact ring with glowing energy fissures (Charge landing / heavy slams). */
  groundCrack(
    col: number,
    row: number,
    radiusTiles: number,
    life = 1.15,
    accentRgb: [number, number, number] = [255, 224, 130],
  ) {
    const R = Math.max(32, radiusTiles * ISO_HALF_W * Math.SQRT2);
    const fissureCount = 9;
    const fissures = Array.from({ length: fissureCount }, (_, i) => {
      const baseA = (i * TAU) / fissureCount + rand(-0.22, 0.22);
      const len = R * rand(0.68, 1.06);
      const midA = baseA + rand(-0.18, 0.18);
      const tipA = midA + rand(-0.22, 0.22);
      const branch = Math.random() < 0.65;
      const brA = midA + (Math.random() < 0.5 ? 1 : -1) * rand(0.28, 0.55);
      return { baseA, midA, tipA, len, branch, brA };
    });

    this.spawn('under', life, (ctx, cam, _t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const grow = easeOutCubic(Math.min(1, age / 0.14));
      const fade = age > life * 0.45 ? Math.max(0, 1 - (age - life * 0.45) / (life * 0.55)) : 1;
      ctx.translate(x, y + 6);
      ctx.scale(1, 0.5);

      // Dark earthen impact depression & jagged charcoal cracks (readable over bright sunlit grass!)
      const pit = ctx.createRadialGradient(0, 0, 2, 0, 0, R * 0.72 * grow);
      pit.addColorStop(0, `rgba(18,14,22,${0.46 * fade})`);
      pit.addColorStop(0.65, `rgba(24,18,28,${0.22 * fade})`);
      pit.addColorStop(1, 'rgba(18,14,22,0)');
      ctx.fillStyle = pit;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.72 * grow, 0, TAU);
      ctx.fill();

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Pass 1: dark carved rock crack strokes
      ctx.strokeStyle = `rgba(18,14,24,${0.78 * fade})`;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      for (const f of fissures) {
        const l = f.len * grow;
        const mx = Math.cos(f.midA) * (l * 0.54);
        const my = Math.sin(f.midA) * (l * 0.54);
        ctx.moveTo(Math.cos(f.baseA) * 6, Math.sin(f.baseA) * 6);
        ctx.lineTo(mx, my);
        ctx.lineTo(Math.cos(f.tipA) * l, Math.sin(f.tipA) * l);
        if (f.branch) {
          ctx.moveTo(mx, my);
          ctx.lineTo(mx + Math.cos(f.brA) * (l * 0.34), my + Math.sin(f.brA) * (l * 0.34));
        }
      }
      ctx.stroke();

      // Pass 2: glowing holy/azure energy seeping up through the fresh fissures
      const glowFade = Math.max(0, 1 - age / (life * 0.65));
      if (glowFade > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${accentRgb[0]},${accentRgb[1]},${accentRgb[2]},${0.85 * glowFade})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        for (const f of fissures) {
          const l = f.len * grow * 0.92;
          const mx = Math.cos(f.midA) * (l * 0.54);
          const my = Math.sin(f.midA) * (l * 0.54);
          ctx.moveTo(Math.cos(f.baseA) * 4, Math.sin(f.baseA) * 4);
          ctx.lineTo(mx, my);
          ctx.lineTo(Math.cos(f.tipA) * l, Math.sin(f.tipA) * l);
        }
        ctx.stroke();
      }
    });
  }

  /** Golden/azure crystalline barrier shatter burst when Shield Wall expires or detonates. */
  shieldShatter(col: number, row: number, radiusPx: number, rank = 1, burst = false) {
    const count = burst ? 22 : rank >= 2 ? 16 : 12;
    const shards = Array.from({ length: count }, (_, i) => {
      const a = (i * TAU) / count + rand(-0.22, 0.22);
      const speed = rand(90, 210) * (burst ? 1.35 : 1.0);
      return {
        a,
        speed,
        r0: radiusPx * rand(0.55, 0.98),
        z0: rand(8, 38),
        vz: rand(55, 135) * (burst ? 1.25 : 1.0),
        rot: rand(0, TAU),
        vrot: rand(-9, 9),
        size: rand(5, 10) * (burst ? 1.2 : 1.0),
        gold: i % 3 !== 0 || rank >= 3,
      };
    });
    const life = burst ? 0.62 : 0.48;
    this.spawn('over', life, (ctx, cam, t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const cy = y + HERO_BODY_DY;

      // Crisp initial shatter flash ring
      if (age < 0.16) {
        const f = 1 - age / 0.16;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const r = radiusPx * (0.95 + (1 - f) * 0.55);
        ctx.strokeStyle = burst ? `rgba(255,244,185,${0.95 * f})` : `rgba(150,225,255,${0.88 * f})`;
        ctx.lineWidth = 4 * f + 1;
        ctx.beginPath();
        ctx.arc(x, cy, r, 0, TAU);
        ctx.stroke();
        drawFourPointStar(ctx, x, cy, (burst ? 32 : 20) * f, `rgba(255,252,235,${0.9 * f})`);
        ctx.restore();
      }

      // Tumbling faceted glass/runic shards arcing outward and falling in 3D Z
      const fade = Math.max(0, 1 - Math.pow(t, 1.4));
      for (const s of shards) {
        const dist = s.r0 + s.speed * easeOutCubic(t) * 0.62;
        const sx = x + Math.cos(s.a) * dist;
        const syFlat = Math.sin(s.a) * dist * 0.56;
        const z = Math.max(-18, s.z0 + s.vz * age - 210 * age * age);
        const sy = y + 6 + syFlat - z;
        const sz = s.size * (0.65 + 0.35 * fade);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(s.rot + s.vrot * age);
        ctx.globalAlpha = fade * 0.92;
        // Faceted diamond-shard polygon
        ctx.fillStyle = s.gold ? '#ffe48a' : '#8fd8ff';
        ctx.strokeStyle = '#fffdf0';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.62, -sz * 0.15);
        ctx.lineTo(sz * 0.25, sz * 0.85);
        ctx.lineTo(-sz * 0.58, sz * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    });
    this.particles.burst(col, row, burst ? 16 : 8, rank >= 3 ? '#ffe482' : '#9edbff', {
      speed: burst ? 3.8 : 2.6,
      life: 0.45,
      size: 4,
      gravity: 2.2,
    });
  }

  /** Expanding outer radiant sword-wave shock crest & rune sparks layered over a Cleave 360° spin. */
  cleaveWave(
    col: number,
    row: number,
    radiusTiles: number,
    dy: number,
    palette: SlashOptions['palette'] = 'holy',
  ) {
    const R = radiusTiles * ISO_HALF_W * Math.SQRT2;
    const rgb: [number, number, number] =
      palette === 'crimson'
        ? [255, 110, 88]
        : palette === 'emerald'
          ? [110, 240, 145]
          : palette === 'azure' || palette === 'silver'
            ? [135, 220, 255]
            : palette === 'astral'
              ? [210, 140, 255]
              : [255, 224, 125];
    const sparks = Array.from({ length: 12 }, (_, i) => ({
      a: (i * TAU) / 12 + rand(-0.15, 0.15),
      rMult: rand(0.86, 1.08),
      size: rand(5, 9),
    }));

    this.spawn('over', 0.34, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const cy = y + dy;
      const e = easeOutCubic(t);
      const a = 1 - t;
      const rr = R * (0.72 + 0.36 * e);

      ctx.translate(x, cy);
      ctx.scale(1, 0.54);
      ctx.globalCompositeOperation = 'lighter';

      // Crisp luminous outer wave halo
      ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.9 * a})`;
      ctx.lineWidth = 6 * a + 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, TAU);
      ctx.stroke();

      // Razor-white inner blade crest
      ctx.strokeStyle = `rgba(255,255,245,${0.95 * a})`;
      ctx.lineWidth = 2.4 * a + 0.6;
      ctx.beginPath();
      ctx.arc(0, 0, rr * 0.94, 0, TAU);
      ctx.stroke();

      for (const sp of sparks) {
        const sx = Math.cos(sp.a + t * 0.7) * rr * sp.rMult;
        const sy = Math.sin(sp.a + t * 0.7) * rr * sp.rMult;
        drawFourPointStar(ctx, sx, sy, sp.size * a, `rgba(255,250,225,${0.92 * a})`);
      }
    });
  }

  /** Lingering 2:1 isometric ground scorch / cut groove carved onto the floor by Cleave. */
  cleaveScorch(
    col: number,
    row: number,
    radiusTiles: number,
    palette: SlashOptions['palette'] = 'holy',
    life = 1.45,
  ) {
    const R = radiusTiles * ISO_HALF_W * Math.SQRT2 * 0.92;
    const rgb: [number, number, number] =
      palette === 'crimson'
        ? [255, 96, 68]
        : palette === 'emerald'
          ? [95, 235, 130]
          : palette === 'azure' || palette === 'silver'
            ? [125, 215, 255]
            : palette === 'astral'
              ? [205, 130, 255]
              : [255, 206, 95];
    const scars = Array.from({ length: 10 }, (_, i) => ({
      a0: (i * TAU) / 10 + rand(-0.1, 0.1),
      span: rand(0.28, 0.48),
      rMult: rand(0.84, 1.04),
    }));

    this.spawn('under', life, (ctx, cam, _t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const drawProg = easeOutCubic(Math.min(1, age / 0.22));
      const fade = age > life * 0.45 ? Math.max(0, 1 - (age - life * 0.45) / (life * 0.55)) : 1;

      ctx.translate(x, y + 6);
      ctx.scale(1, 0.5);

      // Dark charred ground cut ring
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(20,14,18,${0.55 * fade})`;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      for (const s of scars) {
        const end = s.a0 + s.span * drawProg;
        ctx.moveTo(Math.cos(s.a0) * R * s.rMult, Math.sin(s.a0) * R * s.rMult);
        ctx.arc(0, 0, R * s.rMult, s.a0, end);
      }
      ctx.stroke();

      // Cooling glowing ember trace inside the scorch groove
      const emberFade = Math.max(0, 1 - age / (life * 0.72));
      if (emberFade > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.82 * emberFade})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (const s of scars) {
          const end = s.a0 + s.span * drawProg;
          ctx.moveTo(Math.cos(s.a0) * R * s.rMult, Math.sin(s.a0) * R * s.rMult);
          ctx.arc(0, 0, R * s.rMult, s.a0, end);
        }
        ctx.stroke();
      }
    });
  }

  /** Speed lines parallel to a dash in alternating azure and gold comet streaks. */
  speedStreaks(col: number, row: number, dirX: number, dirY: number, distance: number) {
    const px = -dirY;
    const py = dirX;
    const lines = Array.from({ length: 12 }, (_, idx) => ({
      along: rand(0, distance),
      side: rand(-0.6, 0.6),
      len: rand(0.75, 1.85),
      dy: rand(-46, 4),
      azure: idx % 2 === 0,
    }));
    this.spawn('over', 0.28, (ctx, cam, t) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const sd = cam.worldDirToScreen(dirX, dirY);
      const sdLen = Math.hypot(sd.x, sd.y) || 1;
      const ux = sd.x / sdLen;
      const uy = sd.y / sdLen;
      for (const l of lines) {
        const { x, y } = cam.worldToScreen(col + dirX * l.along + px * l.side, row + dirY * l.along + py * l.side);
        const len = l.len * TILE_SIZE * (1 - t * 0.55);
        ctx.strokeStyle = l.azure
          ? `rgba(125,215,255,${0.85 * (1 - t)})`
          : `rgba(255,232,140,${0.9 * (1 - t)})`;
        ctx.lineWidth = l.azure ? 2.5 : 3;
        ctx.beginPath();
        ctx.moveTo(x, y + l.dy);
        ctx.lineTo(x - ux * len, y + l.dy - uy * len);
        ctx.stroke();
      }
    });
  }

  dust(col: number, row: number, dirX: number, dirY: number) {
    for (const color of ['#cdbd9a', '#9c8f78']) {
      this.particles.burst(col - dirX * 0.2, row - dirY * 0.2, 5, color, { speed: 1.5, life: 0.5, size: 7, gravity: 0 });
    }
  }

  /** Shield-bash impact where a Charge lands: directional royal-blue & gold Aegis shockwave crest + ground ripple. */
  shieldBash(col: number, row: number, dirX: number, dirY: number, scale = 1) {
    const cx = col + dirX * 0.55;
    const cy = row + dirY * 0.55;
    this.spawn('over', 0.32, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(cx, cy);
      const sd = cam.worldDirToScreen(dirX, dirY);
      const ang = Math.atan2(sd.y, sd.x);
      const by = y + HERO_BODY_DY * 0.8;
      const e = easeOutCubic(t);
      const a = 1 - t;

      ctx.globalCompositeOperation = 'lighter';

      // Bright impact glow
      const r = (28 + 44 * e) * scale;
      const grad = ctx.createRadialGradient(x, by, 0, x, by, r);
      grad.addColorStop(0, `rgba(255,250,220,${0.88 * a})`);
      grad.addColorStop(0.45, `rgba(110,205,255,${0.55 * a})`);
      grad.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, by, r, 0, TAU);
      ctx.fill();

      // Directional twin Aegis energy arcs surging in the Charge travel direction
      ctx.save();
      ctx.translate(x, by);
      ctx.rotate(ang);
      const waveR = (20 + 36 * e) * scale;
      ctx.strokeStyle = `rgba(120,215,255,${0.95 * a})`;
      ctx.lineWidth = 5 * a + 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-8 * scale, 0, waveR, -0.95, 0.95);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255,234,140,${0.95 * a})`;
      ctx.lineWidth = 3 * a + 1;
      ctx.beginPath();
      ctx.arc(-14 * scale, 0, waveR * 0.78, -0.8, 0.8);
      ctx.stroke();
      ctx.restore();

      // Central 4-point holy starburst flash
      drawFourPointStar(ctx, x, by, (22 + 12 * e) * scale * a, `rgba(255,252,235,${0.95 * a})`);
    });
  }

  /** Carved glowing cathedral floor sigil: dark stone-etched base + luminous gold concentric rings,
   * rotating sacred rune ticks, cardinal sanctuary blades, and inner diamond projected flat onto 2:1 iso ground. */
  glyph(col: number, row: number, radiusTiles: number, life = 1.3) {
    const R = radiusTiles * ISO_HALF_W * Math.SQRT2;
    const fadeStart = life * 0.55;
    this.spawn('under', life, (ctx, cam, _t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const grow = easeOutCubic(age / 0.26);
      const a = age > fadeStart ? 1 - (age - fadeStart) / (life - fadeStart) : 1;
      const r = R * grow;
      if (r < 2) return;
      ctx.translate(x, y + 4);
      ctx.scale(1, 0.5);

      // Subtle carved dark-bronze trench beneath the gold lines so the sigil pops even over bright sunlit grass
      ctx.strokeStyle = `rgba(38,24,10,${0.48 * a})`;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.54, 0, TAU);
      ctx.stroke();

      ctx.globalCompositeOperation = 'lighter';
      const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      fill.addColorStop(0, `rgba(255,235,160,${0.36 * a})`);
      fill.addColorStop(0.65, `rgba(255,198,85,${0.14 * a})`);
      fill.addColorStop(1, `rgba(255,180,60,${0.05 * a})`);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();

      const ring = (rr: number, lw: number, alpha: number) => {
        ctx.strokeStyle = `rgba(255,228,135,${alpha * a})`;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, TAU);
        ctx.stroke();
      };
      ring(r, 3.8, 0.96);
      ring(r * 0.86, 2.2, 0.78);
      ring(r * 0.54, 2.6, 0.84);

      // Rotating sacred cathedral rune ticks
      const rot = age * 0.52;
      ctx.strokeStyle = `rgba(255,244,185,${0.9 * a})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const ang = rot + (i * TAU) / 24;
        const inner = i % 3 === 0 ? 0.72 : 0.80;
        ctx.moveTo(Math.cos(ang) * r * inner, Math.sin(ang) * r * inner);
        ctx.lineTo(Math.cos(ang) * r * 0.92, Math.sin(ang) * r * 0.92);
      }
      ctx.stroke();

      // Counter-rotating cathedral cross blades + 8-point rose star
      const cr = -age * 0.32;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = cr + (i * TAU) / 4;
        ctx.moveTo(Math.cos(ang) * r * 0.12, Math.sin(ang) * r * 0.12);
        ctx.lineTo(Math.cos(ang) * r * 0.84, Math.sin(ang) * r * 0.84);
      }
      ctx.stroke();
      ctx.lineWidth = 2.2;
      for (let sq = 0; sq < 2; sq++) {
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const ang = cr + (i * TAU) / 4 + (sq * Math.PI) / 4;
          const px = Math.cos(ang) * r * 0.54;
          const py = Math.sin(ang) * r * 0.54;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // 4 cardinal glowing sanctuary diamonds
      for (let i = 0; i < 4; i++) {
        const ang = cr + (i * TAU) / 4;
        drawFourPointStar(ctx, Math.cos(ang) * r * 0.93, Math.sin(ang) * r * 0.93, 9 * a, `rgba(255,252,225,${0.92 * a})`);
      }
    });
  }

  /** Vertical skyfall pillar of holy light with ascending halo ring and radiant starburst flare. */
  pillar(col: number, row: number, scale = 1) {
    this.spawn('over', 0.68, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const baseY = y + 8;
      const height = 360 * scale * easeOutCubic(t * 3.2);
      const a = (1 - t) * (1 - t);
      const grad = ctx.createLinearGradient(0, baseY, 0, baseY - height);
      grad.addColorStop(0, `rgba(255,246,205,${0.92 * a})`);
      grad.addColorStop(0.5, `rgba(255,222,120,${0.62 * a})`);
      grad.addColorStop(1, 'rgba(255,210,100,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = grad;
      for (const [w, k] of [[1.15, 0.42], [0.68, 0.65], [0.3, 0.95]] as const) {
        const bw = 62 * scale * w * (1 - t * 0.65);
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.moveTo(x - bw / 2, baseY);
        ctx.lineTo(x - bw * 0.22, baseY - height);
        ctx.lineTo(x + bw * 0.22, baseY - height);
        ctx.lineTo(x + bw / 2, baseY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // Ascending golden shockwave ring climbing up the skyfall beam
      const ringY = baseY - height * 0.55 * easeOutCubic(t);
      const ringR = (26 + 24 * t) * scale;
      ctx.strokeStyle = `rgba(255,244,185,${0.85 * a})`;
      ctx.lineWidth = 3 * a + 1;
      ctx.beginPath();
      ctx.ellipse(x, ringY, ringR, ringR * 0.45, 0, 0, TAU);
      ctx.stroke();

      // Radiant 4-point holy flare at the impact point
      drawFourPointStar(ctx, x, baseY - 10, 34 * scale * a, `rgba(255,252,230,${0.95 * a})`);
    });
  }

  /** Light motes drifting up over a disc for `duration` seconds (rendered by the shared particle system). */
  motes(col: number, row: number, radiusTiles: number, duration = 1.0, density = 1) {
    let carry = 0;
    this.spawn(
      'over',
      duration,
      () => {},
      (dt) => {
        carry += dt * 46 * density;
        while (carry >= 1) {
          carry -= 1;
          const a = rand(0, TAU);
          const d = Math.sqrt(Math.random()) * radiusTiles * 0.95;
          this.particles.burst(col + Math.cos(a) * d, row + Math.sin(a) * d, 1, Math.random() < 0.5 ? '#ffe9a0' : '#fff6d8', {
            speed: 0.12,
            life: rand(0.7, 1.2),
            size: 3,
            gravity: -1.5,
          });
        }
      },
    );
  }

  /** A thin expanding ring on the isometric floor (stun radius, shockwave, burst), `life` seconds. */
  ring(col: number, row: number, radiusTiles: number, life = 0.3, rgb: [number, number, number] = [255, 226, 140]) {
    const R = radiusTiles * ISO_HALF_W * Math.SQRT2;
    this.spawn('under', life, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const r = R * easeOutCubic(t);
      const a = 1 - t;
      ctx.translate(x, y);
      ctx.scale(1, 0.5);
      ctx.globalCompositeOperation = 'lighter';
      const fill = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r);
      fill.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      fill.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.3 * a})`);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.9 * a})`;
      ctx.lineWidth = 3.5 * a + 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
    });
  }

  /** Short streaks racing in toward a centre on the 2:1 isometric plane - Cleave pull-in VFX. */
  inwardStreaks(col: number, row: number, radiusTiles: number, dy: number, count = 10) {
    const R = radiusTiles * ISO_HALF_W * Math.SQRT2;
    const lines = Array.from({ length: count }, (_, i) => ({
      a: (i * TAU) / count + rand(-0.25, 0.25),
      len: rand(0.32, 0.55) * R,
    }));
    this.spawn('over', 0.24, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const cy = y + dy;
      ctx.translate(x, cy);
      ctx.scale(1, 0.56);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.6;
      for (const l of lines) {
        const head = R * (1 - easeOutCubic(t)) + 10;
        const tail = Math.min(R, head + l.len * (1 - t));
        ctx.strokeStyle = `rgba(180,230,255,${0.88 * (1 - t)})`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(l.a) * head, Math.sin(l.a) * head);
        ctx.lineTo(Math.cos(l.a) * tail, Math.sin(l.a) * tail);
        ctx.stroke();
      }
    });
  }

  /** Soft full-screen colour wash that swells and fades - kept low so it reads as warmth, not a flash. */
  tint(r: number, g: number, b: number, peak: number, life: number) {
    this.spawn('screen', life, (ctx, _cam, _t, age, view) => {
      const env = age < 0.08 ? age / 0.08 : Math.pow(1 - (age - 0.08) / (life - 0.08), 1.5);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${r},${g},${b},${peak * Math.max(0, env)})`;
      ctx.fillRect(0, 0, view.w, view.h);
    });
  }

  /** Healing aura that follows `anchor` (the live player), plus a few rising sparkles. */
  healGlow(anchor: { col: number; row: number }) {
    let carry = 0;
    this.spawn(
      'over',
      0.9,
      (ctx, cam, t) => {
        const { x, y } = cam.worldToScreen(anchor.col, anchor.row);
        const cy = y + HERO_BODY_DY;
        const a = Math.sin(Math.PI * Math.min(1, t * 1.15));
        const r = 58 - 10 * t;
        const grad = ctx.createRadialGradient(x, cy, 4, x, cy, r);
        grad.addColorStop(0, `rgba(190,255,190,${0.5 * a})`);
        grad.addColorStop(0.6, `rgba(255,230,140,${0.22 * a})`);
        grad.addColorStop(1, 'rgba(255,230,140,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, cy, r, 0, TAU);
        ctx.fill();
      },
      (dt, age) => {
        if (age > 0.6) return;
        carry += dt * 22;
        while (carry >= 1) {
          carry -= 1;
          this.particles.burst(anchor.col + rand(-0.4, 0.4), anchor.row + rand(-0.2, 0.3), 1, Math.random() < 0.5 ? '#8be9a8' : '#ffe082', {
            speed: 0.1,
            life: 0.7,
            size: 3,
            gravity: -2.2,
          });
        }
      },
    );
  }

  /** Floating text that rises and fades (same motion as DamageNumber) - used for heal amounts. */
  floatText(col: number, row: number, text: string, color: string) {
    this.spawn('over', 0.9, (ctx, cam, t) => {
      const { x, y: baseY } = cam.worldToScreen(col, row);
      const y = baseY - 28 - t * 44;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(text, x + 1, y + 1);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    });
  }
}

export interface DomeRipple {
  angle: number;
  age: number;
}

export const DOME_RIPPLE_LIFE = 0.45;

/**
 * Shield Wall bubble drawn around a hero: translucent gold dome with a facet hexagon, edge
 * highlight, a slow diagonal shimmer sweep, and ripples where hits landed. Called from the
 * player's render (not a VfxSystem effect) because it has to follow knockback and fade with the buff.
 */
export function drawShieldDome(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  o: { time: number; alpha: number; scale: number; ripples: DomeRipple[]; rank?: number },
) {
  const R = r * o.scale;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));

  const body = ctx.createRadialGradient(cx, cy, R * 0.25, cx, cy, R);
  body.addColorStop(0, 'rgba(255,215,120,0.03)');
  body.addColorStop(1, 'rgba(255,200,90,0.3)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();

  const rank = o.rank ?? 2;
  const [tr, tg, tb] = rank <= 1 ? [100, 185, 255] : rank === 2 ? [130, 205, 255] : [255, 245, 205];
  const wash = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  wash.addColorStop(0, `rgba(${tr},${tg},${tb},0.03)`);
  wash.addColorStop(1, `rgba(${tr},${tg},${tb},0.28)`);
  ctx.fillStyle = wash;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();

  // Isometric rotating sacred runic ground ring anchored around the hero's feet
  const groundY = cy + R * 0.62;
  ctx.save();
  ctx.translate(cx, groundY);
  ctx.scale(1, 0.5);
  ctx.strokeStyle = rank >= 3 ? 'rgba(255,244,185,0.92)' : 'rgba(130,210,255,0.88)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.98, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,125,0.68)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.78, 0, TAU);
  ctx.stroke();
  // 12 etched rotating sacred runes between the outer and inner ground circles
  ctx.strokeStyle = rank >= 3 ? 'rgba(255,250,210,0.92)' : 'rgba(255,232,145,0.84)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = -o.time * 1.1 + (i * TAU) / 12;
    const ca = Math.cos(a), sa = Math.sin(a);
    const tx = -sa, ty = ca;
    const r0 = R * 0.80, r1 = R * 0.97;
    ctx.moveTo(ca * r0, sa * r0);
    ctx.lineTo(ca * r1, sa * r1);
    // Stylized rune cross-tick on every even spoke
    if (i % 2 === 0) {
      const rm = R * 0.89;
      ctx.moveTo(ca * rm - tx * 3.5, sa * rm - ty * 3.5);
      ctx.lineTo(ca * rm + tx * 3.5, sa * rm + ty * 3.5);
    }
  }
  ctx.stroke();
  ctx.restore();

  // 3 orbiting golden-cyan Aegis light motes circling the barrier
  for (let i = 0; i < 3; i++) {
    const a = o.time * 2.1 + (i * TAU) / 3;
    const mx = cx + Math.cos(a) * (R * 1.04);
    const my = cy + Math.sin(a) * (R * 0.42);
    drawFourPointStar(ctx, mx, my, rank >= 3 ? 6 : 4.5, rank >= 3 ? 'rgba(255,250,210,0.95)' : 'rgba(165,230,255,0.95)');
  }

  const rot = o.time * 0.15;
  ctx.strokeStyle = 'rgba(255,232,160,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * TAU) / 6;
    const px = cx + Math.cos(a) * R * 0.74;
    const py = cy + Math.sin(a) * R * 0.74;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * TAU) / 6;
    ctx.moveTo(cx + Math.cos(a) * R * 0.74, cy + Math.sin(a) * R * 0.74);
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
  }
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-0.6);
  const sweep = ((o.time * 0.55) % 1.7) - 0.35;
  const bx = -R + 2 * R * sweep;
  const band = ctx.createLinearGradient(bx - R * 0.3, 0, bx + R * 0.3, 0);
  band.addColorStop(0, 'rgba(255,255,255,0)');
  band.addColorStop(0.5, 'rgba(255,250,225,0.32)');
  band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band;
  ctx.fillRect(bx - R * 0.3, -R, R * 0.6, R * 2);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,225,140,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,240,0.9)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, R - 1, -2.7, -1.6);
  ctx.stroke();

  for (const rp of o.ripples) {
    const t = rp.age / DOME_RIPPLE_LIFE;
    if (t >= 1) continue;
    const f = 1 - t;
    const half = 0.25 + t * 0.9;
    ctx.strokeStyle = `rgba(255,250,225,${f})`;
    ctx.lineWidth = 5 * f + 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, rp.angle - half, rp.angle + half);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,215,120,${f * 0.7})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R * (1 - 0.14 * t), rp.angle - half * 0.8, rp.angle + half * 0.8);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,255,240,${f})`;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(rp.angle) * R, cy + Math.sin(rp.angle) * R, 7 * f + 1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
