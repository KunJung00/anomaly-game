import type { ScareMessage } from '../multiplayer/messages/Messages';
import { scareDef } from './ScareCatalog';

function int(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

/**
 * Strict validation of a `scare` message. Server messages are not validated anywhere else on the
 * client, so every field is checked here. Returns null for anything that is not exactly valid.
 */
export function parseScareMessage(raw: unknown): ScareMessage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (m.v !== 1 || m.type !== 'scare') return null;
  if (typeof m.kind !== 'string') return null;
  const def = scareDef(m.kind);
  if (!def) return null;
  if (!int(m.roundId, 0, 1_000_000) || !int(m.scareId, 0, 1_000_000_000)) return null;
  if (m.tier !== def.tier || m.scope !== def.scope) return null;
  if (!int(m.variant, 0, def.variants - 1)) return null;
  if (!int(m.seed, 0, 0x7fffffff) || !int(m.roll, 0, 999) || !int(m.delayMs, 0, 10_000)) return null;
  if (m.areaId !== null && !(typeof m.areaId === 'string' && m.areaId.length === 1 && 'ABCDEFG'.includes(m.areaId))) return null;
  if (m.targetId !== null && !(typeof m.targetId === 'string' && m.targetId.length > 0 && m.targetId.length <= 64)) return null;
  return {
    v: 1,
    type: 'scare',
    roundId: m.roundId,
    scareId: m.scareId,
    kind: m.kind,
    tier: def.tier,
    variant: m.variant,
    seed: m.seed,
    roll: m.roll,
    scope: def.scope,
    areaId: m.areaId as string | null,
    targetId: m.targetId as string | null,
    delayMs: m.delayMs,
  };
}
