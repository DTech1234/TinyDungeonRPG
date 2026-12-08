import { backpackIconUrl } from './BackpackIcon';
export type AbilitySlot = 'Q' | 'W' | 'E' | 'R';

const SLOT_KEY_CODE: Record<AbilitySlot, string> = {
  Q: 'KeyQ',
  W: 'KeyW',
  E: 'KeyE',
  R: 'KeyR',
};

/** A canvas press for menu-style UIs (separate from the gameplay-only pendingClick above). */
export interface UiClick {
  x: number;
  y: number;
  button: number;
  shift: boolean;
  ctrl: boolean;
  double: boolean;
  touch: boolean;
}

const DOUBLE_CLICK_MS = 350;
const DOUBLE_CLICK_DIST = 10;

export class InputManager {
  /** Canvas-local pointer position (null until the pointer has been seen over the canvas). */
  pointer: { x: number; y: number } | null = null;
  /** True when the most recent pointer event came from a mouse/pen rather than a finger. */
  pointerIsMouse = true;
  /** True while the primary mouse button / a finger is held down on the canvas (for sliders). */
  pointerHeld = false;
  private uiClicks: UiClick[] = [];
  private wheelAccum = 0;
  private lastLeftClick: { x: number; y: number; t: number } | null = null;
  private keysDown = new Set<string>();
  private keysJustPressed = new Set<string>();
  private joystickVector = { x: 0, y: 0 };
  private joystickActive = false;
  private joystickPointerId: number | null = null;
  private attackJustPressed = false;
  private attackButtonHeld = false;
  private inventoryJustPressed = false;
  private abilityJustPressed: Record<AbilitySlot, boolean> = { Q: false, W: false, E: false, R: false };
  /** Canvas-local (CSS pixel) coordinates of the most recent canvas click/tap, consumed once
   * by whichever scene is active - gameplay turns it into a move/attack target, menu-like
   * scenes treat it as a generic confirm tap. */
  private pendingClick: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault(); // used to toggle inventory - don't let it shift focus
      if (!this.keysDown.has(e.code)) {
        this.keysJustPressed.add(e.code);
        if (e.code === 'Space') this.attackJustPressed = true;
        for (const slot of Object.keys(SLOT_KEY_CODE) as AbilitySlot[]) {
          if (e.code === SLOT_KEY_CODE[slot]) this.abilityJustPressed[slot] = true;
        }
      }
      this.keysDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.pendingClick = { x, y };
      this.pointer = { x, y };
      this.pointerIsMouse = e.pointerType !== 'touch';
      if (e.button === 0) this.pointerHeld = true;

