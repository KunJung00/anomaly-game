import { DEFAULT_RULES } from '../gameplay/GameRules';
import type { GameRules } from '../gameplay/GameRules';
import { areaAt, SPAWN } from '../world/maps/abandoned-station/StationLayout';
import { MultiplayerGame } from './MultiplayerGame';
import { Room } from './Room';
import type { RoomResult } from './Room';
import type { ClientMessage, ErrorCode, ServerMessage } from './messages/Messages';
import { parseClientMessage } from './messages/Messages';
import { SCARE_CONFIG } from '../jumpscare/ScareConfig';
import { ScareScheduler } from '../jumpscare/ScareScheduler';
import { mix } from '../jumpscare/ScareRandom';
import { AMBIENT_CONFIG } from '../ambient/AmbientConfig';
import { EventScheduler } from '../ambient/EventScheduler';
import type { AmbientEvent } from '../ambient/AmbientTypes';
import { anomalyHints } from '../gameplay/AmbientHints';

/** One socket, as seen by the room server. The Durable Object wraps a real WebSocket in this. */
export interface Connection {
  send(message: ServerMessage): void;
  close(code: number, reason: string): void;
}

export interface RoomServerDeps {
  makeToken: () => string;
  /** A fresh seed for each game. */
  makeSeed: () => number;
  rules?: GameRules;
}

/** Limits (my defaults, see MULTIPLAYER_SPECIFICATION.md). */
export const LIMITS = {
  /** No message for this long = the socket is considered dead. */
  idleMs: 30_000,
  moveRatePerSecond: 20,
  moveBurst: 40,
  otherRatePerSecond: 5,
  otherBurst: 10,
  /** Dropped messages (over the rate limit or invalid) before the socket is closed. */
  maxDrops: 60,
  /** Meters per second: sprint speed 5 plus tolerance. */
  maxSpeed: 6.5,
  speedSlack: 0.6,
  maxMoveGapSeconds: 2,
  minY: -1.5,
  maxY: 4.5,
  maxVerticalSpeed: 8,
} as const;

class Bucket {
  private tokens: number;
  private last: number;
  private readonly rate: number;
  private readonly burst: number;

  constructor(ratePerSecond: number, burst: number, now: number) {
    this.rate = ratePerSecond;
    this.burst = burst;
    this.tokens = burst;
    this.last = now;
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.rate);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

interface Socket {
  conn: Connection;
  playerId: string | null;
  lastSeen: number;
  moveBucket: Bucket;
  otherBucket: Bucket;
  drops: number;
}

interface PlayerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  seq: number;
  /** Time (ms) of the last accepted position. */
  at: number;
}

/**
 * RoomServer — everything one room does, with no Cloudflare or WebSocket types.
 * Handles join, hello/reconnect, lobby, the multi-player game, movement validation, rate limits
 * and timers (`tick`). The Durable Object only forwards sockets, time and an alarm to it.
 */
export class RoomServer {
  readonly code: string;
  private readonly room: Room;
  private readonly deps: RoomServerDeps;
  private game: MultiplayerGame | null = null;
  /** Jump scare scheduling for the running game (server authoritative; lives and dies with the room, like all game state). */
  private scares: ScareScheduler | null = null;
  /** Ambient events (ghosts, NPCs, atmosphere) for the running game: same rules as the scares (server decides, clients play). */
  private ambient: EventScheduler | null = null;
  /** The round the ambient scheduler is currently running. */
  private ambientRound = -1;
  private readonly sockets = new Set<Socket>();
  private readonly poses = new Map<string, PlayerPose>();
  private finishedSentAt: number | null = null;
  /** Rounds whose feedback was already sent. */
  private readonly announced = new Set<number>();

  constructor(code: string, now: number, deps: RoomServerDeps) {
    this.code = code;
    this.deps = deps;
    this.room = new Room(code, now, deps.makeToken);
  }

  // ---- HTTP side (called by the Worker through the Durable Object) ----

  /** Add a guest to the room and return the credentials the client uses to open the socket. */
  join(name: unknown, now: number, character?: unknown): RoomResult<{ playerId: string; sessionToken: string }> {
    const r = this.room.join(name, now, character);
    if (!r.ok) return r;
    this.broadcastLobby();
    return { ok: true, value: { playerId: r.value.id, sessionToken: r.value.token } };
  }

