/** ScareOverlay — three DOM layers (dim, vignette, flash) drawn above the 3D view and below the HUD. */
export class ScareOverlay {
  readonly root = document.createElement('div');
  private readonly dim = document.createElement('div');
  private readonly vignette = document.createElement('div');
  private readonly flash = document.createElement('div');
  private shown = false;

  constructor(parent: HTMLElement) {
    this.root.className = 'scare-overlay';
    this.dim.className = 'scare-dim';
    this.vignette.className = 'scare-vignette';
    this.flash.className = 'scare-flash';
    this.root.append(this.dim, this.vignette, this.flash);
    parent.appendChild(this.root);
  }

  /** Values are 0..1. Writing only changed layers keeps this cheap (opacity only: no layout, no repaint of the 3D canvas). */
  set(dim: number, vignette: number, flash: number): void {
    const any = dim > 0 || vignette > 0 || flash > 0;
    if (!any && !this.shown) return;
    this.dim.style.opacity = String(dim);
    this.vignette.style.opacity = String(vignette);
    this.flash.style.opacity = String(flash);
    this.shown = any;
  }

  dispose(): void {
    this.root.remove();
  }
}
