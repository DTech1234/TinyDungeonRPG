import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { Sprites } from '../core/Sprites';

const SPRITE_SIZE = 40;
const TRIGGER_RANGE = 0.65;

/** A descend-to-next-depth marker, placed in a dungeon's last room. Stepping onto it
 * (no keypress needed) generates a fresh, harder floor and carries the player forward. */
export class Stairs {
  col: number;
  row: number;

  constructor(col: number, row: number) {
    this.col = col;
    this.row = row;
  }

  isPlayerOnIt(player: Player): boolean {
    return Math.hypot(player.col - this.col, player.row - this.row) <= TRIGGER_RANGE;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    ctx.drawImage(Sprites.stairs, x - SPRITE_SIZE / 2, y - SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
  }
}
