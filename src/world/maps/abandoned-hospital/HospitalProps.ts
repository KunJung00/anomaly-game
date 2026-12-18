/**
 * HospitalProps — low-poly prop catalogue for MAP_002. A prop is a handful of boxes (parts) in a local frame:
 * u runs along the prop's width, v along its depth (the front is +v), h is height. A placement rotates the
 * prop about the vertical axis (plan angle, counter-clockwise seen from above) and moves it to a plan position.
 *
 * Pure data: no three.js, so the placement rules can be tested without a renderer.
 */

export type PropKind =
  | 'bed'
  | 'wheelchair'
  | 'gurney'
  | 'ivStand'
  | 'cabinet'
  | 'shelf'
  | 'desk'
  | 'officeChair'
  | 'benchRow'
  | 'curtain'
  | 'lockerRow'
  | 'filingCabinet'
  | 'operatingTable'
  | 'operatingLamp'
  | 'monitor'
  | 'computer'
  | 'phone'
  | 'clock'
  | 'exitSign'
  | 'bin'
  | 'cart'
  | 'boxes'
  | 'mirror'
  | 'xray'
  | 'autopsyTable'
  | 'coldDrawers'
  | 'pipe'
  | 'counter'
  | 'laundryMachine';

export type MaterialKey =
  | 'steel'
  | 'rust'
  | 'wood'
  | 'plastic'
  | 'fabric'
  | 'fabricStained'
  | 'curtain'
  | 'paper'
  | 'cardboard'
  | 'locker'
  | 'white'
  | 'dark'
  | 'glass'
  | 'mirror'
  | 'screen'
  | 'exitSign'
  | 'indicator';

/** One box of a prop, in the prop's local frame. */
export interface Part {
  readonly m: MaterialKey;
  /** Size along u (width), v (depth) and h (height). */
  readonly su: number;
  readonly sv: number;
  readonly sh: number;
  /** Centre in u, v and height above the prop's base. */
  readonly cu: number;
  readonly cv: number;
  readonly ch: number;
}

export interface Footprint {
  readonly w: number;
  readonly d: number;
  /** Height of the collider (props with `collide` false have none). */
  readonly h: number;
  readonly collide: boolean;
  /** Hangs from the ceiling or sits on another prop: does not block the floor. */
  readonly floating: boolean;
}

const fp = (w: number, d: number, h: number, collide = true, floating = false): Footprint => ({ w, d, h, collide, floating });

export const FOOTPRINTS: Readonly<Record<PropKind, Footprint>> = {
  bed: fp(0.95, 2.0, 0.95),
  wheelchair: fp(0.65, 0.95, 0.95),
  gurney: fp(0.75, 2.0, 1.0),
  ivStand: fp(0.4, 0.4, 1.9, false),
  cabinet: fp(0.9, 0.45, 1.8),
  shelf: fp(1.2, 0.4, 1.9),
  desk: fp(1.5, 0.75, 0.8),
  officeChair: fp(0.55, 0.55, 0.95, false),
  benchRow: fp(1.9, 0.55, 0.8),
  curtain: fp(2.0, 0.1, 2.2, false),
  lockerRow: fp(1.8, 0.5, 1.9),
  filingCabinet: fp(0.5, 0.6, 1.3),
  operatingTable: fp(0.8, 1.9, 1.0),
  operatingLamp: fp(1.0, 1.0, 0.1, false, true),
  monitor: fp(0.5, 0.5, 1.5, false),
  computer: fp(0.5, 0.45, 0.4, false, true),
  phone: fp(0.2, 0.25, 0.1, false, true),
  clock: fp(0.4, 0.05, 0.4, false, true),
  exitSign: fp(0.5, 0.05, 0.2, false, true),
  bin: fp(0.35, 0.35, 0.5, false),
  cart: fp(0.9, 0.6, 1.0),
  boxes: fp(1.0, 0.8, 1.0),
  mirror: fp(1.0, 0.1, 1.3, false, true),
  xray: fp(1.2, 1.2, 2.2),
  autopsyTable: fp(0.8, 2.1, 1.0),
  coldDrawers: fp(2.4, 0.8, 2.0),
  pipe: fp(4.0, 0.2, 0.2, false, true),
  counter: fp(3.0, 0.8, 1.1),
  laundryMachine: fp(0.8, 0.8, 1.0),
};

