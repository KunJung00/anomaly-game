import type { AppliedChange } from '../anomalies/AnomalyManager';
import type { HudView } from '../ui/GameHud';
import { t } from '../i18n/I18n';
import type { Feedback, PublicState } from '../gameplay/RoundManager';
import type { ClientPayload, LobbyPlayer, ScareMessage, ServerMessage, WorldEventMessage } from './messages/Messages';

/** What the session needs from the anomaly system (the real AnomalyManager fits). */
export interface AnomalyApplier {
  reset(): { ok: true } | { ok: false; reason: string };
  applyChange(change: AppliedChange): { ok: true } | { ok: false; reason: string };
}

export interface RemoteView {
  update(id: string, x: number, y: number, z: number, yaw: number): void;
  setPlayers(ids: string[]): void;
  /** Which character an avatar shows (may be called before the avatar's first position). */
  setCharacter(id: string, characterId: string): void;
}

export interface SessionHooks {
  teleportToSpawn(): void;
  teleportTo(x: number, y: number, z: number): void;
  pose(): { x: number; y: number; z: number; yaw: number };
  /** Area id of the player's position, or null. */
  areaId(): string | null;
  send(message: ClientPayload): boolean;
  /** Names of the players in the room, by id. */
  players(): LobbyPlayer[];
  myId(): string | null;
  totalRounds(): number;
  startingLives(): number;
  /** A jump scare message arrived (presentation only; optional). */
  onScare?(message: ScareMessage): void;
  /** An ambient world event message arrived (presentation only; optional). */
  onWorldEvent?(message: WorldEventMessage): void;
}

export interface SessionInput {
  decideAnomaly: boolean;
  decideNormal: boolean;
  confirm: boolean;
}

/** Position updates per second sent to the server (the server accepts up to 20). */
export const MOVE_SEND_HZ = 15;
/** Even when standing still, report the position this often (seconds). */
const KEEPALIVE_SECONDS = 1;

type Phase = 'exploring' | 'feedback' | 'finished';

/**
 * MultiplayerSession — client side of a running multiplayer game. It applies what the server says
 * (anomalies, positions, results) and sends the player's movement and decisions. It never decides
 * anything itself: the server judges every decision.
 */
export class MultiplayerSession {
  private readonly hooks: SessionHooks;
  private readonly anomalies: AnomalyApplier;
  private readonly remote: RemoteView;
  private phase: Phase = 'exploring';
  private roundId = 0;
  private roundNumber = 0;
  private progress = 0;
  private lives: number;
  private decided: string[] = [];
  private choiceSent = false;
  private continueSent = false;
  private feedback: Extract<ServerMessage, { type: 'feedback' }> | null = null;
  private result: 'won' | 'lost' | 'abandoned' | null = null;
  private seq = 0;
  private sinceSend = 0;
  private lastSent: { x: number; y: number; z: number; yaw: number } | null = null;
  /** Changes (by target) that this client could not apply in the current round (reported once per revision). */
  applyFailures: string[] = [];

  /** Called when the player confirms the final screen. */
  onExit: () => void = () => {};

