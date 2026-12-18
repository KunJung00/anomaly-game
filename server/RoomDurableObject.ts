import { RoomServer } from '../src/multiplayer/RoomServer';
import type { Connection } from '../src/multiplayer/RoomServer';
import { isMapId } from '../src/multiplayer/messages/Messages';
import type { ServerMessage } from '../src/multiplayer/messages/Messages';

export interface Env {
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
}

const TICK_MS = 1000;
const IDLE_TICK_MS = 10_000;

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let text = '';
  for (const b of bytes) text += b.toString(16).padStart(2, '0');
  return text;
}

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] as number) || 1;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const STATUS: Record<string, number> = {
  roomFull: 409,
  gameStarted: 409,
  badMessage: 400,
  roomNotFound: 404,
  unauthorized: 401,
};

/**
 * RoomDurableObject — one instance per room code. All game rules live in RoomServer;
 * this class only forwards HTTP requests, WebSockets, the clock and an alarm.
 *
 * Limitation: the state is held in memory. While at least one WebSocket is open the object stays
 * loaded; if every player disconnects for long enough that Cloudflare unloads it, the room is lost.
 */
export class RoomDurableObject implements DurableObject {
  private readonly state: DurableObjectState;
  private server: RoomServer | null = null;
  private readonly wrappers = new Map<WebSocket, Connection>();

  constructor(state: DurableObjectState, _env: Env) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/create' && request.method === 'POST') return this.create(request);
    if (url.pathname === '/join' && request.method === 'POST') return this.join(request);
    if (url.pathname === '/ws') return this.upgrade(request);
    return new Response('Not found', { status: 404 });
  }

  async alarm(): Promise<void> {
    const server = this.server;
    if (!server) return;
    const now = Date.now();
    server.tick(now);
    if (server.isExpired(now)) {
      this.server = null;
      await this.state.storage.deleteAll();
      return;
    }
    await this.schedule(server);
  }

  private async readBody(request: Request): Promise<Record<string, unknown> | null> {
    const text = await request.text();
    if (text.length > 1024) return null;
    try {
      const data: unknown = JSON.parse(text);
      return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  private async create(request: Request): Promise<Response> {
    if (this.server) return json({ code: 'exists' }, 409);
    const body = await this.readBody(request);
    const code = typeof body?.code === 'string' ? body.code : null;
    if (!body || !code) return json({ code: 'badMessage', message: 'Bad request.' }, 400);
    const mapId = isMapId(body.map) ? body.map : 'MAP_001';
    const server = new RoomServer(code, Date.now(), { makeToken: randomToken, makeSeed: randomSeed, mapId });
    const joined = server.join(body.name, Date.now(), body.character);
    if (!joined.ok) return json({ code: joined.code, message: joined.message }, STATUS[joined.code] ?? 400);
    this.server = server;
    await this.schedule(server);
    return json({ roomCode: code, ...joined.value });
  }

  private async join(request: Request): Promise<Response> {
    if (!this.server) return json({ code: 'roomNotFound', message: 'Room not found.' }, 404);
    const body = await this.readBody(request);
    if (!body) return json({ code: 'badMessage', message: 'Bad request.' }, 400);
    const joined = this.server.join(body.name, Date.now(), body.character);
    if (!joined.ok) return json({ code: joined.code, message: joined.message }, STATUS[joined.code] ?? 400);
    await this.schedule(this.server);
    return json({ roomCode: this.server.code, ...joined.value });
  }

  private upgrade(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const server = this.server;
    if (!server) return new Response('Room not found', { status: 404 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const socket = pair[1];
    socket.accept();
    const connection: Connection = {
      send: (message: ServerMessage) => socket.send(JSON.stringify(message)),
      close: (code: number, reason: string) => {
        try {
          socket.close(code, reason);
        } catch {
          /* already closed */
        }
      },
    };
    this.wrappers.set(socket, connection);
    server.onConnect(connection, Date.now());
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      server.onMessage(connection, event.data, Date.now());
    });
    const closed = (): void => {
      if (!this.wrappers.delete(socket)) return;
      server.onClose(connection, Date.now());
    };
    socket.addEventListener('close', closed);
    socket.addEventListener('error', closed);
    void this.schedule(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async schedule(server: RoomServer): Promise<void> {
    const delay = server.socketCount > 0 ? TICK_MS : IDLE_TICK_MS;
    await this.state.storage.setAlarm(Date.now() + delay);
  }
}
