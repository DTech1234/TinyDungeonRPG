import { SceneManager } from './SceneManager';
import { InputManager } from './InputManager';

export class Game {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly input: InputManager;
  readonly scenes = new SceneManager();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas context is not supported in this browser.');
    this.ctx = ctx;
    this.input = new InputManager(canvas);
  }
}
