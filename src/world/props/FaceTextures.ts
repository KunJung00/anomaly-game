import { CanvasTexture, SRGBColorSpace } from 'three';

import type { FaceContent } from './FaceContent';
import { SCENE_FONT_FAMILY, sceneText } from '../../i18n/labels';

export type { FaceContent };

const PX_PER_METRE = 240;

function context(width: number, height: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  // Large faces (floor overlay) are capped so a texture never exceeds 2048 px.
  const scale = Math.min(PX_PER_METRE, 2048 / Math.max(width, height));
  canvas.width = Math.max(64, Math.round(width * scale));
  canvas.height = Math.max(64, Math.round(height * scale));
  const g = canvas.getContext('2d');
  if (!g) {
    throw new Error('2D canvas context unavailable');
  }
  return { canvas, g };
}

function fitText(g: CanvasRenderingContext2D, text: string, maxWidth: number, maxSize: number): void {
  let size = maxSize;
  g.font = `bold ${size}px ${SCENE_FONT_FAMILY}`;
  while (g.measureText(text).width > maxWidth && size > 10) {
    size -= 2;
    g.font = `bold ${size}px ${SCENE_FONT_FAMILY}`;
  }
}

function arrow(g: CanvasRenderingContext2D, dir: 'left' | 'right' | 'up' | 'down', cx: number, cy: number, s: number): void {
  g.save();
  g.translate(cx, cy);
  g.rotate({ right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[dir]);
  g.beginPath();
  g.moveTo(s, 0);
  g.lineTo(0, -s * 0.9);
  g.lineTo(0, -s * 0.35);
  g.lineTo(-s, -s * 0.35);
  g.lineTo(-s, s * 0.35);
  g.lineTo(0, s * 0.35);
  g.lineTo(0, s * 0.9);
  g.closePath();
  g.fill();
  g.restore();
}

function drawSign(g: CanvasRenderingContext2D, w: number, h: number, c: Extract<FaceContent, { kind: 'sign' }>): void {
  g.fillStyle = c.bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = c.fg;
  g.lineWidth = Math.max(3, h * 0.04);
  g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  g.fillStyle = c.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const arrowSpace = c.arrow ? h * 0.9 : 0;
  const textW = w - arrowSpace - w * 0.08;
  const textX = c.arrow === 'left' ? arrowSpace + textW / 2 + w * 0.02 : textW / 2 + w * 0.04;
  const lineH = h / (c.lines.length + 0.6);
  c.lines.forEach((raw, i) => {
    const line = sceneText(raw);
    fitText(g, line, textW, lineH * 0.8);
    g.fillText(line, textX, h * 0.5 + (i - (c.lines.length - 1) / 2) * lineH);
  });
  if (c.arrow === 'left') arrow(g, 'left', h * 0.55, h / 2, h * 0.32);
  else if (c.arrow === 'right') arrow(g, 'right', w - h * 0.55, h / 2, h * 0.32);
  else if (c.arrow === 'up' || c.arrow === 'down') arrow(g, c.arrow, w - h * 0.55, h / 2, h * 0.32);
}

function drawClock(g: CanvasRenderingContext2D, w: number, h: number, c: Extract<FaceContent, { kind: 'clock' }>): void {
  const r = Math.min(w, h) / 2;
  g.fillStyle = '#e8e6da';
  g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.strokeStyle = '#1b1b1b';
  g.lineWidth = r * 0.06;
  g.beginPath();
  g.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.lineWidth = i % 3 === 0 ? r * 0.07 : r * 0.035;
    g.beginPath();
    g.moveTo(Math.sin(a) * r * 0.8, -Math.cos(a) * r * 0.8);
    g.lineTo(Math.sin(a) * r * 0.9, -Math.cos(a) * r * 0.9);
    g.stroke();
  }
  const hand = (angle: number, length: number, width: number, color: string): void => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.sin(angle) * length, -Math.cos(angle) * length);
    g.stroke();
  };
  const minuteAngle = (c.minute / 60) * Math.PI * 2;
  const hourAngle = (((c.hour % 12) + c.minute / 60) / 12) * Math.PI * 2;
  hand(hourAngle, r * 0.5, r * 0.09, '#1b1b1b');
  hand(minuteAngle, r * 0.75, r * 0.06, '#1b1b1b');
  g.fillStyle = '#1b1b1b';
  g.beginPath();
  g.arc(0, 0, r * 0.06, 0, Math.PI * 2);
  g.fill();
}

