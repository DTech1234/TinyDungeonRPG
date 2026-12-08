/**
 * Backpack icon for the "open inventory" HUD button. None of the licensed packs has a bag
 * sprite, so it's hand-drawn here as a 16x16 pixel map using the DungeonTileset II
 * leather/gold palette, then scaled with smoothing off like every other sprite.
 */
const PIXELS = [
  '......oooo......',
  '.....oddddo.....',
  '.....od..do.....',
  '..oooooooooooo..',
  '..ohhllllllmmo..',
  '..ohllllllmmdo..',
  '..ommmmggmmmdo..',
  '..oooooGGooooo..',
  '..ohlllllllmdo..',
  '..ohloooooomdo..',
  '..ohlollllomdo..',
  '..ohlommmmomdo..',
  '..ohloooooomdo..',
  '..ommmmmmmmddo..',
  '...oooooooooo...',
  '................',
];

const COLORS: Record<string, string> = {
  o: '#24140e',
  d: '#5a301c',
  m: '#7f4a2a',
  l: '#a8693a',
  h: '#d0955a',
  g: '#f0cc63',
  G: '#a8822f',
};

function build(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  PIXELS.forEach((row, y) => {
    for (let x = 0; x < 16; x++) {
      const color = COLORS[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return c;
}

export const backpackIcon: HTMLCanvasElement = build();
export const backpackIconUrl: string = backpackIcon.toDataURL();
