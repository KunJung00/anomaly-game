import { PCFShadowMap, WebGLRenderer } from 'three';
import type { Camera, Scene } from 'three';

const MAX_PIXEL_RATIO = 2;

/**
 * Renderer — thin wrapper around THREE.WebGLRenderer. Owns the canvas,
 * resize handling and the draw call. Contains no game logic.
 */
export class Renderer {
  readonly webgl: WebGLRenderer;

  private readonly resizeObserver: ResizeObserver;
  private resizeListener: ((width: number, height: number) => void) | null = null;

  private readonly container: HTMLElement;
  private pixelRatioCap = MAX_PIXEL_RATIO;
  private renderScale = 1;

  constructor(container: HTMLElement) {
    this.container = container;
    this.webgl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = PCFShadowMap;
    this.webgl.domElement.style.display = 'block';
    container.appendChild(this.webgl.domElement);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  get canvas(): HTMLCanvasElement {
    return this.webgl.domElement;
  }

  /** Per-frame render statistics from three.js. */
  get info(): WebGLRenderer['info'] {
    return this.webgl.info;
  }

  get width(): number {
    return this.container.clientWidth;
  }

  get height(): number {
    return this.container.clientHeight;
  }

  /** Limit the pixel ratio (quality level) and scale the rendered resolution (0.5 - 1). */
  setResolution(pixelRatioCap: number, renderScale: number): void {
    this.pixelRatioCap = pixelRatioCap;
    this.renderScale = renderScale;
    this.webgl.setPixelRatio(this.effectivePixelRatio());
    this.resize();
  }

  /** The pixel ratio currently used by the renderer. */
  get pixelRatio(): number {
    return this.webgl.getPixelRatio();
  }

  private effectivePixelRatio(): number {
    return Math.max(Math.min(window.devicePixelRatio, this.pixelRatioCap) * this.renderScale, 0.25);
  }

  /** Register a callback invoked with the new size after every resize. */
  onResize(listener: (width: number, height: number) => void): void {
    this.resizeListener = listener;
    listener(this.width, this.height);
  }

  render(scene: Scene, camera: Camera): void {
    this.webgl.render(scene, camera);
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.resizeListener = null;
    this.webgl.dispose();
    this.webgl.domElement.remove();
  }

  private resize(): void {
    const width = Math.max(this.width, 1);
    const height = Math.max(this.height, 1);
    this.webgl.setSize(width, height);
    this.resizeListener?.(width, height);
  }
}
