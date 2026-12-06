import type { Camera } from '../core/Camera';
import type { Player } from './Player';
import { Sprites, PropTiles } from '../core/Sprites';
import { TILE_SIZE } from '../core/Grid';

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

  /** Boss floors: a closed gate is drawn over the stairs until the boss dies. */
  locked = false;

  isPlayerOnIt(player: Player): boolean {
    return Math.hypot(player.col - this.col, player.row - this.row) <= TRIGGER_RANGE;
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x, y } = camera.worldToScreen(this.col, this.row);
    ctx.drawImage(Sprites.stairs, x - SPRITE_SIZE / 2, y - SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
    if (this.locked) {
      const gate = PropTiles.doorLeafClosed;
      if (gate.complete && gate.naturalWidth > 0) {
        ctx.drawImage(gate, x - TILE_SIZE / 2, y - TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
      }
    }
  }
}
