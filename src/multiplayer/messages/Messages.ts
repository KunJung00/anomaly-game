/**
 * Network messages (JSON over WebSocket) shared by the client and the server.
 * Pure data and validation: no DOM, no three.js, no Cloudflare APIs.
 */

import type { SoundCue } from '../../audio/SoundTypes';
import type { PropStatePatch } from '../../world/props/PropState';
import type { ScareScope, ScareTier } from '../../jumpscare/ScareTypes';

export const PROTOCOL_VERSION = 1;
export const MAX_MESSAGE_BYTES = 2048;
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS_TO_START = 2;
export const MAX_NAME_LENGTH = 16;

export type Choice = 'anomaly' | 'normal';

/** The maps a room can play. A room's map is chosen when it is created and never changes. */
export type MapId = 'MAP_001' | 'MAP_002';
export const MAP_IDS: readonly MapId[] = ['MAP_001', 'MAP_002'];
export function isMapId(value: unknown): value is MapId {
  return value === 'MAP_001' || value === 'MAP_002';
}

export type ClientMessage =
  | { v: 1; type: 'hello'; sessionToken: string }
  | { v: 1; type: 'ready'; ready: boolean }
  | { v: 1; type: 'start' }
  | { v: 1; type: 'move'; seq: number; x: number; y: number; z: number; yaw: number }
  | { v: 1; type: 'decide'; roundId: number; choice: Choice }
  | { v: 1; type: 'continue'; roundId: number }
  | { v: 1; type: 'anomalyFailed'; roundId: number }
  /** MAP_002: a vote in the elevator (floor 1 = anomaly found, floor 2 = no anomaly). The server checks the player is inside the cab. */
  | { v: 1; type: 'vote'; roundId: number; floor: 1 | 2 }
  /** MAP_002: ask to open or close the elevator door. The server checks the player is at the elevator. */
  | { v: 1; type: 'elevatorDoor'; roundId: number; open: boolean }
  | { v: 1; type: 'leave' }
  | { v: 1; type: 'ping'; t: number };

export type ClientMessageType = ClientMessage['type'];

/** A client message without the version field (the sender adds it). */
export type ClientPayload = ClientMessage extends infer M ? (M extends ClientMessage ? Omit<M, 'v'> : never) : never;

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  host: boolean;
  /** Character id from CharacterCatalog (the server replaces unknown ids with the default). */
  character: string;
}

/**
 * One change the client must apply to its copy of the map: the COMPLETE target state (every
 * field of the patch is present) plus an optional sound cue. The server builds it from data, so
 * it contains no anomaly id, name or category. In a round without an anomaly the server sends a
 * decoy with the same shape: the normal state of a target, which changes nothing. See
 * MULTIPLAYER_SPECIFICATION.md section 8.
 */
export interface WorldChange {
  kind: 'change';
  targetId: string;
  patch: PropStatePatch;
  /** Sound that starts with the change (null = none). */
  cue: SoundCue | null;
}

export interface RoundStartMessage {
  v: 1;
  type: 'roundStart';
  roundId: number;
  roundNumber: number;
  /** Increases when the server replaces the round's anomaly (clients could not apply it). */
  revision: number;
  /** MAP_002 only: which elevator exists this round (ELEV-A to ELEV-D). */
  elevator?: string;
  /** MAP_002 only: the rooms that are open this round; the others are boarded up. Chosen the same way with and without an anomaly. */
  openRooms?: string[];
  /** Exactly one change in every round (a real anomaly or a decoy), so the shape never tells the answer. */
  world: WorldChange[];
}

/**
 * A jump scare decided by the server (see src/jumpscare). It is presentation only: it carries no
 * anomaly data and nothing in the game state depends on whether a client shows it. Each client
 * decides locally, from its own settings and situation, whether and how to show it.
 */
