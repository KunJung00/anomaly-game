import type { ScareDef } from './ScareTypes';

/**
 * The scare catalog. Audit rules (checked by tests/unit/scareCatalog.test.ts):
 * - sound ids are `SCR...` only, never an anomaly or ambient sound;
 * - no silhouette in G or E (anomalies AN021 / AN014), no light scare in F or H (AN016 / decision area);
 * - nothing in H; T3 only from location and linger, only in A-D;
 * - no scare references any prop or anomaly target.
 */
export const SCARE_CATALOG: readonly ScareDef[] = [
  { id: 'SC101', tier: 1, name: 'Sub-bass drop', scope: 'room', sources: ['random', 'early', 'location'], areas: 'ABCDEFG', visual: 'none', soundId: 'SCR01', positional: false, impactMs: 600, durationMs: 1500, variants: 3 },
  { id: 'SC102', tier: 1, name: 'Distant horn', scope: 'room', sources: ['random', 'early'], areas: 'ABDG', visual: 'none', soundId: 'SCR02', positional: false, impactMs: 400, durationMs: 1400, variants: 3 },
  { id: 'SC103', tier: 1, name: 'Reverse swell', scope: 'room', sources: ['random', 'early', 'location'], areas: 'ABCDEFG', visual: 'none', soundId: 'SCR03', positional: false, impactMs: 900, durationMs: 1100, variants: 3 },
  { id: 'SC104', tier: 1, name: 'Air thump', scope: 'area', sources: ['random', 'location'], areas: 'ABDG', visual: 'none', soundId: 'SCR04', positional: true, impactMs: 0, durationMs: 900, variants: 3 },
  { id: 'SC105', tier: 1, name: 'Static burst', scope: 'room', sources: ['random', 'early'], areas: 'ABCD', visual: 'none', soundId: 'SCR05', positional: false, impactMs: 0, durationMs: 700, variants: 3 },
  { id: 'SC106', tier: 1, name: 'Light dip', scope: 'area', sources: ['random', 'location'], areas: 'ABCDEG', visual: 'lightDip', soundId: 'SCR06', positional: false, impactMs: 150, durationMs: 1300, variants: 3 },
  { id: 'SC201', tier: 2, name: 'Peripheral shadow', scope: 'player', sources: ['location', 'linger', 'isolation'], areas: 'ABCDF', visual: 'shadow', soundId: 'SCR07', positional: false, impactMs: 400, durationMs: 1200, variants: 4 },
  { id: 'SC202', tier: 2, name: 'Lights-out beat', scope: 'area', sources: ['location', 'linger'], areas: 'ABCDEG', visual: 'lightsOut', soundId: 'SCR06', positional: false, impactMs: 300, durationMs: 1600, variants: 3 },
  { id: 'SC203', tier: 2, name: 'Close stinger', scope: 'player', sources: ['random', 'location', 'linger', 'isolation'], areas: 'ABCDEFG', visual: 'none', soundId: 'SCR08', positional: false, impactMs: 0, durationMs: 1000, variants: 3 },
  { id: 'SC204', tier: 2, name: 'Doorway pass', scope: 'player', sources: ['location', 'linger'], areas: 'ABCD', visual: 'doorway', soundId: 'SCR07', positional: false, impactMs: 300, durationMs: 1200, variants: 4 },
  { id: 'SC301', tier: 3, name: 'Silhouette lunge', scope: 'player', sources: ['location', 'linger'], areas: 'ABCD', visual: 'lunge', soundId: 'SCR09', positional: false, impactMs: 700, durationMs: 2400, variants: 4 },
  { id: 'SC302', tier: 3, name: 'Blackout reveal', scope: 'player', sources: ['location', 'linger'], areas: 'ABCD', visual: 'blackout', soundId: 'SCR09', positional: false, impactMs: 600, durationMs: 2000, variants: 4 },
];

const BY_ID = new Map(SCARE_CATALOG.map((d) => [d.id, d]));

export function scareDef(id: string): ScareDef | null {
  return BY_ID.get(id) ?? null;
}
