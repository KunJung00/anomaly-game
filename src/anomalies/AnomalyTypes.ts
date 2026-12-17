import type { AreaId } from '../world/maps/abandoned-station/StationLayout';

export type AnomalyCategory = 'object' | 'spatial' | 'entity' | 'visual' | 'audio' | 'event' | 'temporal' | 'information';
export type DifficultyLabel = 'Very Easy' | 'Easy' | 'Medium' | 'Hard' | 'Expert';
export type Visibility = 'always' | 'proximity' | 'line-of-sight';

/** Each dimension is scored 0-5 (specification section 9.3). */
export interface DifficultyScores {
  visibility: number;
  subtlety: number;
  detectionTime: number;
  memoryLoad: number;
  ambiguity: number;
}

export interface AnomalyDefinition {
  id: string;
  name: string;
  primaryType: AnomalyCategory;
  secondaryTags: readonly string[];
  description: string;
  areaId: AreaId;
  /** Stable Target ID of the prop the anomaly changes. */
  targetId: string;
  normalState: string;
  anomalyState: string;
  scores: DifficultyScores;
  /** Independent of difficulty (specification section 9.3). */
  spawnWeight: number;
  minRound: number;
  maxRound: number | null;
  visibility: Visibility;
  /** Seconds the anomaly lasts once applied; null = until the round ends. */
  duration: number | null;
  /** Anomalies sharing a group never run together. */
  conflictGroup: string;
  multiplayerSupported: boolean;
  /** Anomaly tags the target prop must support. */
  requiredTags: readonly string[];
  enabled: boolean;
  /** Why the anomaly is disabled, if it is. */
  note?: string;
}
