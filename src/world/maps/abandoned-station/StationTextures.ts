import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/** Small deterministic PRNG so textures are identical on every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIZE = 256;

function makeCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Light-grey noise: tinted by the material colour. */
function speckle(ctx: CanvasRenderingContext2D, rand: () => number, count: number, alpha: number): void {
  for (let i = 0; i < count; i++) {
    const v = Math.floor(120 + rand() * 120);
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    const s = 1 + Math.floor(rand() * 2);
    ctx.fillRect(Math.floor(rand() * SIZE), Math.floor(rand() * SIZE), s, s);
  }
}

/** Stylised concrete: soft blotches, light speckle, a few stains. */
export function createConcreteTexture(): CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  const rand = mulberry32(1001);
  ctx.fillStyle = '#d9d9d6';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 14; i++) {
    const v = 190 + Math.floor(rand() * 50);
    ctx.fillStyle = `rgba(${v},${v},${v - 4},0.35)`;
    ctx.beginPath();
    ctx.arc(rand() * SIZE, rand() * SIZE, 20 + rand() * 50, 0, Math.PI * 2);
    ctx.fill();
  }
  speckle(ctx, rand, 1400, 0.25);
  return finish(canvas);
}

/** Dirty tiles: 4 x 4 tiles per repeat with dark grout and uneven grime. */
export function createTileTexture(): CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  const rand = mulberry32(2002);
  const cells = 4;
  const cell = SIZE / cells;
  ctx.fillStyle = '#5f5f5c';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const v = 205 + Math.floor(rand() * 40);
      ctx.fillStyle = `rgb(${v},${v},${v - 6})`;
      ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
    }
  }
  // grime along the grout and in random patches
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = 'rgba(40,40,36,0.12)';
    ctx.beginPath();
    ctx.arc(rand() * SIZE, rand() * SIZE, 15 + rand() * 35, 0, Math.PI * 2);
    ctx.fill();
  }
  speckle(ctx, rand, 600, 0.2);
  return finish(canvas);
}

/** Aged painted wall: vertical streaks and a darker bottom band. */
export function createPaintTexture(): CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  const rand = mulberry32(3003);
  ctx.fillStyle = '#e6e6e0';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 26; i++) {
    const x = rand() * SIZE;
    const w = 2 + rand() * 10;
    ctx.fillStyle = `rgba(80,80,70,${0.04 + rand() * 0.07})`;
    ctx.fillRect(x, rand() * SIZE * 0.4, w, SIZE * (0.3 + rand() * 0.7));
  }
  const grad = ctx.createLinearGradient(0, SIZE * 0.7, 0, SIZE);
  grad.addColorStop(0, 'rgba(60,60,52,0)');
  grad.addColorStop(1, 'rgba(60,60,52,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, SIZE * 0.7, SIZE, SIZE * 0.3);
  speckle(ctx, rand, 500, 0.15);
  return finish(canvas);
}