export const POSTER_STYLES = [
  { bg: '#d9c36a', fg: '#2a2a22', title: 'MIND THE GAP', sub: 'Stay behind the yellow line' },
  { bg: '#7a9aa6', fg: '#101a1e', title: 'LOST & FOUND', sub: 'Ask at the ticket office' },
  { bg: '#b25a4a', fg: '#fff2e0', title: 'NO SMOKING', sub: 'Fine applies in all areas' },
  { bg: '#6d8a64', fg: '#10190d', title: 'CITY LINE', sub: 'Every 6 minutes at peak' },
] as const;

function drawPoster(g: CanvasRenderingContext2D, w: number, h: number, c: Extract<FaceContent, { kind: 'poster' }>): void {
  const s = POSTER_STYLES[c.variant];
  const title = sceneText(s.title);
  const sub = sceneText(s.sub);
  g.fillStyle = s.bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = s.fg;
  g.fillRect(w * 0.08, h * 0.08, w * 0.84, h * 0.04);
  // simple geometric motif that differs per variant
  g.globalAlpha = 0.55;
  if (c.variant === 0) g.fillRect(w * 0.15, h * 0.55, w * 0.7, h * 0.08);
  if (c.variant === 1) { g.beginPath(); g.arc(w / 2, h * 0.5, w * 0.22, 0, Math.PI * 2); g.fill(); }
  if (c.variant === 2) { g.beginPath(); g.moveTo(w * 0.2, h * 0.7); g.lineTo(w * 0.8, h * 0.3); g.lineTo(w * 0.8, h * 0.7); g.closePath(); g.fill(); }
  if (c.variant === 3) for (let i = 0; i < 4; i++) g.fillRect(w * (0.15 + i * 0.18), h * (0.7 - i * 0.1), w * 0.12, h * (0.15 + i * 0.1));
  g.globalAlpha = 1;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, title, w * 0.84, h * 0.11);
  g.fillText(title, w / 2, h * 0.2);
  fitText(g, sub, w * 0.84, h * 0.05);
  g.fillText(sub, w / 2, h * 0.9);
}

function drawScreen(g: CanvasRenderingContext2D, w: number, h: number, c: Extract<FaceContent, { kind: 'screen' }>): void {
  const tone = { green: '#6dff9a', amber: '#ffc45a', blue: '#7ec8ff' }[c.tone];
  g.fillStyle = '#05100a';
  g.fillRect(0, 0, w, h);
  g.fillStyle = tone;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const lineH = h / (c.lines.length + 0.5);
  c.lines.forEach((raw, i) => {
    const line = sceneText(raw);
    fitText(g, line, w * 0.9, lineH * 0.7);
    g.fillText(line, w * 0.05, lineH * (i + 0.75));
  });
}

function drawPriceBoard(g: CanvasRenderingContext2D, w: number, h: number, c: Extract<FaceContent, { kind: 'priceBoard' }>): void {
  g.fillStyle = '#1c2a24';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#e8e6da';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const heading = sceneText('FARES');
  fitText(g, heading, w * 0.8, h * 0.13);
  g.fillText(heading, w / 2, h * 0.11);
  const rowH = (h * 0.78) / c.rows.length;
  c.rows.forEach(([rawLabel, price], i) => {
    const label = sceneText(rawLabel);
    const y = h * 0.22 + rowH * (i + 0.5);
    g.textAlign = 'left';
    fitText(g, label, w * 0.55, rowH * 0.5);
    g.fillText(label, w * 0.06, y);
    g.textAlign = 'right';
    g.fillText(price, w * 0.94, y);
  });
}

