import arrowUrl from '../assets/sprites/arrow.png';

function image(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

/** Minimal shared sprite registry (projectile arrow; all biomes, props, heroes, and monsters live in IsoSprites.ts). */
export const Sprites = {
  arrow: image(arrowUrl),
};

/** Resolves once every sprite has either loaded or failed so the game loop never draws blank frames. */
export function spritesReady(): Promise<void> {
  const all = Object.values(Sprites);
  return Promise.all(
    all.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) return resolve();
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }),
    ),
  ).then(() => undefined);
}
