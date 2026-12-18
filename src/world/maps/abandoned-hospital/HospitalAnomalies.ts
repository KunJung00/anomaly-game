import type { AnomalyBehavior } from '../../../anomalies/AnomalyBehavior';
import type { AnomalyDefinition, DifficultyScores } from '../../../anomalies/AnomalyTypes';

/**
 * Starter anomaly set for MAP_002: 20 object changes (missing, turned, added) on props the player passes.
 *
 * STATUS: DRAFT. The master design left anomaly targets undefined ("Anomaly target locations" are pending), so this is
 * a first set built only from the props that exist. It is meant to be reviewed and replaced by the owner. Zone letters
 * A to E stand in for the station's area ids. Ghost events are separate and never use these definitions.
 */

const scores = (visibility: number, subtlety: number, detectionTime: number, memoryLoad: number, ambiguity: number): DifficultyScores => ({
  visibility,
  subtlety,
  detectionTime,
  memoryLoad,
  ambiguity,
});

type Area = AnomalyDefinition['areaId'];

interface Spec {
  id: string;
  name: string;
  area: Area;
  target: string;
  kind: 'missing' | 'turned' | 'added';
  where: string;
  difficulty: DifficultyScores;
  weight?: number;
  minRound?: number;
}

const def = (s: Spec): AnomalyDefinition => ({
  id: s.id,
  name: s.name,
  primaryType: s.kind === 'added' ? 'spatial' : 'object',
  secondaryTags: ['hospital', s.kind],
  description: `${s.name} (${s.where}).`,
  areaId: s.area,
  targetId: s.target,
  normalState: s.kind === 'added' ? 'The corridor is empty here.' : 'The object stands where it always stands.',
  anomalyState: s.kind === 'missing' ? 'The object is gone.' : s.kind === 'turned' ? 'The object is turned away from its usual direction.' : 'An object stands in the empty corridor.',
  scores: s.difficulty,
  spawnWeight: s.weight ?? 10,
  minRound: s.minRound ?? 1,
  maxRound: null,
  visibility: 'line-of-sight',
  duration: null,
  conflictGroup: `target-${s.target}`,
  multiplayerSupported: true,
  requiredTags: [],
  enabled: true,
});

