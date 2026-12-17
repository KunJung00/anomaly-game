import { ANOMALY_DEFINITIONS } from '../anomalies/AnomalyDatabase';
import { AnomalyManager } from '../anomalies/AnomalyManager';
import type { SoundEffects } from '../audio/SoundTypes';
import { ROUND_START_CUE } from '../audio/StationAudio';
import type { AnomalyTargets } from '../anomalies/AnomalyManager';
import { AnomalySpawner } from '../anomalies/AnomalySpawner';
import { createRng } from '../core/Random';
import type { InputManager } from '../input/InputManager';
import { GameHud } from '../ui/GameHud';
import { areaAt, SPAWN } from '../world/maps/abandoned-station/StationLayout';
import type { GameRules } from './GameRules';
import { validateRules } from './GameRules';
import { RoundManager } from './RoundManager';

export interface GameHooks {
  teleportPlayerToSpawn(): void;
  playerPosition(): { x: number; z: number };
}

/**
 * GameController — connects rules, rounds, anomalies, input and HUD.
 * It is created only for maps that have anomaly targets (MAP_001).
 */
export class GameController {
  readonly rounds: RoundManager;
  readonly anomalies: AnomalyManager;
  private readonly hud: GameHud;
  private readonly rules: GameRules;
  private readonly hooks: GameHooks;

  private readonly sound: SoundEffects | null;

  constructor(parent: HTMLElement, rules: GameRules, targets: AnomalyTargets, hooks: GameHooks, sound: SoundEffects | null = null) {
    this.sound = sound;
    const problems = validateRules(rules);
    if (problems.length > 0) {
      throw new Error(`Invalid game rules: ${problems.join('; ')}`);
    }
    this.rules = rules;
    this.hooks = hooks;
    this.anomalies = new AnomalyManager(ANOMALY_DEFINITIONS, targets, undefined, sound);
    const spawner = new AnomalySpawner(ANOMALY_DEFINITIONS, this.anomalies, createRng((rules.seed ^ 0x9e3779b9) >>> 0));
    this.rounds = new RoundManager(
      rules,
      { reset: () => this.anomalies.reset(), spawn: (stage) => spawner.spawn(stage) },
      createRng(rules.seed),
    );
    this.hud = new GameHud(parent);
    this.rounds.startSession();
    this.refreshHud();
  }

  /** Call once per rendered frame, before `input.endFrame()`. */
  update(input: InputManager): void {
    const phase = this.rounds.publicState.phase;
    if (phase === 'exploring' && this.canDecide()) {
      if (input.wasPressed('decideAnomaly')) this.rounds.submitDecision('anomaly');
      else if (input.wasPressed('decideNormal')) this.rounds.submitDecision('normal');
    } else if (phase === 'feedback' && input.wasPressed('confirm')) {
      this.rounds.nextRound();
      this.hooks.teleportPlayerToSpawn();
      this.announceRound();
    } else if (phase === 'finished' && input.wasPressed('confirm')) {
      this.rounds.startSession();
      this.hooks.teleportPlayerToSpawn();
      this.announceRound();
    }
    this.refreshHud();
  }

  /** Start a fresh session from round 1 (menu "Start Game"). */
  restart(): void {
    this.sound?.stopCue('round:start');
    this.rounds.startSession();
    this.hooks.teleportPlayerToSpawn();
    this.refreshHud();
  }

  /** Lets the result panel show a picture of the anomaly. */
  setRevealProvider(provider: ((anomalyId: string) => string | null) | null): void {
    this.hud.setRevealProvider(provider);
  }

  setHudVisible(visible: boolean): void {
    this.hud.setVisible(visible);
  }

  /** Player position and area, for QA hooks. */
  get playerAt(): { x: number; z: number; area: string | null } {
    const p = this.hooks.playerPosition();
    return { x: p.x, z: p.z, area: areaAt(p.x, p.z)?.id ?? null };
  }

  /** The map's spawn point, used when a new round begins. */
  get spawn(): typeof SPAWN {
    return SPAWN;
  }

  dispose(): void {
    this.anomalies.reset();
    this.sound?.stopCue('round:start');
    this.hud.dispose();
  }

  private announceRound(): void {
    this.sound?.stopCue('round:start');
    this.sound?.startCue('round:start', ROUND_START_CUE, null);
  }

  private canDecide(): boolean {
    if (this.rules.decisionLocation === 'anywhere') return true;
    const p = this.hooks.playerPosition();
    return areaAt(p.x, p.z)?.id === 'H';
  }

  private refreshHud(): void {
    const feedback = this.rounds.lastFeedback;
    const revealed = feedback?.anomalyId ? ANOMALY_DEFINITIONS.find((d) => d.id === feedback.anomalyId)?.name ?? null : null;
    const p = this.hooks.playerPosition();
    this.hud.update({
      state: this.rounds.publicState,
      areaName: areaAt(p.x, p.z)?.name ?? null,
      canDecide: this.canDecide(),
      feedback,
      revealedName: revealed,
    });
  }
}
