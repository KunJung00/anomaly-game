export interface DebugStats {
  frameDeltaSeconds: number;
  playerPosition: { x: number; y: number; z: number };
  playerSpeed: number;
  playerGrounded: boolean;
  cameraYaw: number;
  cameraPitch: number;
  cameraDistance: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  pointerLocked: boolean;
  areaName: string | null;
}

const REFRESH_INTERVAL_SECONDS = 0.25;

/**
 * DebugOverlay — plain DOM text panel toggled with F3. Hidden by default.
 * Text is refreshed a few times per second so it stays readable and cheap.
 */
export class DebugOverlay {
  private readonly element: HTMLElement;
  private visible = false;
  private sinceRefresh = REFRESH_INTERVAL_SECONDS;
  private smoothedDelta = 1 / 60;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('pre');
    this.element.className = 'debug-overlay';
    this.element.hidden = true;
    parent.appendChild(this.element);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  toggle(): void {
    this.visible = !this.visible;
    this.element.hidden = !this.visible;
    this.sinceRefresh = REFRESH_INTERVAL_SECONDS; // refresh on next update
  }

  /** Call every frame; does nothing while hidden. */
  update(stats: DebugStats): void {
    if (!this.visible) {
      return;
    }
    const delta = Math.max(stats.frameDeltaSeconds, 1e-4);
    this.smoothedDelta += (delta - this.smoothedDelta) * 0.1;
    this.sinceRefresh += delta;
    if (this.sinceRefresh < REFRESH_INTERVAL_SECONDS) {
      return;
    }
    this.sinceRefresh = 0;

    const f = (n: number, digits = 2): string => n.toFixed(digits);
    const p = stats.playerPosition;
    this.element.textContent = [
      `FPS        ${f(1 / this.smoothedDelta, 0)}  (${f(this.smoothedDelta * 1000, 1)} ms)`,
      `Area       ${stats.areaName ?? '-'}`,
      `Player     x ${f(p.x)}  y ${f(p.y)}  z ${f(p.z)}`,
      `Speed      ${f(stats.playerSpeed)} m/s   grounded ${stats.playerGrounded}`,
      `Camera     yaw ${f(stats.cameraYaw)}  pitch ${f(stats.cameraPitch)}  dist ${f(stats.cameraDistance)}`,
      `Draw calls ${stats.drawCalls}   triangles ${stats.triangles}`,
      `Geometries ${stats.geometries}   textures ${stats.textures}`,
      `Mouse lock ${stats.pointerLocked}`,
      '[F3] hide',
    ].join('\n');
  }

  dispose(): void {
    this.element.remove();
  }
}
