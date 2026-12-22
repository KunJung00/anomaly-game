import type { AppliedChange } from '../anomalies/AnomalyManager';
import type { RemoteView } from '../multiplayer/MultiplayerSession';
import type { ClientPayload, GhostEventMessage, LobbyPlayer, ServerMessage } from '../multiplayer/messages/Messages';
import type { Floor } from './elevator/ElevatorVote';
import type { HospitalHudView } from './HospitalHud';
import { t } from '../i18n/I18n';
import { anomalyName } from '../i18n/labels';

/** What the session needs from the anomaly system (the real AnomalyManager fits). */
export interface HospitalAnomalyApplier {
  reset(): { ok: true } | { ok: false; reason: string };
  applyChange(change: AppliedChange): { ok: true } | { ok: false; reason: string };
}

export interface HospitalSessionHooks {
  /** Put the player at the lobby spawn that belongs to their place in the room (0 to 3). */
  teleportToSpawn(index: number): void;
  teleportTo(x: number, y: number, z: number): void;
  /** World pose, the same numbers the server validates. */
  pose(): { x: number; y: number; z: number; yaw: number };
  /** Plan position (x east, y north). */
  planPosition(): { x: number; y: number };
  areaName(): string | null;
  send(message: ClientPayload): boolean;
  players(): LobbyPlayer[];
  myId(): string | null;
  totalRounds(): number;
  startingLives(): number;
  /** Move the one elevator to this round's place and shut its door. */
  setElevator(id: string): void;
  /** Open these rooms and board up the others. */
  setOpenRooms(ids: readonly string[]): void;
  openRooms(): number;
  nearLockedDoor(): boolean;
  setDoor(open: boolean): void;
  setButtons(floor: Floor | null): void;
  doorState(): 'closed' | 'opening' | 'open' | 'closing';
  insideCab(): boolean;
  nearDoor(): boolean;
  /** Play a ghost event (the server decided it). `elapsedSec` > 0 for a late join. */
  startGhost(event: GhostEventMessage, elapsedSec: number): void;
  cancelGhosts(): void;
}

export interface HospitalSessionInput {
  /** Floor 1 key (anomaly found). */
  floor1: boolean;
  /** Floor 2 key (no anomaly). */
  floor2: boolean;
  /** The interact key (open the elevator). */
  interact: boolean;
  confirm: boolean;
}

/** Position updates per second sent to the server (the server accepts up to 20). */
export const HOSPITAL_MOVE_SEND_HZ = 15;
const KEEPALIVE_SECONDS = 1;

type Phase = 'exploring' | 'feedback' | 'finished';
type Feedback = Extract<ServerMessage, { type: 'feedback' }>;
type VoteState = Extract<ServerMessage, { type: 'voteState' }>;

/**
 * HospitalMultiplayerSession — the client side of a running MAP_002 game. It applies what the server says (the round's
 * anomaly, the elevator, the vote counts, the result, the ghost events) and sends the player's movement, door requests and
 * vote. It never decides anything itself: the server judges the vote and schedules every ghost.
 */
export class HospitalMultiplayerSession {
  private readonly hooks: HospitalSessionHooks;
  private readonly anomalies: HospitalAnomalyApplier;
  private readonly remote: RemoteView;
  private phase: Phase = 'exploring';
  private roundId = 0;
  private roundNumber = 0;
  private progress = 0;
  private lives: number;
  private vote: VoteState | null = null;
  /** Seconds since the vote state arrived (the server counts the time; this only smooths the display). */
  private voteAge = 0;
  private myFloor: Floor | null = null;
  private feedback: Feedback | null = null;
  private countdown: number | null = null;
  private result: 'won' | 'lost' | 'abandoned' | null = null;
  private seq = 0;
  private sinceSend = 0;
  private lastSent: { x: number; y: number; z: number; yaw: number } | null = null;
  private doorRequestedAt = -10;
  private clock = 0;
  private readonly pendingGhosts: Array<{ delay: number; event: GhostEventMessage }> = [];
  applyFailures: string[] = [];

  /** Called when the player confirms the final screen. */
  onExit: () => void = () => {};

