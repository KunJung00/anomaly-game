export type InputAction =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'sprint'
  | 'toggleDebug'
  | 'pause'
  | 'decideAnomaly'
  | 'decideNormal'
  | 'confirm'
  | 'flashlightTap'
  | 'interact';

/** Action -> KeyboardEvent.code bindings (layout independent). */
const DEFAULT_BINDINGS: Record<InputAction, readonly string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  toggleDebug: ['F3'],
  pause: ['Escape'],
  decideAnomaly: ['Digit1', 'Numpad1'],
  decideNormal: ['Digit2', 'Numpad2'],
  confirm: ['Enter', 'NumpadEnter'],
  flashlightTap: ['KeyF'],
  interact: ['KeyE'],
};

/** Keys whose browser default behaviour must be suppressed while playing. */
const SUPPRESSED_CODES: ReadonlySet<string> = new Set([
  'F3',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * InputManager — keyboard state, mouse look and pointer lock.
 *
 * Keys are cleared when the window loses focus or the tab is hidden, so a
 * key released while unfocused can never remain "stuck" down.
 * Mouse look is only accumulated while the pointer is locked to the canvas.
 */
export class InputManager {
  private readonly canvas: HTMLElement;
  private readonly bindings: Record<InputAction, readonly string[]>;
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private locked = false;
  /** Called when pointer lock is lost (for example the player pressed Esc). */
  onPointerLockLost: (() => void) | null = null;

  constructor(
    canvas: HTMLElement,
    bindings: Record<InputAction, readonly string[]> = DEFAULT_BINDINGS,
  ) {
    this.canvas = canvas;
    this.bindings = bindings;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    canvas.addEventListener('click', this.requestPointerLock);
  }

  /** Capture the mouse; call from a click or key press handler. */
  lockPointer(): void {
    this.requestPointerLock();
  }

  /** Give the mouse back (menus). Does not trigger `onPointerLockLost`. */
  unlockPointer(): void {
    const callback = this.onPointerLockLost;
    this.onPointerLockLost = null;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.onPointerLockLost = callback;
    this.releaseAll();
  }

  get pointerLocked(): boolean {
    return this.locked;
  }

  /** True while any key bound to the action is held. */
  isDown(action: InputAction): boolean {
    return this.bindings[action].some((code) => this.down.has(code));
  }

  /** True only during the frame in which the action was first pressed. */
  wasPressed(action: InputAction): boolean {
    return this.bindings[action].some((code) => this.pressed.has(code));
  }

  /** Movement axes in [-1, 1]: forward (+) / back (-), right (+) / left (-). */
  moveAxes(): { forward: number; right: number } {
    return {
      forward: (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0),
      right: (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0),
    };
  }

  /** Accumulated mouse movement in pixels since the last call; resets it. */
  consumeLookDelta(): { x: number; y: number } {
    const delta = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return delta;
  }

  /** Add look movement programmatically (used by tests and tooling). */
  addLookDelta(x: number, y: number): void {
    this.lookX += x;
    this.lookY += y;
  }

  /** Call once at the end of every frame to clear per-frame press edges. */
  endFrame(): void {
    this.pressed.clear();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.removeEventListener('click', this.requestPointerLock);
    this.releaseAll();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (SUPPRESSED_CODES.has(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat && !this.down.has(event.code)) {
      this.pressed.add(event.code);
    }
    this.down.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.down.delete(event.code);
  };

  private readonly releaseAll = (): void => {
    this.down.clear();
    this.pressed.clear();
    this.lookX = 0;
    this.lookY = 0;
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.releaseAll();
    }
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.locked) {
      return;
    }
    this.lookX += event.movementX;
    this.lookY += event.movementY;
  };

  private readonly onPointerLockChange = (): void => {
    const wasLocked = this.locked;
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      this.lookX = 0;
      this.lookY = 0;
      if (wasLocked) this.onPointerLockLost?.();
    }
  };

  private readonly requestPointerLock = (): void => {
    if (!this.locked) {
      void this.canvas.requestPointerLock();
    }
  };
}