const P = (m: MaterialKey, su: number, sv: number, sh: number, cu: number, cv: number, ch: number): Part => ({ m, su, sv, sh, cu, cv, ch });

/** The boxes of a prop. `variant` 1 is the dirtier or damaged version. */
export function partsOf(kind: PropKind, variant = 0): readonly Part[] {
  const cloth: MaterialKey = variant ? 'fabricStained' : 'fabric';
  switch (kind) {
    case 'bed':
      return [
        P('steel', 0.95, 2.0, 0.08, 0, 0, 0.42),
        P('steel', 0.06, 0.06, 0.4, -0.44, -0.95, 0.2),
        P('steel', 0.06, 0.06, 0.4, 0.44, -0.95, 0.2),
        P('steel', 0.06, 0.06, 0.4, -0.44, 0.95, 0.2),
        P('steel', 0.06, 0.06, 0.4, 0.44, 0.95, 0.2),
        P(cloth, 0.88, 1.85, 0.16, 0, 0, 0.58),
        P('white', 0.5, 0.3, 0.1, 0, -0.7, 0.71),
        P('steel', 0.95, 0.06, 0.95, 0, -0.99, 0.48),
        P('steel', 0.95, 0.06, 0.55, 0, 0.99, 0.28),
      ];
    case 'wheelchair':
      return [
        P(cloth, 0.45, 0.45, 0.07, 0, 0, 0.5),
        P(cloth, 0.45, 0.06, 0.45, 0, -0.2, 0.78),
        P('steel', 0.04, 0.5, 0.04, -0.24, 0, 0.62),
        P('steel', 0.04, 0.5, 0.04, 0.24, 0, 0.62),
        P('dark', 0.06, 0.6, 0.6, -0.31, -0.05, 0.3),
        P('dark', 0.06, 0.6, 0.6, 0.31, -0.05, 0.3),
        P('dark', 0.05, 0.18, 0.18, -0.25, 0.4, 0.1),
        P('dark', 0.05, 0.18, 0.18, 0.25, 0.4, 0.1),
        P('steel', 0.5, 0.04, 0.04, 0, -0.27, 1.02),
        P('steel', 0.35, 0.2, 0.03, 0, 0.35, 0.2),
      ];
    case 'gurney':
      return [
        P('steel', 0.72, 1.9, 0.06, 0, 0, 0.78),
        P('steel', 0.05, 0.05, 0.78, -0.3, -0.85, 0.39),
        P('steel', 0.05, 0.05, 0.78, 0.3, -0.85, 0.39),
        P('steel', 0.05, 0.05, 0.78, -0.3, 0.85, 0.39),
        P('steel', 0.05, 0.05, 0.78, 0.3, 0.85, 0.39),
        P('dark', 0.07, 0.1, 0.1, -0.3, -0.85, 0.05),
        P('dark', 0.07, 0.1, 0.1, 0.3, -0.85, 0.05),
        P('dark', 0.07, 0.1, 0.1, -0.3, 0.85, 0.05),
        P('dark', 0.07, 0.1, 0.1, 0.3, 0.85, 0.05),
        P(variant ? 'fabricStained' : 'white', 0.66, 1.8, 0.12, 0, 0, 0.9),
        P('steel', 0.03, 1.5, 0.04, -0.36, 0, 1.0),
        P('steel', 0.03, 1.5, 0.04, 0.36, 0, 1.0),
      ];
    case 'ivStand':
      return [
        P('steel', 0.4, 0.4, 0.03, 0, 0, 0.02),
        P('steel', 0.03, 0.03, 1.8, 0, 0, 0.92),
        P('steel', 0.4, 0.03, 0.03, 0, 0, 1.82),
        P('plastic', 0.14, 0.05, 0.25, 0, 0, 1.65),
      ];
    case 'cabinet':
      return [
        P('white', 0.9, 0.45, 1.8, 0, 0, 0.9),
        P('dark', 0.015, 0.02, 1.7, 0, 0.225, 0.9),
        P('steel', 0.03, 0.04, 0.18, -0.08, 0.24, 0.9),
        P('steel', 0.03, 0.04, 0.18, 0.08, 0.24, 0.9),
      ];
    case 'shelf':
      return [
        P('steel', 0.05, 0.05, 1.9, -0.57, -0.17, 0.95),
        P('steel', 0.05, 0.05, 1.9, 0.57, -0.17, 0.95),
        P('steel', 0.05, 0.05, 1.9, -0.57, 0.17, 0.95),
        P('steel', 0.05, 0.05, 1.9, 0.57, 0.17, 0.95),
        P('steel', 1.2, 0.4, 0.03, 0, 0, 0.25),
        P('steel', 1.2, 0.4, 0.03, 0, 0, 0.7),
        P('steel', 1.2, 0.4, 0.03, 0, 0, 1.15),
        P('steel', 1.2, 0.4, 0.03, 0, 0, 1.6),
        P('cardboard', 0.4, 0.3, 0.25, -0.3, 0, 0.395),
        P('paper', 0.3, 0.3, 0.2, 0.3, 0, 0.845),
        P('cardboard', 0.5, 0.3, 0.3, 0.1, 0, 1.315),
        P('paper', 0.25, 0.3, 0.2, -0.35, 0, 1.725),
      ];
    case 'desk':
      return [
        P('wood', 1.5, 0.75, 0.05, 0, 0, 0.75),
        P('wood', 0.05, 0.7, 0.72, -0.7, 0, 0.36),
        P('wood', 0.05, 0.7, 0.72, 0.7, 0, 0.36),
        P('wood', 1.4, 0.03, 0.4, 0, -0.33, 0.5),
      ];
    case 'officeChair':
      return [
        P(cloth, 0.5, 0.5, 0.08, 0, 0, 0.48),
        P(cloth, 0.5, 0.06, 0.5, 0, -0.24, 0.78),
        P('steel', 0.06, 0.06, 0.45, 0, 0, 0.22),
        P('steel', 0.5, 0.5, 0.04, 0, 0, 0.04),
      ];
    case 'benchRow':
      return [
        P('plastic', 0.55, 0.5, 0.06, -0.6, 0, 0.45),
        P('plastic', 0.55, 0.5, 0.06, 0, 0, 0.45),
        P('plastic', 0.55, 0.5, 0.06, 0.6, 0, 0.45),
        P('plastic', 1.8, 0.05, 0.3, 0, -0.22, 0.72),
        P('steel', 1.9, 0.05, 0.05, 0, 0.2, 0.4),
        P('steel', 0.05, 0.5, 0.45, -0.9, 0, 0.22),
        P('steel', 0.05, 0.5, 0.45, 0.9, 0, 0.22),
      ];
    case 'curtain':
      return [P('curtain', 1.9, 0.04, 2.1, 0, 0, 1.15), P('steel', 2.0, 0.03, 0.03, 0, 0, 2.22)];
    case 'lockerRow':
      return [
        P('locker', 0.6, 0.5, 1.9, -0.6, 0, 0.95),
        P('locker', 0.6, 0.5, 1.9, 0, 0, 0.95),
        P('locker', 0.6, 0.5, 1.9, 0.6, 0, 0.95),
        P('dark', 0.02, 0.02, 1.8, -0.3, 0.26, 0.95),
        P('dark', 0.02, 0.02, 1.8, 0.3, 0.26, 0.95),
        P('dark', 0.4, 0.02, 0.1, -0.6, 0.26, 1.65),
        P('dark', 0.4, 0.02, 0.1, 0, 0.26, 1.65),
        P('dark', 0.4, 0.02, 0.1, 0.6, 0.26, 1.65),
      ];
    case 'filingCabinet':
      return [
        P('steel', 0.5, 0.6, 1.3, 0, 0, 0.65),
        P('dark', 0.46, 0.02, 0.02, 0, 0.31, 0.3),
        P('dark', 0.46, 0.02, 0.02, 0, 0.31, 0.6),
        P('dark', 0.46, 0.02, 0.02, 0, 0.31, 0.9),
      ];
    case 'operatingTable':
      return [
        P('steel', 0.7, 1.9, 0.08, 0, 0, 0.95),
        P('steel', 0.3, 0.3, 0.9, 0, 0, 0.45),
        P('steel', 0.7, 0.9, 0.06, 0, 0, 0.03),
        P('steel', 0.5, 0.3, 0.05, 0, -0.85, 1.0),
      ];
    case 'operatingLamp':
      return [
        P('steel', 0.15, 0.15, 0.15, 0, 0, 3.7),
        P('steel', 0.05, 1.0, 0.05, 0, 0.5, 3.55),
        P('white', 0.8, 0.8, 0.08, 0, 1.0, 3.2),
        P('indicator', 0.1, 0.05, 0.1, 0, 1.0, 3.14),
      ];
    case 'monitor':
      return [
        P('steel', 0.5, 0.5, 0.04, 0, 0, 0.02),
        P('steel', 0.04, 0.04, 1.3, 0, 0, 0.65),
        P('dark', 0.5, 0.08, 0.4, 0, 0, 1.35),
        P('screen', 0.44, 0.02, 0.32, 0, 0.05, 1.35),
      ];
    case 'computer':
      return [
        P('dark', 0.5, 0.05, 0.35, 0, -0.1, 0.28),
        P('screen', 0.44, 0.02, 0.29, 0, -0.07, 0.28),
        P('dark', 0.4, 0.14, 0.02, 0, 0.12, 0.01),
      ];
    case 'phone':
      return [P('dark', 0.18, 0.22, 0.08, 0, 0, 0.04), P('dark', 0.05, 0.2, 0.04, 0.04, 0, 0.1)];
    case 'clock':
      return [P('white', 0.4, 0.05, 0.4, 0, 0, 0), P('dark', 0.36, 0.02, 0.36, 0, 0.03, 0), P('white', 0.02, 0.01, 0.14, 0, 0.04, 0.05)];
    case 'exitSign':
      return [P('exitSign', 0.5, 0.05, 0.2, 0, 0, 0)];
    case 'bin':
      return [P('plastic', 0.35, 0.35, 0.5, 0, 0, 0.25), P('dark', 0.38, 0.38, 0.03, 0, 0, 0.5)];
    case 'cart':
      return [
        P('steel', 0.9, 0.6, 0.04, 0, 0, 0.3),
        P('steel', 0.9, 0.6, 0.04, 0, 0, 0.85),
        P('steel', 0.04, 0.04, 0.9, -0.43, -0.28, 0.45),
        P('steel', 0.04, 0.04, 0.9, 0.43, -0.28, 0.45),
        P('steel', 0.04, 0.04, 0.9, -0.43, 0.28, 0.45),
        P('steel', 0.04, 0.04, 0.9, 0.43, 0.28, 0.45),
        P(cloth, 0.8, 0.5, 0.45, 0, 0, 1.1),
        P('dark', 0.07, 0.07, 0.07, -0.4, -0.25, 0.05),
        P('dark', 0.07, 0.07, 0.07, 0.4, -0.25, 0.05),
      ];
    case 'boxes':
      return [
        P('cardboard', 0.5, 0.6, 0.4, -0.25, 0, 0.2),
        P('cardboard', 0.5, 0.6, 0.5, 0.25, 0, 0.25),
        P('cardboard', 0.4, 0.4, 0.3, -0.2, 0.05, 0.55),
        P('paper', 0.3, 0.3, 0.2, 0.3, 0, 0.6),
      ];
    case 'mirror':
      return [P('steel', 0.9, 0.05, 1.3, 0, 0, 0), P('mirror', 0.8, 0.02, 1.2, 0, 0.03, 0)];
    case 'xray':
      return [
        P('steel', 1.2, 1.2, 0.1, 0, 0, 0.05),
        P('steel', 0.2, 0.2, 2.0, -0.45, -0.45, 1.05),
        P('steel', 0.15, 1.1, 0.15, -0.45, 0.05, 2.0),
        P('white', 0.5, 0.5, 0.5, -0.45, 0.55, 1.85),
        P('plastic', 0.5, 0.08, 0.6, 0.45, 0.4, 1.0),
      ];
    case 'autopsyTable':
      return [
        P('steel', 0.8, 2.1, 0.06, 0, 0, 0.92),
        P('dark', 0.1, 1.6, 0.02, 0, 0, 0.96),
        P('steel', 0.3, 0.3, 0.88, 0, 0, 0.44),
        P('steel', 0.7, 1.4, 0.05, 0, 0, 0.03),
        P('steel', 0.04, 2.1, 0.06, -0.38, 0, 0.98),
        P('steel', 0.04, 2.1, 0.06, 0.38, 0, 0.98),
      ];
    case 'coldDrawers': {
      const parts: Part[] = [P('steel', 2.4, 0.8, 2.0, 0, 0, 1.0)];
      for (const cu of [-0.58, 0.58]) {
        for (const ch of [0.45, 1.0, 1.55]) {
          parts.push(P('dark', 1.05, 0.02, 0.5, cu, 0.41, ch), P('steel', 0.3, 0.04, 0.04, cu, 0.44, ch));
        }
      }
      return parts;
    }
    case 'pipe':
      return [P(variant ? 'steel' : 'rust', 4.0, 0.15, 0.15, 0, 0, 3.45)];
    case 'counter':
      return [P('wood', 3.0, 0.8, 1.0, 0, 0, 0.5), P('white', 3.1, 0.9, 0.06, 0, 0, 1.03)];
    case 'laundryMachine':
      return [
        P('white', 0.8, 0.8, 1.0, 0, 0, 0.5),
        P('dark', 0.5, 0.02, 0.5, 0, 0.41, 0.5),
        P('steel', 0.8, 0.2, 0.1, 0, -0.3, 1.05),
      ];
  }
}

/** A prop placed in the map, in plan coordinates. */
export interface PropPlacement {
  readonly kind: PropKind;
  readonly x: number;
  readonly y: number;
  /** Plan angle in radians, counter-clockwise seen from above. 0 = front faces north (+y). */
  readonly rot: number;
  /** Height of the prop's base above the floor (wall mounts, desktop items). */
  readonly lift: number;
  readonly variant: number;
  /** Stable target id when an anomaly may change this prop. Such props are built as separate objects. */
  readonly target?: string;
  /** The prop is absent in the normal state and only appears when an anomaly adds it. */
  readonly hidden?: boolean;
}

/** Axis-aligned box of a placement's footprint in plan coordinates. */
export function placementBounds(p: PropPlacement): { x0: number; x1: number; y0: number; y1: number } {
  const { w, d } = FOOTPRINTS[p.kind];
  const c = Math.abs(Math.cos(p.rot));
  const s = Math.abs(Math.sin(p.rot));
  const hx = (w * c + d * s) / 2;
  const hy = (w * s + d * c) / 2;
  return { x0: p.x - hx, x1: p.x + hx, y0: p.y - hy, y1: p.y + hy };
}
