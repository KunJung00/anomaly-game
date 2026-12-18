import { generateRoomCode, isMapId, normalizeRoomCode } from '../src/multiplayer/messages/Messages';
import type { Env } from './RoomDurableObject';

export { RoomDurableObject } from './RoomDurableObject';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

function randomUnit(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] as number) / 4294967296;
}

function stub(env: Env, code: string): DurableObjectStub {
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

/** Browsers send Origin on WebSocket upgrades; it must be this site (or absent for non-browser clients). */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

async function forward(target: DurableObjectStub, path: string, init: RequestInit): Promise<Response> {
  return target.fetch(`https://room${path}`, init);
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  if (body.length > 1024) return json({ code: 'badMessage', message: 'Request too large.' }, 413);
  let name: unknown = null;
  let character: unknown = null;
  let map: unknown = 'MAP_001';
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    name = parsed.name;
    character = parsed.character;
    if (parsed.map !== undefined) map = parsed.map;
  } catch {
    return json({ code: 'badMessage', message: 'Bad request.' }, 400);
  }
  if (!isMapId(map)) return json({ code: 'badMessage', message: 'Unknown map.' }, 400);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateRoomCode(randomUnit);
    const r = await forward(stub(env, code), '/create', { method: 'POST', body: JSON.stringify({ code, name, character, map }) });
    if (r.status === 409) continue; // code already in use
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  return json({ code: 'badMessage', message: 'Could not create a room, try again.' }, 503);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);

    if (parts[0] === 'api' && parts[1] === 'rooms') {
      if (request.method !== 'POST') return json({ code: 'badMessage', message: 'Method not allowed.' }, 405);
      if (parts.length === 2) return createRoom(request, env);
      if (parts.length === 4 && parts[3] === 'join') {
        const code = normalizeRoomCode(parts[2]);
        if (!code) return json({ code: 'roomNotFound', message: 'Room not found.' }, 404);
        return forward(stub(env, code), '/join', { method: 'POST', body: await request.text() });
      }
      return json({ code: 'badMessage', message: 'Not found.' }, 404);
    }

    if (parts[0] === 'ws' && parts.length === 2) {
      if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
      const code = normalizeRoomCode(parts[1]);
      if (!code) return new Response('Room not found', { status: 404 });
      return stub(env, code).fetch(`https://room/ws`, request);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