  constructor(hooks: HospitalSessionHooks, anomalies: HospitalAnomalyApplier, remote: RemoteView) {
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

  get finishedResult(): 'won' | 'lost' | 'abandoned' | null {
    return this.result;
  }

  /** What this player voted in the current round (the server never tells anybody else's choice). */
  get myVote(): Floor | null {
    return this.myFloor;
  }

  handle(m: ServerMessage): void {
    switch (m.type) {
      case 'roundStart': {
        const newRound = m.roundId !== this.roundId;
        if (newRound) {
          this.roundId = m.roundId;
          this.roundNumber = m.roundNumber;
          this.phase = 'exploring';
          this.vote = null;
          this.myFloor = null;
          this.feedback = null;
          this.countdown = null;
          this.lastSent = null;
          this.sinceSend = 0;
          this.pendingGhosts.length = 0;
          this.hooks.cancelGhosts();
          this.hooks.setButtons(null);
          if (m.elevator) this.hooks.setElevator(m.elevator);
          if (m.openRooms) this.hooks.setOpenRooms(m.openRooms);
          this.hooks.teleportToSpawn(this.myIndex());
        }
        this.applyWorld(m);
        break;
      }
      case 'voteState':
        if (m.roundId === this.roundId) {
          this.vote = m;
          this.voteAge = 0;
        }
        break;
      case 'elevatorDoor':
        if (m.roundId === this.roundId) this.hooks.setDoor(m.open);
        break;
      case 'feedback':
        if (m.roundId === this.roundId) {
          this.feedback = m;
          this.phase = 'feedback';
          this.progress = m.progress;
          this.lives = m.lives;
          this.countdown = m.nextInMs !== undefined ? m.nextInMs / 1000 : null;
          this.hooks.setDoor(false);
        }
        break;
      case 'finished':
        this.phase = 'finished';
        this.result = m.result;
        this.progress = m.progress;
        this.lives = m.lives;
        this.countdown = null;
        break;
      case 'players':
        for (const p of m.positions) this.remote.update(p.id, p.x, p.y, p.z, p.yaw);
        break;
      case 'correct':
        this.hooks.teleportTo(m.x, m.y, m.z);
        break;
      case 'ghostEvent':
        if (m.roundId !== this.roundId) break;
        if (m.forPlayer !== null && m.forPlayer !== this.hooks.myId()) break;
        this.pendingGhosts.push({ delay: m.startInMs / 1000, event: m });
        break;
      default:
        break;
    }
  }

  /** Once per frame while the game is being played (not while paused). */
  update(dt: number, input: HospitalSessionInput): void {
    this.clock += dt;
    this.voteAge += dt;
    if (this.countdown !== null) this.countdown = Math.max(0, this.countdown - dt);
    const others = this.hooks.players().filter((p) => p.id !== this.hooks.myId() && p.connected);
    this.remote.setPlayers(others.map((p) => p.id));
    for (const p of others) this.remote.setCharacter(p.id, p.character);

    for (const g of [...this.pendingGhosts]) {
      g.delay -= dt;
      if (g.delay > 0) continue;
      this.pendingGhosts.splice(this.pendingGhosts.indexOf(g), 1);
      this.hooks.startGhost(g.event, Math.max(0, g.event.elapsedMs / 1000 - g.delay));
    }

    if (this.phase === 'exploring') {
      if (input.interact && this.hooks.nearDoor() && this.hooks.doorState() === 'closed' && this.clock - this.doorRequestedAt > 1) {
        if (this.hooks.send({ type: 'elevatorDoor', roundId: this.roundId, open: true })) this.doorRequestedAt = this.clock;
      }
      if (this.hooks.insideCab()) {
        const floor: Floor | null = input.floor1 ? 1 : input.floor2 ? 2 : null;
        if (floor !== null && this.hooks.send({ type: 'vote', roundId: this.roundId, floor })) {
          this.myFloor = floor;
          this.hooks.setButtons(floor);
        }
      }
    }
    if (this.phase === 'finished' && input.confirm) this.onExit();
    this.sendMovement(dt);
  }

  /** What the HUD shows. The answer is never part of it before the feedback message. */
  view(): HospitalHudView {
    const connected = this.hooks.players().filter((p) => p.connected).length;
    const v = this.vote;
    const inside = this.hooks.insideCab();
    let prompt: string | null = null;
    if (this.phase === 'exploring') {
      if (!inside && this.hooks.nearDoor() && this.hooks.doorState() === 'closed') prompt = t('hosp.openElevator');
      else if (inside && this.myFloor === null) prompt = t('hosp.votePrompt');
      else if (!inside && this.hooks.nearLockedDoor()) prompt = t('hosp.locked');
    }
    const f = this.feedback;
    const lines: string[] = [];
    if (f) {
      lines.push(t(f.correct ? 'hosp.correct' : 'hosp.wrong'));
      const name = anomalyName(f.anomalyId) ?? f.anomalyName ?? t('hud.unknown');
      lines.push(f.anomalyId !== null || f.anomalyName ? t('hosp.hadAnomalyNamed', { name }) : t('hosp.noAnomaly'));
      if (f.tie) lines.push(t('hosp.tie'));
      if (f.voters > 0) lines.push(t('hosp.votesMatched', { correct: f.correctVotes, total: f.voters }));
      if (this.result === 'won') lines.push(t('hosp.wonLeave'));
      else if (this.result === 'lost') lines.push(t('hosp.lostLeave'));
      else if (this.result === 'abandoned') lines.push(t('hosp.abandoned'));
    } else if (this.result === 'abandoned') {
      lines.push(t('hosp.abandoned'));
    }
    return {
      roundNumber: this.roundNumber,
      progress: this.progress,
      totalRounds: this.hooks.totalRounds(),
      lives: this.lives,
      areaName: this.hooks.areaName(),
      openRooms: this.hooks.openRooms(),
      prompt,
      vote: v && inside && this.phase === 'exploring'
        ? { open: true, secondsLeft: v.remainingMs === null ? null : Math.max(0, v.remainingMs / 1000 - this.voteAge), total: connected, floor1: v.floor1, floor2: v.floor2, mine: this.myFloor }
        : null,
      result: this.phase === 'exploring' ? null : { lines, countdown: this.phase === 'feedback' ? this.countdown : null },
    };
  }

  private myIndex(): number {
    const id = this.hooks.myId();
    const index = this.hooks.players().findIndex((p) => p.id === id);
    return index < 0 ? 0 : index;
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
    if (this.sinceSend < 1 / HOSPITAL_MOVE_SEND_HZ) return;
    const pose = this.hooks.pose();
    const last = this.lastSent;
    const moved = !last || Math.abs(pose.x - last.x) > 0.01 || Math.abs(pose.y - last.y) > 0.01 || Math.abs(pose.z - last.z) > 0.01 || Math.abs(pose.yaw - last.yaw) > 0.02;
    if (!moved && this.sinceSend < KEEPALIVE_SECONDS) return;
    if (this.hooks.send({ type: 'move', seq: this.seq, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw })) {
      this.seq += 1;
      this.lastSent = pose;
    }
    this.sinceSend = 0;
  }
}