export const HOSPITAL_ANOMALIES: readonly AnomalyDefinition[] = [
  def({ id: 'HA001', name: 'Wheelchair is missing', area: 'A', target: 'T-WHEELCHAIR-LOBBY', kind: 'missing', where: 'Main Lobby', difficulty: scores(1, 1, 1, 1, 1) }),
  def({ id: 'HA002', name: 'IV stand is missing', area: 'A', target: 'T-IVSTAND-LOBBY', kind: 'missing', where: 'Main Lobby', difficulty: scores(2, 3, 2, 3, 2) }),
  def({ id: 'HA003', name: 'Reception chair is missing', area: 'A', target: 'T-CHAIR-RECEPTION', kind: 'missing', where: 'Reception', difficulty: scores(2, 2, 2, 2, 2) }),
  def({ id: 'HA004', name: 'Wheelchair is turned', area: 'B', target: 'T-WHEELCHAIR-WARDA', kind: 'turned', where: 'Patient Ward A', difficulty: scores(2, 3, 3, 3, 3), minRound: 2 }),
  def({ id: 'HA005', name: 'Wheelchair is missing', area: 'B', target: 'T-WHEELCHAIR-WARDB', kind: 'missing', where: 'Patient Ward B', difficulty: scores(2, 2, 2, 2, 2) }),
  def({ id: 'HA006', name: 'Gurney is turned', area: 'B', target: 'T-GURNEY-WARDB', kind: 'turned', where: 'Patient Ward B', difficulty: scores(2, 3, 3, 3, 2) }),
  def({ id: 'HA007', name: 'Cabinet is turned around', area: 'B', target: 'T-CABINET-NURSE', kind: 'turned', where: 'Nurse Station', difficulty: scores(3, 3, 3, 3, 3), minRound: 2 }),
  def({ id: 'HA008', name: 'Bed is turned', area: 'B', target: 'T-BED-ROOM02', kind: 'turned', where: 'Patient Room 02', difficulty: scores(3, 3, 3, 4, 3), minRound: 2 }),
  def({ id: 'HA009', name: 'Curtain is missing', area: 'B', target: 'T-CURTAIN-ISO', kind: 'missing', where: 'Isolation Room', difficulty: scores(3, 3, 3, 3, 3) }),
  def({ id: 'HA010', name: 'Wheelchair is missing', area: 'B', target: 'T-WHEELCHAIR-ISO', kind: 'missing', where: 'Isolation Room', difficulty: scores(3, 2, 3, 3, 2) }),
  def({ id: 'HA011', name: 'Gurney is missing', area: 'C', target: 'T-GURNEY-ER', kind: 'missing', where: 'Emergency Room', difficulty: scores(2, 2, 2, 2, 2) }),
  def({ id: 'HA012', name: 'Operating lamp is missing', area: 'C', target: 'T-LAMP-OR', kind: 'missing', where: 'Operating Room', difficulty: scores(3, 3, 3, 3, 3), minRound: 2 }),
  def({ id: 'HA013', name: 'Boxes are missing', area: 'C', target: 'T-BOXES-MEDSTORE', kind: 'missing', where: 'Medical Storage', difficulty: scores(3, 4, 3, 4, 3), minRound: 3 }),
  def({ id: 'HA014', name: 'Laundry cart is missing', area: 'D', target: 'T-CART-LAUNDRY', kind: 'missing', where: 'Laundry Room', difficulty: scores(3, 3, 3, 3, 3) }),
  def({ id: 'HA015', name: 'Gurney is turned', area: 'E', target: 'T-GURNEY-MORGUE', kind: 'turned', where: 'Morgue', difficulty: scores(3, 3, 3, 3, 3), minRound: 2 }),
  def({ id: 'HA016', name: 'Wheelchair stands in the main corridor', area: 'A', target: 'T-X-WHEELCHAIR-MC1', kind: 'added', where: 'Main Corridor', difficulty: scores(1, 1, 1, 1, 1) }),
  def({ id: 'HA017', name: 'Gurney stands in the main corridor', area: 'A', target: 'T-X-GURNEY-MC1', kind: 'added', where: 'Main Corridor', difficulty: scores(1, 1, 1, 1, 1) }),
  def({ id: 'HA018', name: 'IV stand stands in the main corridor', area: 'B', target: 'T-X-IVSTAND-MC1', kind: 'added', where: 'Main Corridor', difficulty: scores(2, 2, 2, 2, 2) }),
  def({ id: 'HA019', name: 'Wheelchair stands in the corridor', area: 'B', target: 'T-X-WHEELCHAIR-SC1', kind: 'added', where: 'Secondary Corridor 1', difficulty: scores(2, 2, 2, 2, 2) }),
  def({ id: 'HA020', name: 'Gurney stands in the corridor', area: 'D', target: 'T-X-GURNEY-SC2', kind: 'added', where: 'Secondary Corridor 2', difficulty: scores(3, 3, 3, 3, 3), minRound: 2 }),
];

/** How each anomaly changes its target, relative to the target's normal state. */
export const HOSPITAL_BEHAVIORS: Readonly<Record<string, AnomalyBehavior>> = Object.fromEntries(
  HOSPITAL_ANOMALIES.map((a): [string, AnomalyBehavior] => {
    if (a.secondaryTags.includes('missing')) return [a.id, () => ({ visible: false })];
    if (a.secondaryTags.includes('added')) return [a.id, () => ({ visible: true })];
    const turn = a.id === 'HA007' ? Math.PI : Math.PI / 2;
    return [a.id, () => ({ yawOffset: turn })];
  }),
);
