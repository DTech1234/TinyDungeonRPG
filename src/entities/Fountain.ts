import type { Player } from './Player';

const HEAL_RANGE = 0.65;

/** Tracks the one-time full-heal-per-floor-visit gameplay effect for a single fountain
 * instance (per user sign-off, overriding the design doc's "continuous heal-aura" recommendation
 * - see docs/milestone-level-dressing.md Part 3). All visuals (the mid/basin/top overlay
 * sprites, color-paired animation) are rendered directly by TileMap.ts from the raw placement
 * data DungeonGenerator returns - this class only tracks the heal mechanic, modeled on
 * Chest's tryOpen pattern. */
export class Fountain {
  readonly col: number; // basin tile position
  readonly row: number;
  private spent = false;

  constructor(col: number, row: number) {
    this.col = col;
    this.row = row;
  }

  /** Call every frame; returns true the instant it grants its one-time heal, false otherwise.
   * Resets naturally every floor since Fountain instances are recreated from scratch whenever
   * GameplayScene regenerates a new floor. */
  tryHeal(player: Player): boolean {
    if (this.spent) return false;
    const dist = Math.hypot(player.col - this.col, player.row - this.row);
    if (dist > HEAL_RANGE) return false;
    player.heal(player.maxHealth);
    this.spent = true;
    return true;
  }
}
