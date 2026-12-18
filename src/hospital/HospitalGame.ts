import { AnomalyManager } from '../anomalies/AnomalyManager';
import { AnomalySpawner } from '../anomalies/AnomalySpawner';
import { createRng } from '../core/Random';
import type { Rng } from '../core/Random';
import { RoundManager } from '../gameplay/RoundManager';
import type { Feedback } from '../gameplay/RoundManager';
import type { GameRules } from '../gameplay/GameRules';
import type { InputManager } from '../input/InputManager';
import type { AbandonedHospital } from '../world/maps/abandoned-hospital/AbandonedHospital';
import { HOSPITAL_ANOMALIES, HOSPITAL_BEHAVIORS } from '../world/maps/abandoned-hospital/HospitalAnomalies';
import { pickElevator } from './elevator/ElevatorSpawn';
import { ElevatorVote, hauntTargets } from './elevator/ElevatorVote';
import type { Floor } from './elevator/ElevatorVote';
import { HospitalHud } from './HospitalHud';
import type { HospitalHudView } from './HospitalHud';

/** Seconds the result stays on screen before the next round starts (LEVEL_DESIGN_MAP_002.md 5.4). */
export const RESULT_COUNTDOWN_SECONDS = 10;
/** The local player's id in a one-player game. */
export const LOCAL_PLAYER = 'local';

export interface HospitalGameHooks {
  teleportPlayerToSpawn(): void;
  /** Player position in plan coordinates (x east, y north). */
  playerPlan(): { x: number; y: number };
  /** The vote was a tie and this player must be haunted (individual; never changes the result). */
  haunt?(playerId: string): void;
  /** A new round began. */
  roundStarted?(roundNumber: number): void;
}

type Phase = 'exploring' | 'result' | 'finished';

/**
 * HospitalGame — rounds on MAP_002. It reuses the existing RoundManager, AnomalyManager and AnomalySpawner, and adds the
 * elevator decision: find the active elevator, open it, step inside and vote for Floor 1 (anomaly found) or Floor 2
 * (no anomaly). Ghost events never feed this class, and nothing here reads them.
 */
export class HospitalGame {
  readonly rounds: RoundManager;
  readonly anomalies: AnomalyManager;

  private readonly map: AbandonedHospital;
  private readonly hooks: HospitalGameHooks;
  private readonly rules: GameRules;
  private readonly hud: HospitalHud;
  private readonly hauntRng: Rng;
  private phase: Phase = 'exploring';
  private vote: ElevatorVote | null = null;
  private resultLines: string[] = [];
  private countdown = 0;
  private closeRequested = false;

  constructor(parent: HTMLElement, map: AbandonedHospital, rules: GameRules, hooks: HospitalGameHooks) {
    this.map = map;
    this.hooks = hooks;
    this.rules = rules;
    this.hud = new HospitalHud(parent);
    this.hauntRng = createRng((rules.seed ^ 0x2545f491) >>> 0);
    this.anomalies = new AnomalyManager(HOSPITAL_ANOMALIES, map.targets, HOSPITAL_BEHAVIORS, null);
    const spawner = new AnomalySpawner(HOSPITAL_ANOMALIES, this.anomalies, createRng((rules.seed ^ 0x9e3779b9) >>> 0));
    this.rounds = new RoundManager(
      rules,
      { reset: () => this.anomalies.reset(), spawn: (stage) => spawner.spawn(stage) },
      createRng(rules.seed),
    );
    this.restart();
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  /** Start a fresh session from round 1. */
  restart(): void {
    this.rounds.startSession();
    this.beginRound();
  }

  setHudVisible(visible: boolean): void {
    this.hud.setVisible(visible);
  }

  /** Call once per rendered frame while the game is being played. */
  update(dt: number, input: InputManager): void {
    const plan = this.hooks.playerPlan();
    const elevator = this.map.elevator;
    let prompt: string | null = null;

    if (this.phase === 'exploring') {
      const inside = elevator.isInside(plan.x, plan.y);
      const near = elevator.isNearDoor(plan.x, plan.y);
      if (!inside && near && elevator.door.state === 'closed' && input.wasPressed('interact')) elevator.openDoors();
      if (!inside && near && elevator.door.state === 'closed') prompt = 'E \u2014 open the elevator';
      if (inside && this.vote) {
        if (input.wasPressed('decideAnomaly')) this.castVote(1);
        else if (input.wasPressed('decideNormal')) this.castVote(2);
        if (this.vote.voteOf(LOCAL_PLAYER) === null) prompt = '1 \u2014 anomaly found      2 \u2014 no anomaly';
      }
      const outcome = this.vote?.update(dt) ?? null;
      if (outcome && this.vote) this.finishVote(outcome);
    } else if (this.phase === 'result') {
      if (this.closeRequested && !elevator.isInDoorway(plan.x, plan.y)) {
        elevator.closeDoors();
        this.closeRequested = false;
      }
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.rounds.nextRound();
        this.beginRound();
      }
    } else if (input.wasPressed('confirm')) {
      this.restart();
    }

    this.hud.update(this.view(plan, prompt));
  }

