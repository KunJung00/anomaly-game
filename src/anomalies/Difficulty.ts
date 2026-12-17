import type { DifficultyLabel, DifficultyScores } from './AnomalyTypes';

/** D = 20 x (0.25V + 0.20S + 0.15T + 0.20M + 0.20A), range 0-100 (specification 9.3). */
export function difficultyScore(s: DifficultyScores): number {
  for (const value of Object.values(s)) {
    if (value < 0 || value > 5) {
      throw new RangeError(`Difficulty dimension out of range 0-5: ${value}`);
    }
  }
  return 20 * (0.25 * s.visibility + 0.2 * s.subtlety + 0.15 * s.detectionTime + 0.2 * s.memoryLoad + 0.2 * s.ambiguity);
}

/**
 * Label bands are NOT given by the specification; these are an assumption:
 * <20 Very Easy, <40 Easy, <60 Medium, <80 Hard, otherwise Expert.
 */
export function difficultyLabel(score: number): DifficultyLabel {
  if (score < 20) return 'Very Easy';
  if (score < 40) return 'Easy';
  if (score < 60) return 'Medium';
  if (score < 80) return 'Hard';
  return 'Expert';
}
