import { DEFAULT_RULES } from '../gameplay/GameRules';
import type { GameRules } from '../gameplay/GameRules';
import { areaAt, SPAWN } from '../world/maps/abandoned-station/StationLayout';
import { MultiplayerGame } from './MultiplayerGame';
import { Room } from './Room';
import type { RoomResult } from './Room';
import type { ClientMessage, ErrorCode, MapId, ServerMessage } from './messages/Messages';
import { parseClientMessage } from './messages/Messages';
import { SCARE_CONFIG } from '../jumpscare/ScareConfig';
import { ScareScheduler } from '../jumpscare/ScareScheduler';
import { mix } from '../jumpscare/ScareRandom';
import { AMBIENT_CONFIG } from '../ambient/AmbientConfig';
import { EventScheduler } from '../ambient/EventScheduler';
import type { AmbientEvent } from '../ambient/AmbientTypes';
import { anomalyHints } from '../gameplay/AmbientHints';
import { HospitalMultiplayerGame } from './HospitalMultiplayerGame';
import { cabHauntSpot, insideElevatorCab, nearElevatorDoor } from '../hospital/elevator/ElevatorSpawn';
import { GhostScheduler } from '../hospital/ghosts/GhostScheduler';
import type { GhostEvent } from '../hospital/ghosts/GhostScheduler';
import { ghostOfAnomaly } from '../world/maps/abandoned-hospital/HospitalAnomalies';
import { planInsideBuilding, playerSpawnAt } from '../world/maps/abandoned-hospital/HospitalLayout';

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
  /** The map this room plays. Chosen when the room is created. Defaults to MAP_001. */
  mapId?: MapId;
}

