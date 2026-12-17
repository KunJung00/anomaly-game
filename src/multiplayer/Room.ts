import type { ErrorCode, LobbyPlayer } from './messages/Messages';
import { MAX_PLAYERS, MIN_PLAYERS_TO_START, sanitizeName } from './messages/Messages';
import { sanitizeCharacterId } from '../player/CharacterCatalog';

/** Time limits in milliseconds (my defaults, see MULTIPLAYER_SPECIFICATION.md). */
export interface RoomTimeouts {
  /** How long a disconnected player keeps the seat. */
  reconnectGraceMs: number;
  /** A room with nobody connected for this long is deleted. */
  emptyRoomMs: number;
}

export const DEFAULT_TIMEOUTS: RoomTimeouts = { reconnectGraceMs: 60_000, emptyRoomMs: 5 * 60_000 };

export type RoomPhase = 'lobby' | 'playing' | 'finished';

export interface RoomPlayer {
  id: string;
  name: string;
  character: string;
  token: string;
  ready: boolean;
  connected: boolean;
  /** When the player disconnected (ms), or null while connected. */
  disconnectedAt: number | null;
}

export type RoomResult<T> = { ok: true; value: T } | { ok: false; code: ErrorCode; message: string };

function fail<T>(code: ErrorCode, message: string): RoomResult<T> {
  return { ok: false, code, message };
}

/**
 * Room — pure lobby/membership logic for one room. No network, no clock of its own
 * (time is passed in), no Cloudflare APIs, so it is unit-testable and runs inside a Durable Object.
 */
export class Room {
  readonly code: string;
  phase: RoomPhase = 'lobby';

  private readonly timeouts: RoomTimeouts;
  private readonly makeToken: () => string;
  private players: RoomPlayer[] = [];
  private nextId = 1;
  private hostId: string | null = null;
  /** When the room last had a connected player (ms). */
  private lastActiveAt: number;

  constructor(code: string, now: number, makeToken: () => string, timeouts: RoomTimeouts = DEFAULT_TIMEOUTS) {
    this.code = code;
    this.makeToken = makeToken;
    this.timeouts = timeouts;
    this.lastActiveAt = now;
  }

  get playerCount(): number {
    return this.players.length;
  }

  get connectedCount(): number {
    return this.players.filter((p) => p.connected).length;
  }

  get host(): string | null {
    return this.hostId;
  }

  /** Add a guest. The first player becomes the host. */
  join(rawName: unknown, now: number, rawCharacter?: unknown): RoomResult<RoomPlayer> {
    if (this.phase !== 'lobby') return fail('gameStarted', 'The game has already started.');
    if (this.players.length >= MAX_PLAYERS) return fail('roomFull', 'The room is full.');
    const name = sanitizeName(rawName);
    if (name === null) return fail('badMessage', 'Please enter a name.');
    const player: RoomPlayer = {
      id: `p${this.nextId++}`,
      name: this.uniqueName(name),
      character: sanitizeCharacterId(rawCharacter),
      token: this.makeToken(),
      ready: false,
      connected: true,
      disconnectedAt: null,
    };
    this.players.push(player);
    this.lastActiveAt = now;
    if (this.hostId === null) this.hostId = player.id;
    return { ok: true, value: player };
  }

  /** Find the player that owns a session token. */
  authenticate(token: string): RoomPlayer | null {
    return this.players.find((p) => p.token === token) ?? null;
  }

  getPlayer(id: string): RoomPlayer | null {
    return this.players.find((p) => p.id === id) ?? null;
  }

  /** A socket closed. The seat is kept until the grace period ends. */
  disconnect(id: string, now: number): void {
    const p = this.getPlayer(id);
    if (!p || !p.connected) return;
    p.connected = false;
    p.disconnectedAt = now;
    p.ready = false;
    if (this.hostId === id) this.electHost();
    // The player was connected until now, so the room was active until now.
    this.lastActiveAt = now;
  }

  /** A player came back with a valid token. Allowed in any phase while the seat exists. */
  reconnect(token: string, now: number): RoomResult<RoomPlayer> {
    const p = this.authenticate(token);
    if (!p) return fail('unauthorized', 'Unknown session.');
    p.connected = true;
    p.disconnectedAt = null;
    this.lastActiveAt = now;
    if (this.hostId === null) this.hostId = p.id;
    return { ok: true, value: p };
  }

  /** The player left on purpose. The seat is freed immediately (lobby) or kept disconnected (game running). */
  leave(id: string, now: number): void {
    if (this.phase === 'lobby') {
      this.players = this.players.filter((p) => p.id !== id);
      if (this.hostId === id) this.electHost();
      this.lastActiveAt = now;
    } else {
      this.disconnect(id, now);
    }
  }

  setReady(id: string, ready: boolean): RoomResult<true> {
    if (this.phase !== 'lobby') return fail('badState', 'The game has already started.');
    const p = this.getPlayer(id);
    if (!p) return fail('unauthorized', 'Unknown player.');
    p.ready = ready;
    return { ok: true, value: true };
  }

  /** Host presses Start: needs 2-4 connected players, all ready. */
  start(id: string): RoomResult<true> {
    if (this.phase !== 'lobby') return fail('badState', 'The game has already started.');
    if (this.hostId !== id) return fail('notHost', 'Only the host can start the game.');
    const connected = this.players.filter((p) => p.connected);
    if (connected.length < MIN_PLAYERS_TO_START) return fail('notReady', `At least ${MIN_PLAYERS_TO_START} players are needed.`);
    if (!connected.every((p) => p.ready)) return fail('notReady', 'Everyone must be ready.');
    // Disconnected seats do not take part in a game that starts now.
    this.players = connected;
    this.phase = 'playing';
    return { ok: true, value: true };
  }

  finish(): void {
    this.phase = 'finished';
  }

  /**
   * Remove players whose reconnect grace has ended. In the lobby they are removed;
   * while playing they stay (the game logic decides what a missing player means).
   * Returns the ids that were removed.
   */
  expireDisconnected(now: number): string[] {
    if (this.phase !== 'lobby') return [];
    const gone = this.players.filter((p) => !p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= this.timeouts.reconnectGraceMs);
    if (gone.length === 0) return [];
    const ids = new Set(gone.map((p) => p.id));
    this.players = this.players.filter((p) => !ids.has(p.id));
    if (this.hostId !== null && ids.has(this.hostId)) this.electHost();
    return [...ids];
  }

  /** True when the room has had nobody connected for the empty-room time and should be deleted. */
  isExpired(now: number): boolean {
    return this.connectedCount === 0 && now - this.lastActiveAt >= this.timeouts.emptyRoomMs;
  }

  snapshot(): LobbyPlayer[] {
    return this.players.map((p) => ({ id: p.id, name: p.name, ready: p.ready, connected: p.connected, host: p.id === this.hostId, character: p.character }));
  }

  /** The next connected player (in join order) becomes host; null if nobody is connected. */
  private electHost(): void {
    this.hostId = this.players.find((p) => p.connected)?.id ?? null;
  }

  private uniqueName(name: string): string {
    const taken = new Set(this.players.map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; i < 10; i++) {
      const suffix = ` ${i}`;
      const candidate = Array.from(name).slice(0, 16 - suffix.length).join('') + suffix;
      if (!taken.has(candidate)) return candidate;
    }
    return name;
  }
}