export interface ScareMessage {
  v: 1;
  type: 'scare';
  roundId: number;
  scareId: number;
  kind: string;
  tier: ScareTier;
  variant: number;
  seed: number;
  /** 0-999, shared by all clients: each client shows the scare when this is below its own level's share. */
  roll: number;
  scope: ScareScope;
  areaId: string | null;
  targetId: string | null;
  /** Milliseconds from receiving the message until the scare starts. */
  delayMs: number;
}

/**
 * An ambient world event decided by the server (ghost, normal NPC or atmosphere; see src/ambient). It is presentation
 * only and carries no anomaly data. Every client plays the same event from `seed` and the time since it started, so
 * nothing is sent per frame. A player who joins late gets the events that are running with `elapsedMs` set, so they
 * continue instead of starting over.
 */
export interface WorldEventMessage {
  v: 1;
  type: 'worldEvent';
  roundId: number;
  instanceId: number;
  eventId: string;
  /** Area where it happens, or null for station-wide atmosphere. */
  areaId: string | null;
  triggerPlayerId: string | null;
  seed: number;
  /** Milliseconds from receiving the message until the event starts (0 when it is already running). */
  startInMs: number;
  /** Milliseconds the event has already been playing (late join and reconnect). */
  elapsedMs: number;
  durationMs: number;
  /** 0-999, shared by all clients: each client shows the event when this is below its own level's share. */
  roll: number;
}

/**
 * A ghost event decided by the server on MAP_002 (see src/hospital/ghosts). It is atmosphere only: it carries no anomaly
 * data. Every client plays the same event from `seed` and the time since it started, so nothing is sent per frame.
 * `forPlayer` is set for a haunt that only one player sees (the server sends it to that player alone).
 */
export interface GhostEventMessage {
  v: 1;
  type: 'ghostEvent';
  roundId: number;
  instanceId: number;
  ghostId: string;
  spaceId: string;
  /** Plan position (metres, x east, y north) and the bearing the ghost faces. */
  x: number;
  y: number;
  yaw: number;
  seed: number;
  durationSec: number;
  range: 'close' | 'far';
  forPlayer: string | null;
  /** Milliseconds from receiving the message until the event starts. */
  startInMs: number;
  /** Milliseconds the event has already been playing (late join and reconnect). */
  elapsedMs: number;
}

export type ServerMessage =
  | { v: 1; type: 'welcome'; playerId: string; roomCode: string; mapId: string; phase: string; players: LobbyPlayer[]; totalRounds: number; startingLives: number }
  | { v: 1; type: 'lobby'; players: LobbyPlayer[] }
  | RoundStartMessage
  | ScareMessage
  | WorldEventMessage
  | GhostEventMessage
  /** MAP_002: the state of the elevator vote. It does not say how anybody voted. */
  | { v: 1; type: 'voteState'; roundId: number; floor1: number; floor2: number; none: number; remainingMs: number | null; voted: string[] }
  /** MAP_002: the elevator door was opened or closed. */
  | { v: 1; type: 'elevatorDoor'; roundId: number; open: boolean }
  | { v: 1; type: 'players'; positions: Array<{ id: string; x: number; y: number; z: number; yaw: number }> }
  | { v: 1; type: 'decisionProgress'; roundId: number; decided: string[] }
  | { v: 1; type: 'feedback'; roundId: number; correct: boolean; anomalyId: string | null; anomalyName: string | null; lives: number; progress: number; correctVotes: number; voters: number; tie?: boolean; nextInMs?: number }
  | { v: 1; type: 'finished'; result: 'won' | 'lost' | 'abandoned'; progress: number; lives: number }
  | { v: 1; type: 'correct'; seq: number; x: number; y: number; z: number }
  | { v: 1; type: 'pong'; t: number }
  | { v: 1; type: 'error'; code: ErrorCode; message: string };

export type ErrorCode =
  | 'badMessage'
  | 'badState'
  | 'notHost'
  | 'notReady'
  | 'roomFull'
  | 'roomNotFound'
  | 'gameStarted'
  | 'rateLimited'
  | 'unauthorized';

