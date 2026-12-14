import type { Camera } from './Camera';
import type { BiomeId } from '../world/Biomes';

type ParticleKind = 'spark' | 'mote' | 'puff';

interface Particle {
  col: number;
  row: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  zGravity: number;
  drag: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: ParticleKind;
}

interface BurstOptions {
  speed?: number;
  life?: number;
  size?: number;
  gravity?: number;
}

const BIOME_FOOTSTEP_PALETTE: Record<BiomeId, string[]> = {
  plains: ['#c8b382', '#d7c69a', '#6eb848', '#8ad256'],
  forest: ['#5d8b46', '#7ba852', '#a88454', '#c9a66b'],
  cave: ['#7e8aa0', '#9aa6bc', '#66d9ef', '#596378'],
  dungeon: ['#9d988c', '#b7b0a1', '#7a756b'],
};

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

    const kind: ParticleKind = gravity < 0 ? 'mote' : gravity === 0 ? 'puff' : 'spark';
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.65);
      const z = kind === 'puff' ? 3 + Math.random() * 6 : 12 + Math.random() * 14;
      const vz =
        kind === 'mote'
          ? 24 + Math.random() * 28
          : kind === 'puff'
            ? 14 + Math.random() * 16
            : 44 + Math.random() * 52;
      const zGravity =
        kind === 'mote'
          ? Math.abs(gravity) * 16
          : kind === 'puff'
            ? -22
            : -Math.max(1.5, gravity) * 68;
      this.particles.push({
        col,
        row,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        z,
        vz,
        zGravity,
        drag: kind === 'puff' ? 4.2 : kind === 'mote' ? 2.4 : 3.2,
        life: life * (0.78 + Math.random() * 0.4),
        maxLife: life,
        color,
        size: size * (0.55 + Math.random() * 0.55),
        kind,
      });
    }
  }

  /** Biome-matched dust/grass/leaf/crystal puffs kicked up slightly behind a planted foot. */
  footstep(col: number, row: number, biome: BiomeId, moveX = 0, moveY = 0, heavy = false) {
    const palette = BIOME_FOOTSTEP_PALETTE[biome];
    const count = Math.min(heavy ? 5 : 3, MAX_PARTICLES - this.particles.length);
    const baseAngle = Math.atan2(-moveY, -moveX);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.45;
      const ang = moveX !== 0 || moveY !== 0 ? baseAngle + spread : Math.random() * Math.PI * 2;
      const spd = (heavy ? 0.95 : 0.65) * (0.55 + Math.random() * 0.75);
      const life = (heavy ? 0.34 : 0.26) * (0.8 + Math.random() * 0.4);
      const color = palette[Math.floor(Math.random() * palette.length)];
      this.particles.push({
        col: col + (Math.random() - 0.5) * 0.14,
        row: row + (Math.random() - 0.5) * 0.14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        z: 1 + Math.random() * 2,
        vz: (heavy ? 24 : 17) + Math.random() * 14,
        zGravity: -75,
        drag: 4.5,
        life,
        maxLife: life,
        color,
        size: (heavy ? 3.8 : 2.8) + Math.random() * 1.8,
        kind: 'puff',
      });
    }
  }

  update(dt: number) {
    // Compacts in place (no new array each frame).
    let alive = 0;
    for (const p of this.particles) {
      p.col += p.vx * dt;
      p.row += p.vy * dt;
      const damp = Math.max(0, 1 - dt * p.drag);
      p.vx *= damp;
      p.vy *= damp;
      p.vz += p.zGravity * dt;
      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz = p.kind === 'spark' ? -p.vz * 0.25 : 0;
      }
      p.life -= dt;
      if (p.life > 0) this.particles[alive++] = p;
    }
    this.particles.length = alive;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    ctx.save();
    for (const p of this.particles) {
      const { x, y } = camera.worldToScreen(p.col, p.row);
      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const py = y + 8 - p.z;

      if (p.kind === 'puff') {
        ctx.globalAlpha = lifeRatio * 0.72;
        ctx.fillStyle = p.color;
        const r = Math.max(1, p.size * (0.55 + (1 - lifeRatio) * 0.55));
        ctx.beginPath();
        ctx.arc(x, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'mote') {
        // Luminous rising 4-point fantasy star mote + soft halo
        const r = Math.max(1.2, p.size * (0.45 + 0.55 * lifeRatio));
        ctx.globalAlpha = lifeRatio * 0.35;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, py, r * 1.65, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = lifeRatio * 0.95;
        ctx.beginPath();
        ctx.moveTo(x, py - r * 1.35);
        ctx.lineTo(x + r * 0.36, py - r * 0.36);
        ctx.lineTo(x + r * 1.35, py);
        ctx.lineTo(x + r * 0.36, py + r * 0.36);
        ctx.lineTo(x, py + r * 1.35);
        ctx.lineTo(x - r * 0.36, py + r * 0.36);
        ctx.lineTo(x - r * 1.35, py);
        ctx.lineTo(x - r * 0.36, py - r * 0.36);
        ctx.closePath();
        ctx.fill();
      } else {
        // Crisp round impact droplet / glowing spark with tiny hot core (zero blocky squares!)
        const r = Math.max(1, p.size * (0.35 + 0.65 * lifeRatio));
        ctx.globalAlpha = lifeRatio * 0.35;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, py, r * 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = lifeRatio * 0.95;
        ctx.beginPath();
        ctx.arc(x, py, r * 0.85, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = lifeRatio * 0.8;
        ctx.fillStyle = '#fffdf2';
        ctx.beginPath();
        ctx.arc(x, py, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
