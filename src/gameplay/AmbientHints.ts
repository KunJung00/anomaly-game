import { ANOMALY_DEFINITIONS } from '../anomalies/AnomalyDatabase';
import { NO_HINTS } from '../ambient/AmbientTypes';
import type { AnomalyHints } from '../ambient/AmbientTypes';

/**
 * Yes/no facts about the active anomalies that an ambient event must not imitate (a mirror anomaly, a figure on the
 * platform, an electrical fault, a missing bench). This is the only bridge from the anomaly data to the ambient
 * system, and it is one way: the ambient scheduler gets the facts, never which anomaly is active. In multiplayer it
 * runs on the server only, so no client learns anything about the round's anomaly from it.
 */
export function anomalyHints(activeIds: readonly string[]): AnomalyHints {
  if (activeIds.length === 0) return NO_HINTS;
  const defs = ANOMALY_DEFINITIONS.filter((d) => activeIds.includes(d.id));
  return {
    mirrorActive: defs.some((d) => d.secondaryTags.includes('mirror')),
    platformFigureActive: defs.some((d) => d.secondaryTags.includes('figure')),
    electricalAreas: defs.filter((d) => d.secondaryTags.includes('electrical')).map((d) => d.areaId),
    benchMissing: defs.some((d) => d.id === 'AN010'),
  };
}