export type ParseResult = { ok: true; message: ClientMessage } | { ok: false; error: string };

const SESSION_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
/** Largest coordinate accepted before the map-specific bounds check (done by the room). */
const COORD_LIMIT = 10000;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

function fail(error: string): ParseResult {
  return { ok: false, error };
}

/** Validate one incoming client message (already JSON-parsed or still a string). */
export function parseClientMessage(raw: unknown): ParseResult {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    if (new TextEncoder().encode(raw).length > MAX_MESSAGE_BYTES) return fail('message too large');
    try {
      data = JSON.parse(raw);
    } catch {
      return fail('invalid JSON');
    }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return fail('message must be an object');
  const m = data as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION) return fail('unsupported protocol version');
  switch (m.type) {
    case 'hello':
      if (typeof m.sessionToken !== 'string' || !SESSION_TOKEN.test(m.sessionToken)) return fail('bad session token');
      return { ok: true, message: { v: 1, type: 'hello', sessionToken: m.sessionToken } };
    case 'ready':
      if (typeof m.ready !== 'boolean') return fail('ready must be boolean');
      return { ok: true, message: { v: 1, type: 'ready', ready: m.ready } };
    case 'start':
      return { ok: true, message: { v: 1, type: 'start' } };
    case 'move':
      if (!isId(m.seq)) return fail('bad seq');
      for (const key of ['x', 'y', 'z', 'yaw'] as const) {
        const value = m[key];
        if (!isFiniteNumber(value) || Math.abs(value) > COORD_LIMIT) return fail(`bad ${key}`);
      }
      return { ok: true, message: { v: 1, type: 'move', seq: m.seq, x: m.x as number, y: m.y as number, z: m.z as number, yaw: m.yaw as number } };
    case 'decide':
      if (!isId(m.roundId)) return fail('bad roundId');
      if (m.choice !== 'anomaly' && m.choice !== 'normal') return fail('bad choice');
      return { ok: true, message: { v: 1, type: 'decide', roundId: m.roundId, choice: m.choice } };
    case 'continue':
      if (!isId(m.roundId)) return fail('bad roundId');
      return { ok: true, message: { v: 1, type: 'continue', roundId: m.roundId } };
    case 'anomalyFailed':
      if (!isId(m.roundId)) return fail('bad roundId');
      return { ok: true, message: { v: 1, type: 'anomalyFailed', roundId: m.roundId } };
    case 'vote':
      if (!isId(m.roundId)) return fail('bad roundId');
      if (m.floor !== 1 && m.floor !== 2) return fail('bad floor');
      return { ok: true, message: { v: 1, type: 'vote', roundId: m.roundId, floor: m.floor } };
    case 'elevatorDoor':
      if (!isId(m.roundId)) return fail('bad roundId');
      if (typeof m.open !== 'boolean') return fail('bad open');
      return { ok: true, message: { v: 1, type: 'elevatorDoor', roundId: m.roundId, open: m.open } };
    case 'leave':
      return { ok: true, message: { v: 1, type: 'leave' } };
    case 'ping':
      if (!isFiniteNumber(m.t)) return fail('bad t');
      return { ok: true, message: { v: 1, type: 'ping', t: m.t } };
    default:
      return fail('unknown message type');
  }
}

/** Display names: no control characters, collapsed spaces, 1-16 characters. Returns null if nothing is left. */
export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '').replace(/\s+/g, ' ').trim();
  const limited = Array.from(cleaned).slice(0, MAX_NAME_LENGTH).join('').trim();
  return limited.length > 0 ? limited : null;
}

/** Unambiguous letters and digits (no 0, O, 1, I, L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;

export function generateRoomCode(random: () => number): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/** Normalise user input (case, spaces) and return the code, or null if it is not a valid code. */
export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.replace(/\s+/g, '').toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}
