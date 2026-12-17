export type Decision = 'anomaly' | 'normal';

export interface DecisionOutcome {
  decision: Decision;
  hadAnomaly: boolean;
  correct: boolean;
}

/**
 * DecisionManager — judges a decision against the true round state.
 * Rule (specification 4): anomaly present -> "anomaly" is correct; none -> "normal".
 */
export function judge(decision: Decision, hadAnomaly: boolean): DecisionOutcome {
  const correct = (decision === 'anomaly') === hadAnomaly;
  return { decision, hadAnomaly, correct };
}
