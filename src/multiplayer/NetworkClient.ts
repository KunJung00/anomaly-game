import type { ClientPayload, ServerMessage } from './messages/Messages';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/** The parts of the browser WebSocket that are used (so tests can pass a fake). */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: (() => void) | null;
}

export interface NetworkDeps {
  createSocket(url: string): SocketLike;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

/** Close codes after which reconnecting makes no sense (unauthorized / rate limited / replaced by another tab). */
const FINAL_CLOSE_CODES = new Set([1008, 4000]);
const PING_MS = 10_000;
/** Waits between reconnect attempts; after the last one it keeps using the last value. */
export const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 8000];
/** Give up after this many attempts (about the server's 60 s seat grace period). */
export const MAX_RECONNECT_ATTEMPTS = 9;

/**
 * NetworkClient — one WebSocket to the room: sends `hello` with the session token, answers nothing
 * itself, forwards server messages, sends a ping every 10 s and reconnects with a growing delay.
 */
export class NetworkClient {
  private readonly deps: NetworkDeps;
  private readonly url: string;
  private readonly token: string;
  private socket: SocketLike | null = null;
  private pingTimer: unknown = null;
  private retryTimer: unknown = null;
  private attempts = 0;
  private stopped = false;
  private _status: ConnectionStatus = 'disconnected';

  onMessage: (message: ServerMessage) => void = () => {};
  onStatus: (status: ConnectionStatus, detail?: string) => void = () => {};

  constructor(url: string, token: string, deps: NetworkDeps) {
    this.url = url;
    this.token = token;
    this.deps = deps;
  }

  get status(): ConnectionStatus {
    return this._status;
  }

  connect(): void {
    this.stopped = false;
    this.open(false);
  }

  send(message: ClientPayload): boolean {
    if (this._status !== 'connected' || !this.socket) return false;
    this.socket.send(JSON.stringify({ v: 1, ...message }));
    return true;
  }

  /** Close for good (the player left). No reconnect. */
  close(): void {
    this.stopped = true;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.close(1000, 'left');
    }
    this.setStatus('disconnected');
  }

  private open(isRetry: boolean): void {
    this.setStatus(isRetry ? 'reconnecting' : 'connecting');
    let socket: SocketLike;
    try {
      socket = this.deps.createSocket(this.url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.attempts = 0;
      this.setStatus('connected');
      socket.send(JSON.stringify({ v: 1, type: 'hello', sessionToken: this.token }));
      this.pingTimer = this.deps.setTimer(() => this.ping(), PING_MS);
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        this.onMessage(JSON.parse(event.data) as ServerMessage);
      } catch {
        /* ignore a message that is not valid JSON */
      }
    };
    socket.onerror = () => {
      /* onclose follows */
    };
    socket.onclose = (event) => {
      this.socket = null;
      this.clearTimers();
      if (this.stopped) return;
      if (FINAL_CLOSE_CODES.has(event.code)) {
        this.setStatus('disconnected', event.code === 4000 ? 'replaced' : 'refused');
        return;
      }
      this.scheduleRetry();
    };
  }

  private ping(): void {
    if (this._status === 'connected') {
      this.send({ type: 'ping', t: Date.now() });
      this.pingTimer = this.deps.setTimer(() => this.ping(), PING_MS);
    }
  }

  private scheduleRetry(): void {
    if (this.attempts >= MAX_RECONNECT_ATTEMPTS) {
      this.setStatus('disconnected', 'lost');
      return;
    }
    const delay = RECONNECT_DELAYS_MS[Math.min(this.attempts, RECONNECT_DELAYS_MS.length - 1)] as number;
    this.attempts += 1;
    this.setStatus('reconnecting');
    this.retryTimer = this.deps.setTimer(() => {
      this.retryTimer = null;
      if (!this.stopped) this.open(true);
    }, delay);
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) this.deps.clearTimer(this.pingTimer);
    if (this.retryTimer !== null) this.deps.clearTimer(this.retryTimer);
    this.pingTimer = null;
    this.retryTimer = null;
  }

  private setStatus(status: ConnectionStatus, detail?: string): void {
    this._status = status;
    this.onStatus(status, detail);
  }
}

/** Real browser dependencies. */
export function browserNetworkDeps(): NetworkDeps {
  return {
    createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
    setTimer: (cb, ms) => window.setTimeout(cb, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
  };
}
