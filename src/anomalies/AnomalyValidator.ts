import { PROP_PLACEMENTS } from '../world/maps/abandoned-station/StationProps';
import { PROP_TYPES } from '../world/props/PropTypes';
import { difficultyScore } from './Difficulty';
import type { AnomalyDefinition } from './AnomalyTypes';

export interface ValidationIssue {
  anomalyId: string;
  message: string;
}

/**
 * Static validation of anomaly data against the prop placement table
 * (specification 9.4: target exists, target supports the anomaly, data is sane).
 * Runtime checks (conflicts, rounds, application) belong to the spawner.
 */
export function validateAnomalies(definitions: readonly AnomalyDefinition[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const placements = new Map(PROP_PLACEMENTS.map((p) => [p.id, p]));
  const seenIds = new Set<string>();

  for (const a of definitions) {
    const add = (message: string): void => {
      issues.push({ anomalyId: a.id, message });
    };
    if (seenIds.has(a.id)) add('duplicate anomaly ID');
    seenIds.add(a.id);
    if (!/^AN\d{3}$/.test(a.id)) add('ID must look like AN001');
    if (a.spawnWeight <= 0) add('spawnWeight must be positive');
    if (a.minRound < 1) add('minRound must be at least 1');
    if (a.maxRound !== null && a.maxRound < a.minRound) add('maxRound is below minRound');
    if (!a.normalState.trim() || !a.anomalyState.trim()) add('normalState and anomalyState are required');
    try {
      difficultyScore(a.scores);
    } catch (error) {
      add((error as Error).message);
    }

    // Disabled anomalies may point at targets that do not exist yet.
    if (!a.enabled) continue;
    const placement = placements.get(a.targetId);
    if (!placement) {
      add(`target ${a.targetId} does not exist`);
      continue;
    }
    const type = PROP_TYPES[placement.type];
    if (!type.targetable) add(`target ${a.targetId} is merged decor, not a targetable prop`);
    if (placement.area !== a.areaId) add(`target is in area ${placement.area}, anomaly says ${a.areaId}`);
    for (const tag of a.requiredTags) {
      if (!type.anomalyTags.includes(tag)) add(`target type ${type.assetId} does not support tag "${tag}"`);
    }
  }
  return issues;
}