  // ---- socket side ----

  onConnect(conn: Connection, now: number): void {
    this.sockets.add({
      conn,
      playerId: null,
      lastSeen: now,
      moveBucket: new Bucket(LIMITS.moveRatePerSecond, LIMITS.moveBurst, now),
      otherBucket: new Bucket(LIMITS.otherRatePerSecond, LIMITS.otherBurst, now),
      drops: 0,
    });
  }

  onMessage(conn: Connection, raw: string, now: number): void {
    const socket = this.find(conn);
    if (!socket) return;
    socket.lastSeen = now;
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      this.drop(socket, 'badMessage', parsed.error);
      return;
    }
    const message = parsed.message;
    const bucket = message.type === 'move' ? socket.moveBucket : socket.otherBucket;
    if (!bucket.take(now)) {
      this.drop(socket, 'rateLimited', 'Too many messages.');
      return;
    }
    if (message.type === 'hello') {
      this.handleHello(socket, message.sessionToken, now);
      return;
    }
    if (socket.playerId === null) {
      this.send(socket, { v: 1, type: 'error', code: 'unauthorized', message: 'Send hello first.' });
      socket.conn.close(1008, 'unauthorized');
      this.sockets.delete(socket);
      return;
    }
    this.handle(socket.playerId, message, now);
  }

  onClose(conn: Connection, now: number): void {
    const socket = this.find(conn);
    if (!socket) return;
    this.sockets.delete(socket);
    const id = socket.playerId;
    if (id === null) return;
    // A newer socket may already have replaced this one.
    if ([...this.sockets].some((s) => s.playerId === id)) return;
    this.room.disconnect(id, now);
    this.game?.setConnected(id, false, now);
    this.afterGameChange(now);
    this.broadcastLobby();
  }

  /** Time-based rules; call about once a second and at `nextWakeup`. */
  tick(now: number): void {
    for (const socket of [...this.sockets]) {
      if (now - socket.lastSeen >= LIMITS.idleMs) {
        socket.conn.close(1001, 'idle');
        this.onClose(socket.conn, now);
      }
    }
    const removed = this.room.expireDisconnected(now);
    if (removed.length > 0) this.broadcastLobby();
    if (this.game) {
      const event = this.game.tick(now);
      if (event) this.afterGameChange(now);
      this.tickAmbient(now);
      this.tickScares(now);
    }
  }

  /** Ask the ambient scheduler (once per tick) and tell everyone what it decided. */
  private tickAmbient(now: number): void {
    const game = this.game;
    const ambient = this.ambient;
    if (!game || !ambient || game.isFinished) return;
    const exploring = game.state.phase === 'exploring';
    if (exploring && this.ambientRound !== game.roundId) {
      this.ambientRound = game.roundId;
      ambient.startRound(game.roundId, now);
    }
    const decided = new Set(game.decided);
    const players = this.room
      .snapshot()
      .filter((p) => p.connected)
      .map((p) => {
        const pose = this.poses.get(p.id);
        return { id: p.id, areaId: pose ? (areaAt(pose.x, pose.z)?.id ?? null) : null, decided: decided.has(p.id) };
      });
    // The facts about the real anomaly stay on the server: the scheduler only learns which look-alikes to avoid.
    const id = game.currentAnomalyId;
    const events = ambient.tick(now, { exploring, players, hints: anomalyHints(id ? [id] : []) });
    for (const e of events) this.broadcast(this.worldEventMessage(e, 0, e.startInMs));
  }

  private worldEventMessage(e: AmbientEvent, elapsedMs: number, startInMs: number): ServerMessage {
    return {
      v: 1,
      type: 'worldEvent',
      roundId: e.roundId,
      instanceId: e.instanceId,
      eventId: e.eventId,
      areaId: e.areaId,
      triggerPlayerId: e.triggerPlayerId,
      seed: e.seed,
      startInMs,
      elapsedMs: Math.min(Math.round(elapsedMs), e.durationMs),
      durationMs: e.durationMs,
      // an independent number from the event seed, so which events a player skips does not depend on what they look like
      roll: mix(e.seed, e.instanceId, 0x726f6c6c) % 1000,
    };
  }

  /** Ask the scare scheduler (once per tick) and tell everyone what it decided. */
  private tickScares(now: number): void {
    const game = this.game;
    const scares = this.scares;
    if (!game || !scares || game.isFinished) return;
    const decided = new Set(game.decided);
    const players = this.room
      .snapshot()
      .filter((p) => p.connected)
      .map((p) => {
        const pose = this.poses.get(p.id);
        return {
          id: p.id,
          areaId: pose ? (areaAt(pose.x, pose.z)?.id ?? null) : null,
          x: pose?.x ?? 0,
          z: pose?.z ?? 0,
          decided: decided.has(p.id),
          recentDecisionInput: false,
        };
      });
    const event = scares.tick({ exploring: game.state.phase === 'exploring', roundNumber: game.roundId, players }, now);
    if (!event) return;
    // A ghost and a jump scare keep their distance: a scare that would land next to a ghost is dropped.
    if (this.ambient?.ghostNear(AMBIENT_CONFIG.scareGapMs)) return;
    this.ambient?.noteScare();
    this.broadcast({
      v: 1,
      type: 'scare',
      roundId: event.roundId,
      scareId: event.scareId,
      kind: event.kind,
      tier: event.tier,
      variant: event.variant,
      seed: event.seed,
      roll: event.roll,
      scope: event.scope,
      areaId: event.areaId,
      targetId: event.targetId,
      delayMs: event.delayMs,
    });
  }

  /** The room has been empty long enough to delete. */
  isExpired(now: number): boolean {
    if (this.room.isExpired(now)) return true;
    // A finished game is cleaned up 30 minutes after it ended.
    return this.finishedSentAt !== null && now - this.finishedSentAt >= 30 * 60_000 && this.room.connectedCount === 0;
  }

  get socketCount(): number {
    return this.sockets.size;
  }

  get phase(): string {
    return this.room.phase;
  }

  // ---- internals ----

  private find(conn: Connection): Socket | null {
    for (const s of this.sockets) if (s.conn === conn) return s;
    return null;
  }

  private send(socket: Socket, message: ServerMessage): void {
    try {
      socket.conn.send(message);
    } catch {
      /* the socket is closing; onClose will clean up */
    }
  }

  private error(socket: Socket, code: ErrorCode, message: string): void {
    this.send(socket, { v: 1, type: 'error', code, message });
  }

  private drop(socket: Socket, code: ErrorCode, message: string): void {
    socket.drops += 1;
    if (socket.drops >= LIMITS.maxDrops) {
      this.error(socket, 'rateLimited', 'Disconnected for sending too many bad messages.');
      socket.conn.close(1008, 'rate limited');
      this.onClose(socket.conn, socket.lastSeen);
      return;
    }
    this.error(socket, code, message);
  }

  private handleHello(socket: Socket, token: string, now: number): void {
    if (socket.playerId !== null) {
      this.error(socket, 'badState', 'Already signed in.');
      return;
    }
    const r = this.room.reconnect(token, now);
    if (!r.ok) {
      this.send(socket, { v: 1, type: 'error', code: 'unauthorized', message: 'Unknown session.' });
      socket.conn.close(1008, 'unauthorized');
      this.sockets.delete(socket);
      return;
    }
    const id = r.value.id;
    // One socket per player: a new connection replaces the old one.
    for (const other of [...this.sockets]) {
      if (other !== socket && other.playerId === id) {
        this.sockets.delete(other);
        other.conn.close(4000, 'replaced');
      }
    }
    socket.playerId = id;
    this.game?.setConnected(id, true, now);
    this.send(socket, {
      v: 1,
      type: 'welcome',
      playerId: id,
      roomCode: this.code,
      mapId: 'MAP_001',
      phase: this.room.phase,
      players: this.room.snapshot(),
      totalRounds: (this.deps.rules ?? DEFAULT_RULES).totalRounds,
      startingLives: (this.deps.rules ?? DEFAULT_RULES).startingLives,
    });
    if (this.game) {
      this.sendGameState(socket);
      this.resumePose(socket, id, now);
    }
    this.broadcastLobby();
  }

  /**
   * A (re)connected player starts a new move sequence: after a page reload the client numbers its
   * moves from 0 again, and the old `seq` would make the server ignore every move until the new
   * numbers passed it (the player would stand still and could never decide at the gate). The
   * server also tells the client its last accepted position so it resumes there.
   */
  private resumePose(socket: Socket, id: string, now: number): void {
    const pose = this.poses.get(id);
    const game = this.game;
    if (!pose || !game || game.isFinished) return;
    pose.seq = -1;
    pose.at = now;
    this.send(socket, { v: 1, type: 'correct', seq: -1, x: pose.x, y: pose.y, z: pose.z });
  }

  /** Bring a (re)connected player up to date. */
  private sendGameState(socket: Socket): void {
    const game = this.game;
    if (!game) return;
    if (game.isFinished) {
      this.send(socket, this.finishedMessage(game));
      return;
    }
    this.send(socket, game.roundStart());
    // Ambient events that are running now: the player continues them where they are instead of missing or restarting them.
    if (game.state.phase === 'exploring' && this.ambient) {
      for (const l of this.ambient.liveEvents()) this.send(socket, this.worldEventMessage(l.event, l.elapsedMs, l.startInMs));
    }
    if (game.state.phase === 'feedback' && game.feedback) this.send(socket, this.feedbackMessage(game));
    else this.send(socket, { v: 1, type: 'decisionProgress', roundId: game.roundId, decided: game.decided });
  }

  private handle(id: string, message: ClientMessage, now: number): void {
    const socket = [...this.sockets].find((s) => s.playerId === id);
    if (!socket) return;
    switch (message.type) {
      case 'ping':
        this.send(socket, { v: 1, type: 'pong', t: message.t });
        return;
      case 'ready': {
        const r = this.room.setReady(id, message.ready);
        if (!r.ok) this.error(socket, r.code, r.message);
        else this.broadcastLobby();
        return;
      }
      case 'start': {
        const r = this.room.start(id);
        if (!r.ok) {
          this.error(socket, r.code, r.message);
          return;
        }
        const ids = this.room.snapshot().map((p) => p.id);
        // The seed is chosen by the server for each game.
        const gameSeed = this.deps.makeSeed();
        this.game = new MultiplayerGame({ ...(this.deps.rules ?? DEFAULT_RULES), seed: gameSeed }, ids, now);
        // The scare stream has its own seed: it never reads or advances the anomaly random numbers.
        // The server schedules at the High rate; each client then shows the share that matches its own level.
        this.scares = new ScareScheduler({ seed: mix(gameSeed, 0x5ca2e5ca), level: 'high', maxTier: 3, leadMs: SCARE_CONFIG.mpLeadMs });
        // Ambient events have their own seed too. Scheduled at the High rate; each client shows the share of its own level.
        this.ambient = new EventScheduler({ seed: mix(gameSeed, 0xa3b1e0), level: 'high', leadMs: AMBIENT_CONFIG.mpLeadMs });
        this.ambientRound = -1;
        this.resetPoses(now);
        this.broadcastLobby();
        this.broadcast(this.game.roundStart());
        return;
      }
      case 'move':
        this.handleMove(socket, id, message, now);
        return;
      case 'decide': {
        if (!this.game) {
          this.error(socket, 'badState', 'No game is running.');
          return;
        }
        const pose = this.poses.get(id);
        const inGate = pose !== undefined && areaAt(pose.x, pose.z)?.id === 'H';
        const r = this.game.submitDecision(id, message.roundId, message.choice, inGate, now);
        if (!r.ok) {
          this.error(socket, r.code, r.message);
          return;
        }
        this.broadcast({ v: 1, type: 'decisionProgress', roundId: this.game.roundId, decided: this.game.decided });
        if (r.value.resolved) this.afterGameChange(now);
        return;
      }
      case 'continue': {
        if (!this.game) {
          this.error(socket, 'badState', 'No game is running.');
          return;
        }
        const r = this.game.continueRound(id, message.roundId);
        if (!r.ok) {
          this.error(socket, r.code, r.message);
          return;
        }
        if (r.value.nextRound) {
          this.resetPoses(now);
          this.broadcast(this.game.roundStart());
        }
        return;
      }
      case 'anomalyFailed': {
        if (!this.game) {
          this.error(socket, 'badState', 'No game is running.');
          return;
        }
        const r = this.game.reportAnomalyFailed(id, message.roundId);
        if (!r.ok) this.error(socket, r.code, r.message);
        else if (r.value) this.broadcast(r.value);
        return;
      }
      case 'leave': {
        // On purpose: the seat is freed at once in the lobby (no 60 s ghost); in a running game it stays as disconnected.
        this.room.leave(id, now);
        this.game?.setConnected(id, false, now);
        this.sockets.delete(socket);
        socket.conn.close(1000, 'left');
        this.afterGameChange(now);
        this.broadcastLobby();
        return;
      }
      case 'hello':
        return;
    }
  }

  private handleMove(socket: Socket, id: string, m: Extract<ClientMessage, { type: 'move' }>, now: number): void {
    const game = this.game;
    if (!game || game.isFinished) return;
    const pose = this.poses.get(id);
    if (!pose || m.seq <= pose.seq) return;
    const dt = Math.min(Math.max((now - pose.at) / 1000, 0.05), LIMITS.maxMoveGapSeconds);
    const horizontal = Math.hypot(m.x - pose.x, m.z - pose.z);
    const vertical = Math.abs(m.y - pose.y);
    const ok =
      horizontal <= LIMITS.maxSpeed * dt + LIMITS.speedSlack &&
      vertical <= LIMITS.maxVerticalSpeed * dt + LIMITS.speedSlack &&
      m.y >= LIMITS.minY &&
      m.y <= LIMITS.maxY &&
      insideStation(m.x, m.z);
    if (!ok) {
      this.send(socket, { v: 1, type: 'correct', seq: pose.seq, x: pose.x, y: pose.y, z: pose.z });
      pose.seq = Math.max(pose.seq, m.seq);
      return;
    }
    pose.x = m.x;
    pose.y = m.y;
    pose.z = m.z;
    pose.yaw = m.yaw;
    pose.seq = m.seq;
    pose.at = now;
    const update: ServerMessage = { v: 1, type: 'players', positions: [{ id, x: m.x, y: m.y, z: m.z, yaw: m.yaw }] };
    for (const other of this.sockets) if (other.playerId !== null && other.playerId !== id) this.send(other, update);
  }

  private resetPoses(now: number): void {
    this.poses.clear();
    for (const p of this.room.snapshot()) {
      this.poses.set(p.id, { x: SPAWN.x, y: SPAWN.y, z: SPAWN.z, yaw: 0, seq: -1, at: now });
    }
  }

  /** After anything that may have resolved a round or ended the game: tell everyone, once. */
  private afterGameChange(now: number): void {
    const game = this.game;
    if (!game) return;
    const fb = game.feedback;
    if (fb && !this.announced.has(fb.roundId)) {
      this.announced.add(fb.roundId);
      this.broadcast(this.feedbackMessage(game));
    }
    if (game.isFinished && this.finishedSentAt === null) {
      this.finishedSentAt = now;
      this.room.finish();
      this.broadcast(this.finishedMessage(game));
    }
  }

  private feedbackMessage(game: MultiplayerGame): ServerMessage {
    const f = game.feedback;
    return {
      v: 1,
      type: 'feedback',
      roundId: f?.roundId ?? game.roundId,
      correct: f?.correct ?? false,
      anomalyId: f?.anomalyId ?? null,
      anomalyName: f?.anomalyName ?? null,
      lives: f?.lives ?? game.state.lives,
      progress: f?.progress ?? game.state.progress,
      correctVotes: f?.correctVotes ?? 0,
      voters: f?.voters ?? 0,
    };
  }

  private finishedMessage(game: MultiplayerGame): ServerMessage {
    return { v: 1, type: 'finished', result: game.result ?? 'abandoned', progress: game.state.progress, lives: game.state.lives };
  }

  private broadcastLobby(): void {
    this.broadcast({ v: 1, type: 'lobby', players: this.room.snapshot() });
  }

  private broadcast(message: ServerMessage): void {
    for (const s of this.sockets) if (s.playerId !== null) this.send(s, message);
  }
}

/** The point, or a point within half a meter (door gaps and wall thickness), is inside an area. */
function insideStation(x: number, z: number): boolean {
  const e = 0.5;
  return (
    areaAt(x, z) !== null ||
    areaAt(x + e, z) !== null ||
    areaAt(x - e, z) !== null ||
    areaAt(x, z + e) !== null ||
    areaAt(x, z - e) !== null
  );
}
