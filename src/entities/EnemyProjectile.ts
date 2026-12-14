import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import type { TileMap } from '../world/TileMap';

export type EnemyProjectileStyle = 'arrow' | 'firebolt' | 'spectral' | 'boss';

const HIT_RADIUS = 0.52;

export type PlayerDamageHook = (col: number, row: number, amount: number) => void;

/** An enemy-fired projectile (Goblin Archer arrow, Shaman firebolt, Bone Marksman spectral bolt,
 * or Boss Volley hellbolt). Travels in a straight line, stops on solid walls/pillars/trees,
 * and damages the player once on contact. */
export class EnemyProjectile {
  col: number;
  row: number;
  private dirX: number;
  private dirY: number;
  private speed: number;
  private traveled = 0;
  private range: number;
  private damage: number;
  private style: EnemyProjectileStyle;
  private age = 0;
  private hasHit = false;
  dead = false;

  constructor(
    col: number,
    row: number,
    dirX: number,
    dirY: number,
    opts: { speed: number; range: number; damage: number; style?: EnemyProjectileStyle },
  ) {
    this.col = col;
    this.row = row;
    const len = Math.hypot(dirX, dirY) || 1;
    this.dirX = dirX / len;
    this.dirY = dirY / len;
    this.speed = opts.speed;
    this.range = opts.range;
    this.damage = opts.damage;
    this.style = opts.style ?? 'boss';
  }

  update(dt: number, player: Player, map?: TileMap, onHit?: PlayerDamageHook) {
    this.age += dt;
    const step = this.speed * dt;
    this.col += this.dirX * step;
    this.row += this.dirY * step;
    this.traveled += step;
    if (this.traveled >= this.range) {
      this.dead = true;
      return;
    }
    // Collide with trees, walls, pillars, and crates so cover matters!
    if (map && !map.isWalkable(Math.round(this.col), Math.round(this.row))) {
      this.dead = true;
      return;
    }
    if (this.hasHit || !player.isAlive) return;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (dist <= HIT_RADIUS) {
      player.takeDamage(this.damage, this.col, this.row);
      onHit?.(player.col, player.row, this.damage);
      this.hasHit = true;
      this.dead = true;
    }
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const sd = camera.worldDirToScreen(this.dirX, this.dirY);
    const angle = Math.atan2(sd.y, sd.x);

    // Subtle ground shadow beneath flying projectile
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 12, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y - 20);
    ctx.rotate(angle);

    if (this.style === 'arrow') {
      // Crisp 16-bit wooden arrow with bright steel tip & soft trailing glint
      ctx.globalCompositeOperation = 'lighter';
      const trail = ctx.createLinearGradient(-26, 0, 10, 0);
      trail.addColorStop(0, 'rgba(255,235,165,0)');
      trail.addColorStop(1, 'rgba(255,235,165,0.45)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();

      ctx.globalCompositeOperation = 'source-over';
      // Outline
      ctx.strokeStyle = '#141826';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      // Wooden shaft
      ctx.strokeStyle = '#c88c48';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();
      // White fletching feathers
      ctx.fillStyle = '#f2ede2';
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(-17, -4);
      ctx.lineTo(-10, -2.5);
      ctx.lineTo(-10, 2.5);
      ctx.lineTo(-17, 4);
      ctx.closePath();
      ctx.fill();
      // Gleaming arrowhead
      ctx.fillStyle = '#e8f4ff';
      ctx.strokeStyle = '#141826';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(5, -4.5);
      ctx.lineTo(7, 0);
      ctx.lineTo(5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.style === 'spectral') {
      // Glowing icy cyan arcane bolt
      ctx.globalCompositeOperation = 'lighter';
      const trail = ctx.createLinearGradient(-28, 0, 10, 0);
      trail.addColorStop(0, 'rgba(90,220,255,0)');
      trail.addColorStop(1, 'rgba(130,240,255,0.85)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(2, -5);
      ctx.lineTo(-4, 0);
      ctx.lineTo(2, 5);
      ctx.closePath();
      ctx.fill();
    } else {
      // Firebolt (Shaman) or Boss Hellbolt: blazing glowing comet orb
      const isBoss = this.style === 'boss';
      const pulse = 0.85 + 0.15 * Math.sin(this.age * 24);
      const r = (isBoss ? 9 : 7.5) * pulse;
      ctx.globalCompositeOperation = 'lighter';
      const trail = ctx.createLinearGradient(-30, 0, 6, 0);
      trail.addColorStop(0, isBoss ? 'rgba(255,50,30,0)' : 'rgba(255,150,40,0)');
      trail.addColorStop(1, isBoss ? 'rgba(255,75,45,0.85)' : 'rgba(255,180,65,0.85)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = r * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(2, 0);
      ctx.stroke();

      const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.7);
      grad.addColorStop(0, '#fffce0');
      grad.addColorStop(0.45, isBoss ? 'rgba(255,75,45,0.95)' : 'rgba(255,180,60,0.95)');
      grad.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