  constructor(hooks: SessionHooks, anomalies: AnomalyApplier, remote: RemoteView) {
    this.hooks = hooks;
    this.anomalies = anomalies;
    this.remote = remote;
    this.lives = hooks.startingLives();
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  get currentRoundId(): number {
    return this.roundId;
  }

  /** This player already sent a decision in the current round. */
  get hasDecided(): boolean {
    return this.choiceSent;
  }

  get finishedResult(): 'won' | 'lost' | 'abandoned' | null {
    return this.result;
  }

  handle(m: ServerMessage): void {
    switch (m.type) {
      case 'roundStart': {
        const newRound = m.roundId !== this.roundId;
        if (newRound) {
          this.roundId = m.roundId;
          this.roundNumber = m.roundNumber;
          this.phase = 'exploring';
          this.decided = [];
          this.choiceSent = false;
          this.continueSent = false;
          this.feedback = null;
          this.lastSent = null;
          this.sinceSend = 0;
          this.hooks.teleportToSpawn();
        }
        this.applyWorld(m);
        break;
      }
      case 'decisionProgress':
        if (m.roundId === this.roundId) this.decided = m.decided;
        break;
      case 'feedback':
        if (m.roundId === this.roundId) {
          this.feedback = m;
          this.phase = 'feedback';
          this.progress = m.progress;
          this.lives = m.lives;
        }
        break;
      case 'finished':
        this.phase = 'finished';
        this.result = m.result;
        this.progress = m.progress;
        this.lives = m.lives;
        break;
      case 'players':
        for (const p of m.positions) this.remote.update(p.id, p.x, p.y, p.z, p.yaw);
        break;
      case 'correct':
        this.hooks.teleportTo(m.x, m.y, m.z);
        break;
      case 'scare':
        this.hooks.onScare?.(m);
        break;
      case 'worldEvent':
        this.hooks.onWorldEvent?.(m);
        break;
      default:
        break;
    }
  }

  /** Once per frame while the game is being played (not while paused). */
  update(dt: number, input: SessionInput): void {
    const others = this.hooks.players().filter((p) => p.id !== this.hooks.myId() && p.connected);
    this.remote.setPlayers(others.map((p) => p.id));
    for (const p of others) this.remote.setCharacter(p.id, p.character);
    if (this.phase === 'exploring' && !this.choiceSent && this.hooks.areaId() === 'H') {
      const choice = input.decideAnomaly ? 'anomaly' : input.decideNormal ? 'normal' : null;
      if (choice && this.hooks.send({ type: 'decide', roundId: this.roundId, choice })) this.choiceSent = true;
    }
    if (this.phase === 'feedback' && input.confirm && !this.continueSent) {
      if (this.hooks.send({ type: 'continue', roundId: this.roundId })) this.continueSent = true;
    }
    if (this.phase === 'finished' && input.confirm) this.onExit();
    this.sendMovement(dt);
  }

  /** What the HUD should show. The answer is never part of it before the feedback message. */
  view(): HudView {
    const pub: PublicState = {
      phase: this.phase,
      roundNumber: this.roundNumber,
      progress: this.progress,
      totalRounds: this.hooks.totalRounds(),
      lives: this.lives,
      sessionResult: this.result === 'won' ? 'won' : this.result === 'lost' || this.result === 'abandoned' ? 'lost' : null,
    };
    const fb = this.feedback;
    const feedback: Feedback | null = fb
      ? {
          decision: 'normal',
          hadAnomaly: fb.anomalyId !== null,
          correct: fb.correct,
          anomalyId: fb.anomalyId,
          progress: fb.progress,
          lives: fb.lives,
          sessionResult: pub.sessionResult,
          consequence: fb.correct ? 'none' : 'lifeLost',
        }
      : null;
    const connected = this.hooks.players().filter((p) => p.connected).length;
    const total = this.hooks.players().length;
    let note: string | null = null;
    if (this.phase === 'exploring' && this.choiceSent) note = t('mphud.decisionSent', { done: this.decided.length, total: connected });
    else if (this.phase === 'exploring' && this.decided.length > 0) note = t('mphud.decided', { done: this.decided.length, total: connected });
    const names = this.hooks.players().map((p) => p.name + (p.id === this.hooks.myId() ? ` (${t('mphud.you')})` : '') + (p.connected ? '' : ` [${t('mphud.offline')}]`));
    const lost = this.result === 'abandoned';
    return {
      state: pub,
      areaName: null,
      canDecide: this.phase === 'exploring' && !this.choiceSent && this.hooks.areaId() === 'H',
      feedback: lost && !feedback ? null : feedback,
      revealedName: fb?.anomalyName ?? null,
      note,
      playersText: t('mphud.players', { connected, total, names: names.join(', ') }),
      continueHint: t('mphud.continue'),
      finishedHint: lost ? t('mphud.finishedLost') : t('mphud.finished'),
      resultNote: fb && fb.voters > 0 ? t('mphud.teamVote', { correct: fb.correctVotes, total: fb.voters }) : undefined,
    };
  }

  private applyWorld(m: Extract<ServerMessage, { type: 'roundStart' }>): void {
    const reset = this.anomalies.reset();
    if (!reset.ok) {
      this.applyFailures.push(`reset: ${reset.reason}`);
      return;
    }
    for (const change of m.world) {
      const r = this.anomalies.applyChange(change);
      if (!r.ok) {
        this.applyFailures.push(`${change.targetId}: ${r.reason}`);
        this.hooks.send({ type: 'anomalyFailed', roundId: m.roundId });
      }
    }
  }

  private sendMovement(dt: number): void {
    if (this.phase === 'finished') return;
    this.sinceSend += dt;
    if (this.sinceSend < 1 / MOVE_SEND_HZ) return;
    const pose = this.hooks.pose();
    const last = this.lastSent;
    const moved =
      !last ||
      Math.abs(pose.x - last.x) > 0.01 ||
      Math.abs(pose.y - last.y) > 0.01 ||
      Math.abs(pose.z - last.z) > 0.01 ||
      Math.abs(pose.yaw - last.yaw) > 0.02;
    if (!moved && this.sinceSend < KEEPALIVE_SECONDS) return;
    if (this.hooks.send({ type: 'move', seq: this.seq, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw })) {
      this.seq += 1;
      this.lastSent = pose;
    }
    this.sinceSend = 0;
  }
}
