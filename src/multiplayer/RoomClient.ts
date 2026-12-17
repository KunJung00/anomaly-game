import { NetworkClient } from './NetworkClient';
import type { ConnectionStatus, NetworkDeps } from './NetworkClient';
import type { ClientPayload, LobbyPlayer, RoundStartMessage, ServerMessage } from './messages/Messages';
import { MIN_PLAYERS_TO_START, normalizeRoomCode } from './messages/Messages';

export interface RoomState {
  /** 'none': not in a room; 'joining': waiting for the server answer; 'inRoom': a seat exists. */
  stage: 'none' | 'joining' | 'inRoom';
  connection: ConnectionStatus;
  roomCode: string | null;
  playerId: string | null;
  players: LobbyPlayer[];
  /** 'lobby' | 'playing' | 'finished' as told by the server. */
  phase: string;
  /** Last error to show the player (null when fine). */
  error: string | null;
  /** The last round start (set once a game has started). */
  round: RoundStartMessage | null;
  /** Rules the server told us at welcome (for the HUD). */
  totalRounds: number;
  startingLives: number;
}

export interface Session {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RoomClientDeps {
  fetchJson(url: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }>;
  network: NetworkDeps;
  /** Where to keep the session so a page reload can reconnect (sessionStorage). */
  store: KeyValueStore | null;
  /** WebSocket URL for a room code, for example `ws://host/ws/ABCD`. */
  socketUrl(code: string): string;
}

const SESSION_KEY = 'anomaly-game.room-session';

const ERROR_TEXT: Record<string, string> = {
  roomFull: 'The room is full.',
  gameStarted: 'That game has already started.',
  roomNotFound: 'No room with that code.',
  badMessage: 'Please check the name and code.',
  notHost: 'Only the host can start the game.',
  notReady: 'Everyone must be ready, and at least 2 players are needed.',
  rateLimited: 'Too many messages, slow down.',
  unauthorized: 'Your session is no longer valid.',
  badState: 'That is not possible right now.',
};

/**
 * RoomClient — the player's side of a room: creates/joins through the HTTP API, keeps the
 * socket (NetworkClient), and exposes a plain state object for the UI. It has no DOM code.
 */
export class RoomClient {
  private readonly deps: RoomClientDeps;
  private net: NetworkClient | null = null;
  private _state: RoomState = emptyState();

  onChange: (state: RoomState) => void = () => {};
  /** Every message from the server, after the lobby state has been updated (for the game later). */
  onServerMessage: (message: ServerMessage) => void = () => {};

  constructor(deps: RoomClientDeps) {
    this.deps = deps;
  }

  get state(): RoomState {
    return this._state;
  }

  get isHost(): boolean {
    return this._state.players.some((p) => p.id === this._state.playerId && p.host);
  }

  /** Whether the Start button should be enabled (the server checks again). */
  get canStart(): boolean {
    const connected = this._state.players.filter((p) => p.connected);
    return (
      this._state.phase === 'lobby' &&
      this.isHost &&
      connected.length >= MIN_PLAYERS_TO_START &&
      connected.every((p) => p.ready)
    );
  }

  async createRoom(name: string, character?: string): Promise<void> {
    await this.enter('/api/rooms', name, character);
  }

  async joinRoom(rawCode: string, name: string, character?: string): Promise<void> {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      this.patch({ error: ERROR_TEXT.roomNotFound as string });
      return;
    }
    await this.enter(`/api/rooms/${code}/join`, name, character);
  }

  /** After a page reload: connect again with the stored session, if there is one. */
  resume(): boolean {
    const stored = this.readSession();
    if (!stored) return false;
    this.begin(stored);
    return true;
  }

  setReady(ready: boolean): void {
    this.net?.send({ type: 'ready', ready });
  }

  start(): void {
    this.net?.send({ type: 'start' });
  }

  send(message: ClientPayload): boolean {
    return this.net?.send(message) ?? false;
  }

  leave(): void {
    this.net?.close();
    this.net = null;
    try {
      this.deps.store?.removeItem(SESSION_KEY);
    } catch {
      /* storage blocked */
    }
    this._state = emptyState();
    this.onChange(this._state);
  }

