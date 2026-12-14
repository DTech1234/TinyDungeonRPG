import type { Camera } from '../core/Camera';
import type { Affix, MythicEffectId } from '../world/Loot';
import { RARITY_COLOR, type Rarity } from '../core/UiPanel';
import { drawIcon, fitScale, potionIcon } from '../core/Icons';
import { drawPropStripFrame, IsoProps, type IsoPropStrip } from '../core/IsoSprites';

export type PickupKind =
  | 'potion'
  | 'iron_sword'
  | 'ruby_blade'
  | 'armor_helmet'
  | 'armor_chest'
  | 'armor_gloves'
  | 'armor_boots';

export interface RolledLoot {
  rarity: Rarity;
  affixes: Affix[];
  mythicEffect?: MythicEffectId;
  name?: string;
  icon: HTMLImageElement;
  iconSeed: number;
}

const SPRITE_SIZE = 34;
const LOOT_3D_SIZE = 44;

function lootStripFor(kind: PickupKind): IsoPropStrip {
  if (kind === 'potion') return IsoProps.loot3d.potion;
  if (kind === 'iron_sword' || kind === 'ruby_blade') return IsoProps.loot3d.weapon;
  if (kind === 'armor_helmet') return IsoProps.loot3d.helm;
  if (kind === 'armor_chest') return IsoProps.loot3d.armor;
  return IsoProps.loot3d.boots;
}

export class Pickup {
  col: number;
  row: number;
  kind: PickupKind;
  loot?: RolledLoot;
  /** Common-rarity labels only draw while this is true (Alt held) - set each frame by GameplayScene. */
  static showAllLabels = false;
  /** How many nearby item labels sit below this one; set by GameplayScene so drops don't overlap. */
  labelStack = 0;
  /** Set by GameplayScene from the loot filter: no label, beam or icon, just a faint dot. */
  hidden = false;

  constructor(col: number, row: number, kind: PickupKind, loot?: RolledLoot) {
    this.col = col;
    this.row = row;
    this.kind = kind;
    this.loot = loot;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    if (this.hidden) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#c9c9d4';
      ctx.fillRect(Math.round(x) - 1, Math.round(y) + 6, 3, 3);
      ctx.restore();
      return;
    }
    this.renderLight(ctx, x, y);
    const nowSec = performance.now() / 1000;
    const phase = this.col * 1.37 + this.row * 0.91;
    const bob = Math.sin(nowSec * 3.4 + phase);

    // Subtle ground contact shadow scales softly as the 3D drop hovers up & down
    ctx.save();
    ctx.fillStyle = 'rgba(10, 20, 12, 0.34)';
    ctx.beginPath();
    const sr = 13.5 - bob * 1.4;
    ctx.ellipse(x, y + 10, sr, sr * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const strip = lootStripFor(this.kind);
    const frame = Math.floor((nowSec * 9.5 + phase * 3.0) % strip.frames);
    const drew3d = drawPropStripFrame(
      ctx,
      strip,
      frame,
      x - LOOT_3D_SIZE / 2,
      y + 12 - LOOT_3D_SIZE,
      LOOT_3D_SIZE,
      LOOT_3D_SIZE,
    );
    if (!drew3d) {
      if (this.loot) {
        drawIcon(ctx, this.loot.icon, x, y, fitScale(this.loot.icon, SPRITE_SIZE));
      } else {
        const pot = potionIcon();
        drawIcon(ctx, pot, x, y, fitScale(pot, SPRITE_SIZE));
      }
    }
  }

  /** Rare gets a soft ground glow; legendary/mythic add a pulsing additive light beam. */
  private renderLight(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const rarity = this.loot?.rarity;
    if (rarity !== 'rare' && rarity !== 'legendary' && rarity !== 'mythic') return;
    const color = RARITY_COLOR[rarity];
    const pulse = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * 2.2 + this.col * 1.7 + this.row);
    const isTop = rarity !== 'rare';
    const baseY = y + 8;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const glowR = isTop ? 26 : 18;
    const glow = ctx.createRadialGradient(x, baseY, 0, x, baseY, glowR);
    glow.addColorStop(0, withAlpha(color, (isTop ? 0.45 : 0.25) + pulse * 0.1));
    glow.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(x - glowR, baseY - glowR, glowR * 2, glowR * 2);

    if (isTop) {
      const beamH = rarity === 'mythic' ? 150 : 120;
      const beamW = 12 + pulse * 3;
      const beam = ctx.createLinearGradient(0, baseY, 0, baseY - beamH);
      beam.addColorStop(0, withAlpha(color, 0.55 + pulse * 0.2));
      beam.addColorStop(1, withAlpha(color, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(x - beamW / 2, baseY - beamH, beamW, beamH);
      const core = ctx.createLinearGradient(0, baseY, 0, baseY - beamH);
      core.addColorStop(0, 'rgba(255,255,255,0.45)');
      core.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = core;
      ctx.fillRect(x - 2, baseY - beamH, 4, beamH);
    }
    ctx.restore();
  }

  /** Floating rarity-colored name plate, drawn in its own pass after all world drawables so no
   * sprite hides it. Magic+ always; common only while Alt is held. */
  renderLabel(ctx: CanvasRenderingContext2D, camera: Camera) {
    if (!this.loot?.name || this.hidden) return;
    if (this.loot.rarity === 'common' && !Pickup.showAllLabels) return;
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const color = RARITY_COLOR[this.loot.rarity];
    ctx.save();
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = this.loot.name;
    const w = ctx.measureText(text).width + 10;
    const ly = y - 26 - this.labelStack * 17;
    ctx.fillStyle = 'rgba(8,5,14,0.78)';
    ctx.fillRect(x - w / 2, ly - 8, w, 16);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - w / 2 + 0.5, ly - 7.5, w - 1, 15);
    ctx.fillStyle = color;
    ctx.fillText(text, x, ly + 0.5);
    ctx.restore();
  }
}

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha.toFixed(3)})`;
}
