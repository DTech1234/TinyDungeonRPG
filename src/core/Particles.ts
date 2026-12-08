import type { Camera } from './Camera';

interface Particle {
  col: number;
  row: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  gravity: number;
}

interface BurstOptions {
  speed?: number;
  life?: number;
  size?: number;
  gravity?: number;
}

/** Small colored-square bursts (sparks, death poofs, pickup sparkle) - squares read as
 * pixel debris and match the flat pixel-art style better than soft circular particles. */
/** Hard cap on live particles - new bursts are trimmed once it's reached, so a flood of
 * hits at very high attack speed can't grow the per-frame cost without bound. */
const MAX_PARTICLES = 600;

export class ParticleSystem {
  private particles: Particle[] = [];

  burst(col: number, row: number, count: number, color: string, opts: BurstOptions = {}) {
    const speed = opts.speed ?? 2.2;
    const life = opts.life ?? 0.4;
    const size = opts.size ?? 4;
    const gravity = opts.gravity ?? 3;
    count = Math.min(count, MAX_PARTICLES - this.particles.length);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.5 + Math.random() * 0.5);
      this.particles.push({
        col,
        row,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life,
        maxLife: life,
        color,
        size: size * (0.6 + Math.random() * 0.8),
        gravity,
      });
    }
  }

  update(dt: number) {
    // Compacts in place (no new array each frame).
    let alive = 0;
    for (const p of this.particles) {
      p.col += p.vx * dt;
      p.row += p.vy * dt;
      p.vy += p.gravity * dt;
      p.life -= dt;
      if (p.life > 0) this.particles[alive++] = p;
    }
    this.particles.length = alive;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    for (const p of this.particles) {
      const { x, y } = camera.worldToScreen(p.col, p.row);
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }
}