      let double = false;
      if (e.button === 0) {
        const last = this.lastLeftClick;
        const now = performance.now();
        double = !!last && now - last.t < DOUBLE_CLICK_MS && Math.hypot(x - last.x, y - last.y) < DOUBLE_CLICK_DIST;
        this.lastLeftClick = double ? null : { x, y, t: now };
      }
      this.uiClicks.push({ x, y, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey, double, touch: e.pointerType === 'touch' });
    });
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.pointerIsMouse = e.pointerType !== 'touch';
    });
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
    });
    const release = () => {
      this.pointerHeld = false;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheelAccum += e.deltaY;
      },
      { passive: false },
    );

    this.setupJoystick();
    this.setupAttackButton();
    this.setupInventoryButton();
    this.setupAbilityButton('ability-q-button', () => (this.abilityJustPressed.Q = true));
    this.setupAbilityButton('ability-w-button', () => (this.abilityJustPressed.W = true));
    this.setupAbilityButton('ability-e-button', () => (this.abilityJustPressed.E = true));
    this.setupAbilityButton('ability-r-button', () => (this.abilityJustPressed.R = true));
  }

  private setupJoystick() {
    const base = document.getElementById('joystick-base');
    const thumb = document.getElementById('joystick-thumb');
    if (!base || !thumb) return;
    const radius = 45;

    const updateFromEvent = (e: PointerEvent) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) {
        dx = (dx / dist) * radius;
        dy = (dy / dist) * radius;
      }
      thumb.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joystickVector.x = dx / radius;
      this.joystickVector.y = dy / radius;
    };

    const start = (e: PointerEvent) => {
      this.joystickPointerId = e.pointerId;
      this.joystickActive = true;
      updateFromEvent(e);
      base.setPointerCapture(e.pointerId);
    };

    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joystickPointerId) return;
      this.joystickActive = false;
      this.joystickPointerId = null;
      this.joystickVector.x = 0;
      this.joystickVector.y = 0;
      thumb.style.transform = 'translate(0px, 0px)';
    };

    base.addEventListener('pointerdown', start);
    base.addEventListener('pointermove', (e) => {
      if (this.joystickActive && e.pointerId === this.joystickPointerId) updateFromEvent(e);
    });
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  }

  private setupAttackButton() {
    const btn = document.getElementById('attack-button');
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.attackJustPressed = true;
      this.attackButtonHeld = true;
    });
    const release = () => (this.attackButtonHeld = false);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
  }

  private setupInventoryButton() {
    const btn = document.getElementById('inventory-button');
    if (!btn) return;
    btn.textContent = '';
    btn.setAttribute('aria-label', 'Inventory');
    btn.style.backgroundImage = `url(${backpackIconUrl})`;
    btn.style.backgroundRepeat = 'no-repeat';
    btn.style.backgroundPosition = 'center';
    btn.style.backgroundSize = '60%';
    btn.style.imageRendering = 'pixelated';
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.inventoryJustPressed = true;
    });
  }

  private setupAbilityButton(id: string, onPress: () => void) {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onPress();
    });
  }

  isDown(...codes: string[]) {
    return codes.some((c) => this.keysDown.has(c));
  }

  wasJustPressed(code: string) {
    return this.keysJustPressed.has(code);
  }

  /** Movement is arrow-keys-only (or the touch joystick) - WASD/QWER are the ability row,
   * matching the DotA/LoL-style layout where movement and abilities never share a key. */
  getMoveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('ArrowRight')) x += 1;
    if (this.isDown('ArrowUp')) y -= 1;
    if (this.isDown('ArrowDown')) y += 1;

    if (
      this.joystickActive &&
      (Math.abs(this.joystickVector.x) > 0.05 || Math.abs(this.joystickVector.y) > 0.05)
    ) {
      x = this.joystickVector.x;
      y = this.joystickVector.y;
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  consumeAttackPressed(): boolean {
    if (this.attackJustPressed) {
      this.attackJustPressed = false;
      return true;
    }
    return false;
  }

  wasConfirmPressed(): boolean {
    // Every branch must run unconditionally (no short-circuiting past consumeAttackPressed) -
    // Space sets both the keysJustPressed set AND attackJustPressed in the same keydown, so
    // skipping the consume call here would leave attackJustPressed stuck true and fire a
    // phantom second confirm the next time this (or any) screen polls it.
    const spaceOrEnter = this.wasJustPressed('Space') || this.wasJustPressed('Enter');
    const attack = this.consumeAttackPressed();
    if (spaceOrEnter || attack) return true;
    if (this.pendingClick) {
      this.pendingClick = null;
      return true;
    }
    return false;
  }

  /** Consumes the last canvas click/tap, converted to canvas-local CSS pixels - gameplay
   * uses this to resolve a click-to-move/attack target. Returns null if there was none this frame. */
  consumeClick(): { x: number; y: number } | null {
    const click = this.pendingClick;
    this.pendingClick = null;
    return click;
  }

  /** Every canvas press since the last frame, with modifiers and double-click detection. Cleared in endFrame. */
  consumeUiClicks(): UiClick[] {
    const clicks = this.uiClicks;
    this.uiClicks = [];
    return clicks;
  }

  /** Accumulated wheel delta (positive = scroll down) since the last call. */
  consumeWheel(): number {
    const d = this.wheelAccum;
    this.wheelAccum = 0;
    return d;
  }

  wasPausePressed(): boolean {
    return this.wasJustPressed('Escape') || this.wasJustPressed('KeyP');
  }

  wasInventoryTogglePressed(): boolean {
    if (this.inventoryJustPressed) {
      this.inventoryJustPressed = false;
      return true;
    }
    return this.wasJustPressed('KeyI') || this.wasJustPressed('Tab');
  }

  wasAbilityPressed(slot: AbilitySlot): boolean {
    if (this.abilityJustPressed[slot]) {
      this.abilityJustPressed[slot] = false;
      return true;
    }
    return false;
  }

  wasTalentTogglePressed(): boolean {
    return this.wasJustPressed('KeyT');
  }

  wasAbilityScreenTogglePressed(): boolean {
    return this.wasJustPressed('KeyB');
  }

  /** Held (not edge-triggered) - Space held down, or the touch attack button held down. */
  isSprintHeld(): boolean {
    return this.isDown('Space') || this.attackButtonHeld;
  }

  endFrame() {
    this.keysJustPressed.clear();
    this.uiClicks = [];
    this.wheelAccum = 0;
  }
}
