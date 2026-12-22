/**
 * GhostCatalog — the ten ghosts of MAP_002 and how each behaves (LEVEL_DESIGN_MAP_002.md section 6.1a, approved).
 * Pure data. Since 2026-12-22 each ghost is also an anomaly (HospitalAnomalies builds those definitions from this list), so
 * a ghost appears only in the rounds that chose it.
 *
 * Rule (approved 2026-12-21): a ghost is a figure that appears and leaves NOTHING behind. Anything that makes an object
 * act (doors, screens and machines waking up) belongs to the anomaly events, so ghosts only flicker or cut the light,
 * cast a shadow, make a sound or upset the flashlight. The morgue is left to the anomaly events as well.
 */

export type GhostId =
  | 'faceless'
  | 'nurse'
  | 'patient'
  | 'lostChild'
  | 'doctor'
  | 'reflection'
  | 'forgotten'
  | 'crawler'
  | 'surgeon'
  | 'silentPatient';

export const GHOST_IDS: readonly GhostId[] = [
  'faceless',
  'nurse',
  'patient',
  'lostChild',
  'doctor',
  'reflection',
  'forgotten',
  'crawler',
  'surgeon',
  'silentPatient',
];

/** When the player can see the ghost. */
export type Visibility = 'beam' | 'always' | 'mirror' | 'doorLight';
/** How its position changes. */
export type Movement = 'static' | 'walk' | 'teleport' | 'crawl' | 'creep' | 'flee';

export type EffectType = 'flicker' | 'blackout' | 'shadow' | 'flashlight' | 'sound';

export interface GhostEffect {
  readonly type: EffectType;
  /** Seconds after the event starts. */
  readonly at: number;
  /** Sound id (HGH_.., see HospitalSounds) for 'sound'. */
  readonly sound?: string;
}

/** How a ghost reacts to the local player (a client-side detail; the shared timeline stays the same). */
export interface Reactions {
  /** Stands still while the player is looking at it. */
  readonly stopWhenObserved?: boolean;
  /** Fades away for good when the player looks at it. */
  readonly vanishWhenObserved?: boolean;
  /** Fades away for good when the player comes closer than this (metres). */
  readonly vanishNear?: number;
  /** Runs away when the player comes closer than this (metres). */
  readonly fleeNear?: number;
  /** Turns its head toward the player. */
  readonly turnHead?: 'fast' | 'medium' | 'slow';
  /** Walks toward the player (m/s) while nobody is looking. */
  readonly approachWhenUnobserved?: number;
  /** Jumps to another spot while nobody is looking. */
  readonly teleportWhenUnobserved?: boolean;
  /** Copies the player's side-to-side movement (the mirror figure). */
  readonly mirrorsPlayer?: boolean;
}

export interface GhostDef {
  readonly id: GhostId;
  readonly name: string;
  /** Relative chance of being picked. */
  readonly weight: number;
  /** Rooms or corridors (ids from HospitalLayout) where the ghost may appear. */
  readonly spaces: readonly string[];
  readonly visibility: Visibility;
  readonly movement: Movement;
  /** Speed in m/s for walking and crawling ghosts. */
  readonly speed: number;
  /** How long the event lasts (seconds). */
  readonly duration: number;
  readonly reacts: Reactions;
  readonly effects: readonly GhostEffect[];
  /** Height of the figure in metres (the child is small, the crawler is low). */
  readonly height: number;
}

const effect = (type: EffectType, at: number, sound?: string): GhostEffect => ({ type, at, ...(sound ? { sound } : {}) });