  private async enter(path: string, name: string, character?: string): Promise<void> {
    if (this._state.stage !== 'none') return;
    this.patch({ stage: 'joining', error: null });
    let result: { status: number; body: Record<string, unknown> };
    try {
      result = await this.deps.fetchJson(path, character === undefined ? { name } : { name, character });
    } catch {
      this.patch({ stage: 'none', error: 'Could not reach the game server.' });
      return;
    }
    const b = result.body;
    if (result.status !== 200 || typeof b.roomCode !== 'string' || typeof b.playerId !== 'string' || typeof b.sessionToken !== 'string') {
      const code = typeof b.code === 'string' ? b.code : '';
      this.patch({ stage: 'none', error: ERROR_TEXT[code] ?? 'Could not enter the room.' });
      return;
    }
    const session: Session = { roomCode: b.roomCode, playerId: b.playerId, sessionToken: b.sessionToken };
    try {
      this.deps.store?.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      /* storage blocked: reloading will not reconnect */
    }
    this.begin(session);
  }

  private begin(session: Session): void {
    this._state = { ...emptyState(), stage: 'inRoom', roomCode: session.roomCode, playerId: session.playerId, connection: 'connecting' };
    const net = new NetworkClient(this.deps.socketUrl(session.roomCode), session.sessionToken, this.deps.network);
    this.net = net;
    net.onStatus = (connection, detail) => {
      if (this.net !== net) return;
      if (connection === 'disconnected' && detail === 'lost') {
        this.patch({ connection, error: 'Connection lost.' });
      } else if (connection === 'disconnected' && detail === 'replaced') {
        this.patch({ connection, error: 'This session was opened in another tab.' });
      } else if (connection === 'disconnected' && detail === 'refused') {
        this.dropSession('Your session is no longer valid.');
      } else {
        this.patch({ connection });
      }
    };
    net.onMessage = (m) => {
      this.apply(m);
      this.onServerMessage(m);
    };
    this.onChange(this._state);
    net.connect();
  }

  private dropSession(text: string): void {
    this.net?.close();
    this.net = null;
    try {
      this.deps.store?.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
    this._state = { ...emptyState(), error: text };
    this.onChange(this._state);
  }

  private apply(m: ServerMessage): void {
    switch (m.type) {
      case 'welcome':
        this.patch({ players: m.players, phase: m.phase, error: null, totalRounds: m.totalRounds, startingLives: m.startingLives });
        break;
      case 'lobby':
        this.patch({ players: m.players });
        break;
      case 'roundStart':
        this.patch({ phase: 'playing', round: m });
        break;
      case 'finished':
        this.patch({ phase: 'finished' });
        break;
      case 'error':
        if (m.code === 'unauthorized') this.dropSession(ERROR_TEXT.unauthorized as string);
        else this.patch({ error: ERROR_TEXT[m.code] ?? m.message });
        break;
      default:
        break;
    }
  }

  private readSession(): Session | null {
    try {
      const text = this.deps.store?.getItem(SESSION_KEY);
      if (!text) return null;
      const s = JSON.parse(text) as Partial<Session>;
      if (typeof s.roomCode === 'string' && typeof s.playerId === 'string' && typeof s.sessionToken === 'string') {
        return { roomCode: s.roomCode, playerId: s.playerId, sessionToken: s.sessionToken };
      }
    } catch {
      /* corrupt: ignore */
    }
    return null;
  }

  private patch(change: Partial<RoomState>): void {
    this._state = { ...this._state, ...change };
    this.onChange(this._state);
  }
}

function emptyState(): RoomState {
  return { stage: 'none', connection: 'disconnected', roomCode: null, playerId: null, players: [], phase: 'lobby', error: null, round: null, totalRounds: 0, startingLives: 0 };
}

/** Real browser dependencies. */
export function browserRoomDeps(network: NetworkDeps): RoomClientDeps {
  return {
    network,
    fetchJson: async (url, body) => {
      const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) });
      let json: Record<string, unknown> = {};
      try {
        json = (await r.json()) as Record<string, unknown>;
      } catch {
        /* no JSON body */
      }
      return { status: r.status, body: json };
    },
    store: (() => {
      try {
        return window.sessionStorage;
      } catch {
        return null;
      }
    })(),
    socketUrl: (code) => `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws/${code}`,
  };
}