/** A haunted player sees the ghost this long after the new round starts (ms). */
const HAUNT_DELAY_MS = 2000;
/** A ghost event starts this long after the server decides it, so every client can start it together (ms). */
const GHOST_LEAD_MS = 600;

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
  // ---- MAP_002 (hospital) ----
  private hospital: HospitalMultiplayerGame | null = null;
  /** Ghost events for the running hospital game: the server decides, clients play (only the ghost that is this round's anomaly, and haunts). */
  private ghosts: GhostScheduler | null = null;
  private ghostRound = -1;
  private lastGhostTick = 0;
  private liveGhosts: Array<{ event: GhostEvent; roundId: number; startsAt: number }> = [];
  private hauntQueue: Array<{ playerId: string; dueAt: number }> = [];
  /** Whether the elevator door is open in the current round (shared by everybody). */
  private doorOpen = false;
  private lastVoteSignature = '';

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
    this.hospital?.setConnected(id, false, now);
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
    if (this.hospital) this.tickHospital(now);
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

  get mapId(): MapId {
    return this.deps.mapId ?? 'MAP_001';
  }

  // ---- MAP_002 (hospital) ----

  private startHospital(ids: string[], gameSeed: number, now: number): void {
    this.hospital = new HospitalMultiplayerGame({ ...(this.deps.rules ?? DEFAULT_RULES), seed: gameSeed }, ids, now);
    // Ghost events have their own seed: they never read or advance the anomaly random numbers.
    this.ghosts = new GhostScheduler(mix(gameSeed, 0x6805f1));
    this.ghostRound = -1;
    this.liveGhosts = [];
    this.hauntQueue = [];
    this.doorOpen = false;
    this.lastGhostTick = now;
    this.resetPoses(now);
    this.broadcastLobby();
    this.broadcast(this.hospital.roundStart());
  }

  private tickHospital(now: number): void {
    const h = this.hospital;
    if (!h) return;
    const event = h.tick(now);
    if (event === 'nextRound') {
      this.resetPoses(now);
      this.doorOpen = false;
      this.lastVoteSignature = '';
      this.broadcast(h.roundStart());
      this.hauntQueue = [];
    } else if (event === 'resolved') {
      for (const playerId of h.takeHaunts()) this.hauntQueue.push({ playerId, dueAt: now + HAUNT_DELAY_MS });
    }
    if (event) this.afterGameChange(now);
    if (!h.isFinished && h.state.phase === 'exploring') this.broadcastVote(now, false);
    this.tickGhosts(now);
  }

  /** Tell everybody how the vote stands (counts and who has voted, never what anybody chose). Skipped when nothing changed. */
  private broadcastVote(now: number, force: boolean): void {
    const h = this.hospital;
    if (!h) return;
    const v = h.voteState(now);
    const signature = JSON.stringify([v.floor1, v.floor2, v.none, v.remainingMs === null ? null : Math.ceil(v.remainingMs / 1000), v.voted]);
    if (!force && signature === this.lastVoteSignature) return;
    this.lastVoteSignature = signature;
    this.broadcast({ v: 1, type: 'voteState', ...v });
  }

  /** Ask the ghost scheduler (once per tick) and tell the clients what it decided. */
  private tickGhosts(now: number): void {
    const h = this.hospital;
    const ghosts = this.ghosts;
    if (!h || !ghosts || h.isFinished) return;
    const exploring = h.state.phase === 'exploring';
    if (exploring && this.ghostRound !== h.roundId) {
      this.ghostRound = h.roundId;
      ghosts.resetRound();
      this.liveGhosts = [];
    }
    const dt = Math.min(5, Math.max(0, (now - this.lastGhostTick) / 1000));
    this.lastGhostTick = now;
    this.liveGhosts = this.liveGhosts.filter((g) => now - g.startsAt < g.event.durationSec * 1000 + 2000);
    const players = this.room
      .snapshot()
      .filter((p) => p.connected)
      .flatMap((p) => {
        const pose = this.poses.get(p.id);
        return pose ? [{ id: p.id, x: pose.x, y: -pose.z }] : [];
      });
    const isOpen = (spaceId: string): boolean => h.isOpen(spaceId);
    const shared = ghosts.update(dt, { exploring, ghostId: ghostOfAnomaly(h.currentAnomalyId), players, isOpen });
    if (shared) this.sendGhost(shared, h.roundId, now);
    if (exploring) return;
    // Haunts belong to the result screen: in the next round they would look like an anomaly.
    for (const haunt of [...this.hauntQueue]) {
      if (haunt.dueAt > now) continue;
      this.hauntQueue.splice(this.hauntQueue.indexOf(haunt), 1);
      const target = players.find((p) => p.id === haunt.playerId);
      const event = target ? ghosts.haunt(target, cabHauntSpot(h.elevator, target.x, target.y, 0), isOpen) : null;
      if (event) this.sendGhost(event, h.roundId, now);
    }
  }

  private sendGhost(event: GhostEvent, roundId: number, now: number): void {
    const startsAt = now + GHOST_LEAD_MS;
    this.liveGhosts.push({ event, roundId, startsAt });
    const message = this.ghostMessage(event, roundId, startsAt - now, 0);
    for (const s of this.sockets) {
      if (s.playerId === null) continue;
      if (event.forPlayer !== null && s.playerId !== event.forPlayer) continue;
      this.send(s, message);
    }
  }

  private ghostMessage(e: GhostEvent, roundId: number, startInMs: number, elapsedMs: number): ServerMessage {
    return {
      v: 1,
      type: 'ghostEvent',
      roundId,
      instanceId: e.instanceId,
      ghostId: e.ghostId,
      spaceId: e.spaceId,
      x: e.x,
      y: e.y,
      yaw: e.yaw,
      seed: e.seed,
      durationSec: e.durationSec,
      range: e.range,
      forPlayer: e.forPlayer,
      startInMs,
      elapsedMs: Math.min(Math.round(elapsedMs), e.durationSec * 1000),
    };
  }

  /** Bring a (re)connected player up to date in a hospital game. */
  private sendHospitalState(socket: Socket, now: number): void {
    const h = this.hospital;
    if (!h) return;
    if (h.isFinished) {
      this.send(socket, this.finishedMessage(h));
      return;
    }
    this.send(socket, h.roundStart());
    if (this.doorOpen) this.send(socket, { v: 1, type: 'elevatorDoor', roundId: h.roundId, open: true });
    if (h.state.phase === 'exploring') {
      this.send(socket, { v: 1, type: 'voteState', ...h.voteState(now) });
      // Ghosts that are running now: the player continues them where they are instead of missing or restarting them.
      for (const g of this.liveGhosts) {
        if (g.roundId !== h.roundId) continue;
        if (g.event.forPlayer !== null && g.event.forPlayer !== socket.playerId) continue;
        this.send(socket, this.ghostMessage(g.event, g.roundId, Math.max(0, g.startsAt - now), Math.max(0, now - g.startsAt)));
      }
    } else if (h.feedback) {
      this.send(socket, this.hospitalFeedback(h, now));
    }
  }

  private afterHospitalChange(now: number): void {
    const h = this.hospital;
    if (!h) return;
    const fb = h.feedback;
    if (fb && !this.announced.has(fb.roundId)) {
      this.announced.add(fb.roundId);
      this.doorOpen = false;
      this.broadcast(this.hospitalFeedback(h, now));
    }
    if (h.isFinished && this.finishedSentAt === null) {
      this.finishedSentAt = now;
      this.room.finish();
      this.broadcast(this.finishedMessage(h));
    }
  }

  private hospitalFeedback(h: HospitalMultiplayerGame, now: number): ServerMessage {
    const f = h.feedback;
    const next = h.nextRoundInMs(now);
    return {
      v: 1,
      type: 'feedback',
      roundId: f?.roundId ?? h.roundId,
      correct: f?.correct ?? false,
      anomalyId: f?.anomalyId ?? null,
      anomalyName: f?.anomalyName ?? null,
      lives: f?.lives ?? h.state.lives,
      progress: f?.progress ?? h.state.progress,
      correctVotes: f?.correctVotes ?? 0,
      voters: f?.voters ?? 0,
      tie: f?.tie ?? false,
      ...(next !== null ? { nextInMs: next } : {}),
    };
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
    this.hospital?.setConnected(id, true, now);
    this.send(socket, {
      v: 1,
      type: 'welcome',
      playerId: id,
      roomCode: this.code,
      mapId: this.mapId,
      phase: this.room.phase,
      players: this.room.snapshot(),
      totalRounds: (this.deps.rules ?? DEFAULT_RULES).totalRounds,
      startingLives: (this.deps.rules ?? DEFAULT_RULES).startingLives,
    });
    if (this.game) {
      this.sendGameState(socket);
      this.resumePose(socket, id, now);
    }
    if (this.hospital) {
      this.sendHospitalState(socket, now);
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
    const finished = this.game?.isFinished ?? this.hospital?.isFinished ?? true;
    if (!pose || finished) return;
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
        if (this.mapId === 'MAP_002') {
          this.startHospital(ids, gameSeed, now);
          return;
        }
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
        if (this.hospital) {
          const r = this.hospital.reportAnomalyFailed(id, message.roundId);
          if (!r.ok) this.error(socket, r.code, r.message);
          else if (r.value) this.broadcast(r.value);
          return;
        }
        if (!this.game) {
          this.error(socket, 'badState', 'No game is running.');
          return;
        }
        const r = this.game.reportAnomalyFailed(id, message.roundId);
        if (!r.ok) this.error(socket, r.code, r.message);
        else if (r.value) this.broadcast(r.value);
        return;
      }
      case 'vote': {
        const h = this.hospital;
        if (!h) {
          this.error(socket, 'badState', 'No hospital game is running.');
          return;
        }
        const pose = this.poses.get(id);
        const inside = pose !== undefined && insideElevatorCab(h.elevator, pose.x, -pose.z, 0.2);
        const r = h.castVote(id, message.roundId, message.floor, inside);
        if (!r.ok) {
          this.error(socket, r.code, r.message);
          return;
        }
        this.broadcastVote(now, true);
        return;
      }
      case 'elevatorDoor': {
        const h = this.hospital;
        if (!h || h.isFinished || h.state.phase !== 'exploring' || message.roundId !== h.roundId) {
          this.error(socket, 'badState', 'The elevator cannot be used now.');
          return;
        }
        const pose = this.poses.get(id);
        const close = pose !== undefined && (nearElevatorDoor(h.elevator, pose.x, -pose.z, 0.5) || insideElevatorCab(h.elevator, pose.x, -pose.z, 0.5));
        if (!close) {
          this.error(socket, 'badState', 'Go to the elevator first.');
          return;
        }
        if (this.doorOpen !== message.open) {
          this.doorOpen = message.open;
          this.broadcast({ v: 1, type: 'elevatorDoor', roundId: h.roundId, open: this.doorOpen });
        }
        return;
      }
      case 'leave': {
        // On purpose: the seat is freed at once in the lobby (no 60 s ghost); in a running game it stays as disconnected.
        this.room.leave(id, now);
        this.game?.setConnected(id, false, now);
        this.hospital?.setConnected(id, false, now);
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
    const finished = this.game ? this.game.isFinished : this.hospital ? this.hospital.isFinished : true;
    if (finished) return;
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
      (this.hospital ? planInsideBuilding(m.x, -m.z) : insideStation(m.x, m.z));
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
    this.room.snapshot().forEach((p, index) => {
      if (this.hospital) {
        const spawn = playerSpawnAt(index);
        this.poses.set(p.id, { x: spawn.x, y: 0, z: -spawn.y, yaw: 0, seq: -1, at: now });
      } else {
        this.poses.set(p.id, { x: SPAWN.x, y: SPAWN.y, z: SPAWN.z, yaw: 0, seq: -1, at: now });
      }
    });
  }

  /** After anything that may have resolved a round or ended the game: tell everyone, once. */
  private afterGameChange(now: number): void {
    if (this.hospital) {
      this.afterHospitalChange(now);
      return;
    }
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

  private finishedMessage(game: MultiplayerGame | HospitalMultiplayerGame): ServerMessage {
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
