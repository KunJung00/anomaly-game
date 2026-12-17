import type { FaceContent } from '../world/props/FaceContent';
import type { PropStatePatch } from '../world/props/PropState';

/**
 * Behaviour of an anomaly = how it changes its target. It is derived from the
 * target's normal state, so the change is always relative to what the player
 * saw as normal. Anomalies that need systems that do not exist yet (audio,
 * water, new props) have no behaviour and stay disabled in the database.
 */
export type AnomalyBehavior = (normal: PropStatePatch) => PropStatePatch;

function face0(normal: PropStatePatch): FaceContent {
  const content = normal.faces?.[0];
  if (!content) {
    throw new Error('target has no face content');
  }
  return content;
}

function sign(normal: PropStatePatch, edit: (lines: readonly string[]) => readonly string[], faces = [0]): PropStatePatch {
  const out: Record<number, FaceContent> = {};
  for (const i of faces) {
    const c = normal.faces?.[i];
    if (!c || c.kind !== 'sign') throw new Error('target face is not a sign');
    out[i] = { ...c, lines: edit(c.lines) };
  }
  return { faces: out };
}

export const ANOMALY_BEHAVIORS: Readonly<Record<string, AnomalyBehavior>> = {
  // Entrance
  AN001: () => ({ variant: 'open' }),
  AN002: (n) => sign(n, () => ['ASHFORD CENTAL']),
  AN003: () => ({ yawOffset: Math.PI / 2 }),
  // Main Hall
  AN004: () => ({ faces: { 0: { kind: 'clock', hour: 12, minute: 35 } } }),
  AN005: () => ({ faces: { 0: { kind: 'screen', lines: ['NO SIGNAL', '- - - -'], tone: 'amber' } } }),
  AN006: () => ({ faces: { 0: { kind: 'floorPattern', variant: 1 } } }),
  // Ticket Office
  AN008: () => ({}),
  AN007: () => ({ visible: false }),
  AN009: (n) => {
    const c = face0(n);
    if (c.kind !== 'priceBoard') throw new Error('target face is not a price board');
    return { faces: { 0: { kind: 'priceBoard', rows: c.rows.map((row, i) => (i === 1 ? [row[0], '14.50'] as const : row)) } } };
  },
  // Waiting Area
  AN010: () => ({ visible: false }),
  AN011: (n) => {
    const c = face0(n);
    if (c.kind !== 'poster') throw new Error('target face is not a poster');
    return { faces: { 0: { kind: 'poster', variant: c.variant === 3 ? 0 : 3 } } };
  },
  AN012: () => ({ faces: { 0: { kind: 'screen', lines: ['NEXT TRAIN', 'PLATFORM 3   04:12', 'CITY LINE'], tone: 'amber' } } }),
  // Restroom
  AN013: () => ({ variant: 'running' }),
  AN015: () => ({}),
  AN014: () => ({ faces: { 0: { kind: 'mirror', variant: 1 } } }),
  // Maintenance Room
  AN016: () => ({ variant: 'open' }),
  AN018: () => ({}),
  AN017: () => ({ visible: false }),
  // Train Platform
  AN019: () => ({ visible: true }),
  AN021: () => ({ visible: true }),
  AN022: () => ({ variant: 'warped' }),
  AN020: (n) => sign(n, () => ['PLATFORM 2', 'ASHFORD CENTRAL'], [0, 1]),
  // Exit Gate
  AN023: () => ({ variant: 'open' }),
  AN024: (n) => {
    const c = face0(n);
    if (c.kind !== 'sign') throw new Error('target face is not a sign');
    return { faces: { 0: { ...c, arrow: 'down' } } };
  },
};