export const GHOSTS: readonly GhostDef[] = [
  {
    id: 'faceless',
    name: 'The Faceless',
    weight: 12,
    spaces: ['MC1', 'SC1', 'SC2', 'SC8', 'PATIENT_WARD_B', 'EXAMINATION_ROOM', 'MEDICAL_RECORDS', 'EQUIPMENT_STORAGE'],
    visibility: 'beam',
    movement: 'teleport',
    speed: 0,
    duration: 14,
    reacts: { turnHead: 'fast', vanishNear: 2, teleportWhenUnobserved: true },
    effects: [effect('flashlight', 3), effect('sound', 0.5, 'HGH_FACELESS')],
    height: 2.1,
  },
  {
    id: 'nurse',
    name: 'The Nurse',
    weight: 10,
    // SC3 to SC5 ring the courtyard: she is seen through the glass
    spaces: ['MC1', 'SC1', 'SC2', 'SC3', 'SC4', 'SC5'],
    visibility: 'always',
    movement: 'walk',
    speed: 0.7,
    duration: 16,
    reacts: { stopWhenObserved: true },
    effects: [effect('flicker', 1), effect('sound', 0.5, 'HGH_NURSE')],
    height: 1.7,
  },
  {
    id: 'patient',
    name: 'The Patient',
    weight: 10,
    spaces: ['PATIENT_WARD_B'],
    visibility: 'doorLight',
    movement: 'static',
    speed: 0,
    duration: 12,
    reacts: { turnHead: 'medium' },
    effects: [effect('flicker', 0.5), effect('sound', 1, 'HGH_PATIENT')],
    height: 1.25,
  },
  {
    id: 'lostChild',
    name: 'The Lost Child',
    weight: 9,
    spaces: ['MC1', 'SC1', 'SC4'],
    visibility: 'always',
    movement: 'flee',
    speed: 3,
    duration: 11,
    reacts: { fleeNear: 6 },
    effects: [effect('shadow', 1), effect('sound', 0.3, 'HGH_LOST_CHILD')],
    height: 1.0,
  },
  {
    id: 'doctor',
    name: 'The Doctor',
    weight: 9,
    spaces: ['DOCTOR_OFFICE', 'EXAMINATION_ROOM'],
    visibility: 'doorLight',
    movement: 'static',
    speed: 0,
    duration: 10,
    reacts: {},
    effects: [effect('flicker', 2), effect('sound', 6, 'HGH_DOCTOR')],
    height: 1.95,
  },
  {
    id: 'reflection',
    name: 'The Reflection',
    weight: 7,
    spaces: ['STAFF_LOCKER_ROOM', 'DOCTOR_OFFICE', 'PATIENT_ROOM_01'],
    visibility: 'mirror',
    movement: 'static',
    speed: 0,
    duration: 5,
    reacts: { mirrorsPlayer: true },
    effects: [effect('sound', 0.2, 'HGH_REFLECTION')],
    height: 1.8,
  },
  {
    id: 'forgotten',
    name: 'The Forgotten',
    weight: 8,
    spaces: ['COLD_STORAGE', 'AUTOPSY_ROOM'],
    visibility: 'always',
    movement: 'creep',
    speed: 0.6,
    duration: 18,
    reacts: { vanishWhenObserved: true, approachWhenUnobserved: 0.6 },
    effects: [effect('blackout', 2), effect('sound', 0.5, 'HGH_FORGOTTEN')],
    height: 1.9,
  },
  {
    id: 'crawler',
    name: 'The Crawler',
    weight: 8,
    spaces: ['PATIENT_WARD_A', 'RESTRICTED_WARD', 'ABANDONED_TREATMENT', 'EMERGENCY_ROOM'],
    visibility: 'beam',
    movement: 'crawl',
    speed: 2.6,
    duration: 9,
    reacts: { stopWhenObserved: true },
    effects: [effect('sound', 0.5, 'HGH_CRAWLER'), effect('shadow', 1)],
    height: 0.6,
  },
  {
    id: 'surgeon',
    name: 'The Surgeon',
    weight: 7,
    spaces: ['OPERATING_ROOM'],
    visibility: 'doorLight',
    movement: 'walk',
    speed: 0.8,
    duration: 12,
    reacts: {},
    effects: [effect('sound', 0.2, 'HGH_SURGEON'), effect('flicker', 1), effect('shadow', 1.5), effect('flashlight', 4)],
    height: 2.0,
  },
  {
    id: 'silentPatient',
    name: 'The Silent Patient',
    weight: 8,
    spaces: ['ISOLATION_ROOM'],
    visibility: 'doorLight',
    movement: 'static',
    speed: 0,
    duration: 12,
    reacts: { turnHead: 'slow' },
    effects: [effect('flicker', 1), effect('sound', 2, 'HGH_SILENT_PATIENT')],
    height: 1.25,
  },
];

export const GHOST_BY_ID: ReadonlyMap<GhostId, GhostDef> = new Map(GHOSTS.map((g) => [g.id, g]));
