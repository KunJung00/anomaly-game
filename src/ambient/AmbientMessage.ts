import type { WorldEventMessage } from '../multiplayer/messages/Messages';
import { getAmbientEvent } from './EventDatabase';

function int(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

/**
 * Strict validation of a `worldEvent` message. Server messages are not validated anywhere else on the client, so every
 * field is checked here. Returns null for anything that is not exactly valid (unknown event, wrong area, wrong length).
 */
export function parseWorldEventMessage(raw: unknown): WorldEventMessage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (m.v !== 1 || m.type !== 'worldEvent') return null;
  if (typeof m.eventId !== 'string') return null;
  const def = getAmbientEvent(m.eventId);
  if (!def || !def.enabled) return null;
  if (!int(m.roundId, 0, 1_000_000) || !int(m.instanceId, 1, 1_000_000_000)) return null;
  if (!int(m.seed, 0, 0xffffffff) || !int(m.roll, 0, 999)) return null;
  if (!int(m.startInMs, 0, 10_000) || m.durationMs !== def.durationMs || !int(m.elapsedMs, 0, def.durationMs)) return null;
  if (def.stationWide) {
    if (m.areaId !== null) return null;
  } else if (!(typeof m.areaId === 'string' && m.areaId.length === 1 && def.areas.includes(m.areaId))) {
    return null;
  }
  if (m.triggerPlayerId !== null && !(typeof m.triggerPlayerId === 'string' && m.triggerPlayerId.length > 0 && m.triggerPlayerId.length <= 64)) return null;
  return {
    v: 1,
    type: 'worldEvent',
    roundId: m.roundId,
    instanceId: m.instanceId,
    eventId: def.eventId,
    areaId: m.areaId as string | null,
    triggerPlayerId: m.triggerPlayerId as string | null,
    seed: m.seed,
    startInMs: m.startInMs,
    elapsedMs: m.elapsedMs,
    durationMs: def.durationMs,
    roll: m.roll,
  };
}
