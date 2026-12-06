/**
 * Multi-frame idle/run/hit animation clips for Milestone 1 ("Animation & Combat Juice").
 * Frame PNGs live in src/assets/sprites/anim/ (copied from the DungeonTilesetII source frames -
 * see CREDITS.txt for the exact per-character frame mapping). Loaded via Vite's import.meta.glob
 * instead of one explicit import per frame, since each character has 4-9 frame files.
 */
import type { ClassId } from '../entities/Classes';
import type { EnemyKind } from '../entities/Enemy';

const frameUrls = import.meta.glob('../assets/sprites/anim/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const allFrameImages: HTMLImageElement[] = [];

function frameImage(prefix: string, index: number): HTMLImageElement {
  const url = frameUrls[`../assets/sprites/anim/${prefix}_f${index}.png`];
  const img = new Image();
  if (url) img.src = url;
  allFrameImages.push(img);
  return img;
}

/** ~130ms/frame for a 4-frame loop -> ~520ms per full idle/run cycle (tuned by eye). */
const DEFAULT_FRAME_TIME = 0.13;

export class AnimationClip {
  constructor(
    readonly frames: HTMLImageElement[],
    readonly frameTime = DEFAULT_FRAME_TIME,
  ) {}

  /** Picks the frame for a given elapsed time, looping forever. */
  frameAt(elapsed: number): HTMLImageElement {
    const index = Math.floor(elapsed / this.frameTime) % this.frames.length;
    return this.frames[index];
  }
}

function clip(prefix: string, frameCount: number): AnimationClip {
  const frames: HTMLImageElement[] = [];
  for (let i = 0; i < frameCount; i++) frames.push(frameImage(prefix, i));
  return new AnimationClip(frames);
}

export interface CharacterAnim {
  idle: AnimationClip;
  run: AnimationClip;
  /** Only player classes have a dedicated hit frame - no enemy kind has one. */
  hit?: AnimationClip;
}

function playerAnim(name: string): CharacterAnim {
  return {
    idle: clip(`${name}_idle_anim`, 4),
    run: clip(`${name}_run_anim`, 4),
    hit: clip(`${name}_hit_anim`, 1),
  };
}

function enemyAnim(name: string): CharacterAnim {
  return { idle: clip(`${name}_idle_anim`, 4), run: clip(`${name}_run_anim`, 4) };
}

export const PLAYER_ANIM: Record<ClassId, CharacterAnim> = {
  paladin: playerAnim('knight_m'),
  mage: playerAnim('wizzard_m'),
  archer: playerAnim('elf_m'),
};

// necromancer ("ghost") has no idle/run split in the source pack - just one shared hover
// cycle, reused for both idle and "moving" states (see CREDITS.txt).
const necromancerHover = clip('necromancer_anim', 4);

export const ENEMY_ANIM: Record<EnemyKind, CharacterAnim> = {
  slime: enemyAnim('wogol'),
  goblin: enemyAnim('goblin'),
  demon: enemyAnim('imp'),
  bat: enemyAnim('skelet'),
  spider: enemyAnim('orc_warrior'),
  wizard: enemyAnim('orc_shaman'),
  knight: enemyAnim('ogre'),
  ghost: { idle: necromancerHover, run: necromancerHover },
  // Milestone 4 ("A Real Boss Fight") - both boss visual families are implemented and
  // alternate by depth (see Encounters.ts's bossKindForDepth), not a single fixed theme.
  boss_demon: enemyAnim('big_demon'),
  boss_zombie: enemyAnim('big_zombie'),
};

/** Resolves once every animation frame has loaded (or failed), mirroring Sprites.spritesReady -
 * awaited alongside it so gameplay never starts on a half-loaded frame set. */
export function animationFramesReady(): Promise<void> {
  return Promise.all(
    allFrameImages.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }),
    ),
  ).then(() => undefined);
}
