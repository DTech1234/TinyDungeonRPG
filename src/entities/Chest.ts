import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { Sprites } from '../core/Sprites';
import { drawContained } from '../core/renderUtils';
import type { PickupKind } from './Pickup';

const SPRITE_SIZE = 40;
const OPEN_RANGE = 1.2;

export class Chest {
  col: number;
  row: number;
  loot: PickupKind;
  opened = false;

  constructor(col: number, row: number, loot: PickupKind) {
    this.col = col;
    this.row = row;
    this.loot = loot;
  }

  /** Call every frame; returns the loot kind the instant it opens, null otherwise. */
  tryOpen(player: Player): PickupKind | null {
    if (this.opened) return null;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (dist > OPEN_RANGE) return null;
    this.opened = true;
    return this.loot;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    const sprite = this.opened ? Sprites.chestOpen : Sprites.chestClosed;
    drawContained(ctx, sprite, x - SPRITE_SIZE / 2, y - SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
  }
}