function drawWarning(g: CanvasRenderingContext2D, w: number, h: number, c: Extract<FaceContent, { kind: 'warning' }>): void {
  g.fillStyle = '#1b1b1b';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#e0b81c';
  g.beginPath();
  g.moveTo(w / 2, h * 0.06);
  g.lineTo(w * 0.94, h * 0.78);
  g.lineTo(w * 0.06, h * 0.78);
  g.closePath();
  g.fill();
  g.fillStyle = '#1b1b1b';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${h * 0.4}px ${SCENE_FONT_FAMILY}`;
  g.fillText('!', w / 2, h * 0.5);
  const text = sceneText(c.text);
  fitText(g, text, w * 0.94, h * 0.1);
  g.fillStyle = '#e8e6da';
  g.fillText(text, w / 2, h * 0.9);
}

/**
 * Mirror: a painted "reflection" of the room (not a real reflection). Variant 1 adds a
 * dark standing figure that has no counterpart in the room.
 */
function drawMirror(g: CanvasRenderingContext2D, w: number, h: number, variant: 0 | 1): void {
  g.fillStyle = '#9db6bc';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#7f979d';
  g.fillRect(0, h * 0.62, w, h * 0.38);
  g.strokeStyle = '#6c8389';
  g.lineWidth = Math.max(2, w * 0.008);
  for (let i = 1; i < 6; i++) {
    g.beginPath();
    g.moveTo((w * i) / 6, h * 0.62);
    g.lineTo((w * i) / 6, h);
    g.stroke();
  }
  g.fillStyle = '#e6f0f0';
  g.fillRect(w * 0.3, h * 0.05, w * 0.4, h * 0.05);
  g.fillStyle = '#566b70';
  g.fillRect(w * 0.08, h * 0.22, w * 0.2, h * 0.4);
  if (variant === 1) {
    g.fillStyle = '#10181a';
    g.beginPath();
    g.arc(w * 0.62, h * 0.32, w * 0.07, 0, Math.PI * 2);
    g.fill();
    g.fillRect(w * 0.54, h * 0.4, w * 0.16, h * 0.4);
    g.fillRect(w * 0.55, h * 0.78, w * 0.06, h * 0.22);
    g.fillRect(w * 0.63, h * 0.78, w * 0.06, h * 0.22);
  }
}

/** Floor overlay: variant 0 is fully transparent (the real floor shows); variant 1 is a diagonal checker. */
function drawFloorPattern(g: CanvasRenderingContext2D, w: number, h: number, variant: 0 | 1): void {
  g.clearRect(0, 0, w, h);
  if (variant === 0) return;
  const cell = w / 24;
  for (let y = 0; y * cell < h; y++) {
    for (let x = 0; x * cell < w; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? 'rgba(20,24,22,0.9)' : 'rgba(150,152,140,0.9)';
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  }
}

/** Render face content to a texture (the caller owns and disposes it). */
export function createFaceTexture(content: FaceContent, widthM: number, heightM: number): CanvasTexture {
  const { canvas, g } = context(widthM, heightM);
  const w = canvas.width;
  const h = canvas.height;
  switch (content.kind) {
    case 'sign':
      drawSign(g, w, h, content);
      break;
    case 'clock':
      drawClock(g, w, h, content);
      break;
    case 'poster':
      drawPoster(g, w, h, content);
      break;
    case 'screen':
      drawScreen(g, w, h, content);
      break;
    case 'priceBoard':
      drawPriceBoard(g, w, h, content);
      break;
    case 'warning':
      drawWarning(g, w, h, content);
      break;
    case 'mirror':
      drawMirror(g, w, h, content.variant ?? 0);
      break;
    case 'floorPattern':
      drawFloorPattern(g, w, h, content.variant);
      break;
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
