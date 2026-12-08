import type { Camera } from './Camera';
import type { ParticleSystem } from './Particles';
import { TILE_SIZE } from './Grid';
import { skillIcon } from './Icons';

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
}

export interface GhostOptions {
  col: number;
  row: number;
  img: HTMLImageElement | HTMLCanvasElement;
  flip: boolean;
  w: number;
  h: number;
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

  /** Additive crescent sweep: white-hot at the leading edge, tapering and fading to warm gold behind it. */
  slash(o: SlashOptions) {
    this.spawn('over', o.duration + o.fade, (ctx, cam, _t, age) => {
      const head = o.start + o.sweep * easeOutCubic(age / o.duration);
      const span = head - o.start;
      if (Math.abs(span) < 0.01) return;
      const fadeA = age > o.duration ? 1 - (age - o.duration) / o.fade : 1;
      const { x, y } = cam.worldToScreen(o.col, o.row);
      const cy = y + o.dy;
      const ccw = span < 0;
      const n = Math.max(2, Math.ceil(Math.abs(span) / 0.1));
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const a0 = o.start + (span * i) / n;
        const a1 = o.start + (span * (i + 1)) / n;
        const along = (i + 1) / n;
        const alpha = Math.pow(along, 1.6) * fadeA * 0.9;
        if (alpha < 0.01) continue;
        const th = o.thickness * (0.12 + 0.88 * Math.pow(along, 0.8));
        const g = Math.round(lerp(190, 250, along));
        const b = Math.round(lerp(80, 245, Math.pow(along, 1.5)));
        ctx.fillStyle = `rgba(255,${g},${b},${alpha})`;
        ctx.beginPath();
        ctx.arc(x, cy, o.radius, a0, a1, ccw);
        ctx.arc(x, cy, Math.max(1, o.radius - th), a1, a0, !ccw);
        ctx.closePath();
        ctx.fill();
      }
    });
  }

  /** Directional spark burst for a melee hit: streak sparks, pixel debris, a flash and (crit) a starburst. */
  impact(col: number, row: number, dy: number, angle: number, crit = false) {
    const count = crit ? 14 : 8;
    const sparks = Array.from({ length: count }, () => ({
      a: angle + rand(-0.9, 0.9),
      speed: rand(90, 210) * (crit ? 1.35 : 1),
      len: rand(8, 18) * (crit ? 1.3 : 1),
    }));
    const life = crit ? 0.34 : 0.26;
    this.spawn('over', life, (ctx, cam, t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const cy = y + dy;
      ctx.globalCompositeOperation = 'lighter';
      if (age < 0.1) {
        const f = 1 - age / 0.1;
        const r = (crit ? 26 : 16) * (0.6 + 0.4 * f);
        const grad = ctx.createRadialGradient(x, cy, 0, x, cy, r);
        grad.addColorStop(0, `rgba(255,250,220,${0.9 * f})`);
        grad.addColorStop(1, 'rgba(255,200,90,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, cy, r, 0, TAU);
        ctx.fill();
      }
      if (crit && t < 0.6) {
        const f = 1 - t / 0.6;
        ctx.strokeStyle = `rgba(255,236,170,${f})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * TAU) / 8 + 0.2;
          ctx.moveTo(x + Math.cos(a) * 8, cy + Math.sin(a) * 8);
          ctx.lineTo(x + Math.cos(a) * (14 + 30 * (1 - f)), cy + Math.sin(a) * (14 + 30 * (1 - f)));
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
        ctx.strokeStyle = t < 0.4 ? `rgba(255,255,235,${1 - t})` : `rgba(255,205,100,${1 - t})`;
        ctx.beginPath();
        ctx.moveTo(x + cos * tail, cy + sin * tail);
        ctx.lineTo(x + cos * head, cy + sin * head);
        ctx.stroke();
      }
    });
    const pr = row + dy / TILE_SIZE;
    this.particles.burst(col, pr, crit ? 8 : 4, '#fff6d0', { speed: crit ? 3.2 : 2.4, life: 0.3, size: 3, gravity: 2 });
    this.particles.burst(col, pr, crit ? 8 : 4, '#ffd54f', { speed: crit ? 3.6 : 2.6, life: 0.36, size: 3, gravity: 3 });
  }

  /** A tinted afterimage of a sprite frame that fades out in place. */
  ghost(o: GhostOptions) {
    const silhouette = tinted(o.img, o.color);
    if (!silhouette) return;
    this.spawn('under', o.life, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(o.col, o.row);
      ctx.globalAlpha = o.alpha * (1 - t);
      ctx.translate(x, y + o.feetDy);
      if (o.flip) ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(silhouette, -o.w / 2, -o.h, o.w, o.h);
    });
  }

  /** Speed lines parallel to a dash, spread across its width. */
  speedStreaks(col: number, row: number, dirX: number, dirY: number, distance: number) {
    const px = -dirY;
    const py = dirX;
    const lines = Array.from({ length: 9 }, () => ({
      along: rand(0, distance),
      side: rand(-0.55, 0.55),
      len: rand(0.7, 1.7),
      dy: rand(-40, 6),
    }));
    this.spawn('over', 0.24, (ctx, cam, t) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const l of lines) {
        const { x, y } = cam.worldToScreen(col + dirX * l.along + px * l.side, row + dirY * l.along + py * l.side);
        const len = l.len * TILE_SIZE * (1 - t * 0.6);
        ctx.strokeStyle = `rgba(255,240,190,${0.8 * (1 - t)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y + l.dy);
        ctx.lineTo(x - dirX * len, y + l.dy - dirY * len);
        ctx.stroke();
      }
    });
  }

  dust(col: number, row: number, dirX: number, dirY: number) {
    for (const color of ['#cdbd9a', '#9c8f78']) {
      this.particles.burst(col - dirX * 0.2, row - dirY * 0.2, 5, color, { speed: 1.5, life: 0.5, size: 7, gravity: 0 });
    }
  }

  /** Shield-bash flash where a charge lands: a bright pop with the shield icon slamming in. */
  shieldBash(col: number, row: number, dirX: number, dirY: number, scale = 1) {
    const shield = skillIcon('paladin', 'W');
    const cx = col + dirX * 0.65;
    const cy = row + dirY * 0.65;
    this.spawn('over', 0.24, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(cx, cy);
      const by = y + HERO_BODY_DY * 0.7;
      ctx.globalCompositeOperation = 'lighter';
      const r = (26 + 40 * easeOutCubic(t)) * scale;
      const grad = ctx.createRadialGradient(x, by, 0, x, by, r);
      grad.addColorStop(0, `rgba(255,248,215,${0.85 * (1 - t)})`);
      grad.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, by, r, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      if (shield.complete && shield.naturalWidth > 0) {
        const size = 16 * lerp(4.4, 3.2, easeOutCubic(t * 2)) * scale;
        ctx.globalAlpha = Math.min(1, 2 * (1 - t));
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(shield, x - size / 2, by - size / 2, size, size);
      }
    });
  }

  /** Floor glyph: concentric rings, rune ticks and a cross that expands to `radiusTiles`, lingers, then fades. */
  glyph(col: number, row: number, radiusTiles: number, life = 1.3) {
    const R = radiusTiles * TILE_SIZE;
    const fadeStart = life * 0.55;
    this.spawn('under', life, (ctx, cam, _t, age) => {
      const { x, y } = cam.worldToScreen(col, row);
      const grow = easeOutCubic(age / 0.28);
      const a = age > fadeStart ? 1 - (age - fadeStart) / (life - fadeStart) : 1;
      const r = R * grow;
      if (r < 2) return;
      ctx.globalCompositeOperation = 'lighter';
      const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, `rgba(255,225,140,${0.3 * a})`);
      fill.addColorStop(1, `rgba(255,200,90,${0.06 * a})`);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();

      const ring = (rr: number, lw: number, alpha: number) => {
        ctx.strokeStyle = `rgba(255,222,130,${alpha * a})`;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, TAU);
        ctx.stroke();
      };
      ring(r, 3, 0.95);
      ring(r * 0.84, 1.5, 0.7);
      ring(r * 0.5, 2, 0.8);

      const rot = age * 0.5;
      ctx.strokeStyle = `rgba(255,236,170,${0.85 * a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const ang = rot + (i * TAU) / 24;
        const inner = i % 3 === 0 ? 0.74 : 0.8;
        ctx.moveTo(x + Math.cos(ang) * r * inner, y + Math.sin(ang) * r * inner);
        ctx.lineTo(x + Math.cos(ang) * r * 0.9, y + Math.sin(ang) * r * 0.9);
      }
      ctx.stroke();

      const cr = -age * 0.3;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = cr + (i * TAU) / 4;
        ctx.moveTo(x + Math.cos(ang) * r * 0.1, y + Math.sin(ang) * r * 0.1);
        ctx.lineTo(x + Math.cos(ang) * r * 0.5, y + Math.sin(ang) * r * 0.5);
      }
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = cr + (i * TAU) / 4 + Math.PI / 4;
        const px = x + Math.cos(ang) * r * 0.5;
        const py = y + Math.sin(ang) * r * 0.5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    });
  }

  /** Vertical column of light that bursts up from the ground and narrows away. */
  pillar(col: number, row: number, scale = 1) {
    this.spawn('over', 0.6, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const baseY = y + 8;
      const height = 330 * scale * easeOutCubic(t * 3);
      const a = (1 - t) * (1 - t);
      const grad = ctx.createLinearGradient(0, baseY, 0, baseY - height);
      grad.addColorStop(0, `rgba(255,240,190,${0.85 * a})`);
      grad.addColorStop(1, 'rgba(255,215,120,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = grad;
      for (const [w, k] of [[1, 0.45], [0.62, 0.6], [0.3, 0.9]] as const) {
        const bw = 56 * scale * w * (1 - t * 0.7);
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.moveTo(x - bw / 2, baseY);
        ctx.lineTo(x - bw * 0.15, baseY - height);
        ctx.lineTo(x + bw * 0.15, baseY - height);
        ctx.lineTo(x + bw / 2, baseY);
        ctx.closePath();
        ctx.fill();
      }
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

  /** A thin expanding ring on the floor (stun radius, shockwave, burst), `life` seconds. */
  ring(col: number, row: number, radiusTiles: number, life = 0.3, rgb: [number, number, number] = [255, 226, 140]) {
    const R = radiusTiles * TILE_SIZE;
    this.spawn('under', life, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const r = R * easeOutCubic(t);
      const a = 1 - t;
      ctx.globalCompositeOperation = 'lighter';
      const fill = ctx.createRadialGradient(x, y, r * 0.6, x, y, r);
      fill.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      fill.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.3 * a})`);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.9 * a})`;
      ctx.lineWidth = 3 * a + 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
    });
  }

  /** Short streaks racing in toward a centre - the visual for Cleave pulling enemies in. */
  inwardStreaks(col: number, row: number, radiusTiles: number, dy: number, count = 8) {
    const lines = Array.from({ length: count }, (_, i) => ({
      a: (i * TAU) / count + rand(-0.3, 0.3),
      len: rand(0.35, 0.6) * radiusTiles * TILE_SIZE,
    }));
    const R = radiusTiles * TILE_SIZE;
    this.spawn('over', 0.22, (ctx, cam, t) => {
      const { x, y } = cam.worldToScreen(col, row);
      const cy = y + dy;
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2;
      for (const l of lines) {
        const head = R * (1 - easeOutCubic(t)) + 6;
        const tail = Math.min(R, head + l.len * (1 - t));
        ctx.strokeStyle = `rgba(235,240,255,${0.8 * (1 - t)})`;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(l.a) * head, cy + Math.sin(l.a) * head);
        ctx.lineTo(x + Math.cos(l.a) * tail, cy + Math.sin(l.a) * tail);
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
      const { x, y } = cam.worldToScreen(col, row - t * 0.9);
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
  if (rank !== 2) {
    // Rank tint: blue at rank 1, white-gold at rank 3 (rank 2 is the plain blue-gold dome).
    const [tr, tg, tb] = rank <= 1 ? [110, 170, 255] : [255, 250, 225];
    const wash = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    wash.addColorStop(0, `rgba(${tr},${tg},${tb},0.02)`);
    wash.addColorStop(1, `rgba(${tr},${tg},${tb},0.28)`);
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();
  } else {
    const wash = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    wash.addColorStop(0, 'rgba(130,180,255,0.02)');
    wash.addColorStop(1, 'rgba(130,180,255,0.16)');
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();
  }
  if (rank >= 2) {
    // Rotating rune ring along the dome base.
    ctx.strokeStyle = 'rgba(255,236,170,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = -o.time * 0.9 + (i * TAU) / 12;
      ctx.moveTo(cx + Math.cos(a) * R * 0.86, cy + R * 0.5 + Math.sin(a) * R * 0.2);
      ctx.lineTo(cx + Math.cos(a + 0.12) * R * 0.86, cy + R * 0.5 + Math.sin(a + 0.12) * R * 0.2);
    }
    ctx.stroke();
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
