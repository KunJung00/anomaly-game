import { Time } from './Time';

export type UpdateCallback = (time: Time) => void;
export type RenderCallback = (time: Time) => void;

/**
 * GameLoop — requestAnimationFrame driver. Game logic (update) and
 * rendering (render) are separate callbacks so that logic never depends on
 * the renderer.
 */
export class GameLoop {
  readonly time = new Time();

  private rafId: number | null = null;

  private readonly onUpdate: UpdateCallback;
  private readonly onRender: RenderCallback;

  constructor(onUpdate: UpdateCallback, onRender: RenderCallback) {
    this.onUpdate = onUpdate;
    this.onRender = onRender;
  }

  get isRunning(): boolean {
    return this.rafId !== null;
  }

  start(): void {
    if (this.rafId !== null) {
      return;
    }
    this.time.reset();
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    if (this.rafId === null) {
      return;
    }
    cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  private readonly frame = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.frame);
    this.time.tick(nowMs);
    this.onUpdate(this.time);
    this.onRender(this.time);
  };
}