  dispose(): void {
    this.anomalies.reset();
    this.hud.dispose();
  }

  private castVote(floor: Floor): void {
    if (!this.vote) return;
    if (this.vote.cast(LOCAL_PLAYER, floor)) this.map.elevator.setButtons(floor);
  }

  private beginRound(): void {
    const state = this.rounds.publicState;
    this.phase = 'exploring';
    this.vote = new ElevatorVote([LOCAL_PLAYER]);
    this.resultLines = [];
    this.closeRequested = false;
    this.map.elevator.setActive(pickElevator(this.rules.seed, state.roundNumber));
    this.hooks.teleportPlayerToSpawn();
    this.hooks.roundStarted?.(state.roundNumber);
  }

  private finishVote(outcome: NonNullable<ReturnType<ElevatorVote['update']>>): void {
    const feedback = this.rounds.submitDecision(outcome.decision);
    this.vote = null;
    if (!feedback) return;
    this.resultLines = this.describe(feedback, outcome.tie);
    this.countdown = RESULT_COUNTDOWN_SECONDS;
    this.closeRequested = true;
    for (const id of hauntTargets(outcome, feedback.hadAnomaly, () => this.hauntRng.next())) this.hooks.haunt?.(id);
    this.phase = feedback.sessionResult ? 'finished' : 'result';
  }

  private describe(f: Feedback, tie: boolean): string[] {
    const lines = [f.correct ? 'Correct.' : 'Wrong.', f.hadAnomaly ? 'There was an anomaly.' : 'There was no anomaly.'];
    if (tie) lines.push('The vote was a tie, so it was recorded as: anomaly found.');
    if (f.sessionResult === 'won') lines.push('You found every anomaly. Press Enter to play again.');
    else if (f.sessionResult === 'lost') lines.push('No lives left. Press Enter to try again.');
    return lines;
  }

  private view(plan: { x: number; y: number }, prompt: string | null): HospitalHudView {
    const s = this.rounds.publicState;
    const v = this.vote;
    const tally = v?.tally();
    return {
      roundNumber: s.roundNumber,
      progress: s.progress,
      totalRounds: s.totalRounds,
      lives: s.lives,
      areaName: this.map.areaNameAt(plan.x, -plan.y),
      prompt,
      vote: v && this.map.elevator.isInside(plan.x, plan.y)
        ? { open: true, secondsLeft: v.remaining, total: 1, floor1: tally?.floor1 ?? 0, floor2: tally?.floor2 ?? 0, mine: v.voteOf(LOCAL_PLAYER) }
        : null,
      result: this.phase === 'exploring' ? null : { lines: this.resultLines, countdown: this.phase === 'result' ? this.countdown : null },
    };
  }
}
