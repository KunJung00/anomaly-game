import { getAmbientEvent } from './EventDatabase';
import { BENCH_SEATS, Builder, DOOR, finish as finishPlan, pick, unit } from './NpcChoreography';
import type { NpcPlan, Pt } from './NpcChoreography';

/** Ghosts do not use the doors: they simply are there (and are gone). */
const finish = (eventId: string, characterId: string, b: Builder, durationMs: number): NpcPlan => finishPlan(eventId, characterId, b, durationMs, null, false);

/**
 * Ghost choreography — what each ghost event (GE-01..08) looks like. Same timeline format as the NPC events
 * (`NpcPlan`, sampled by `sampleNpcPlan`), so it is deterministic and a late joiner can start at the right moment.
 *
 * Rules every ghost plan follows (checked by tests):
 *  - the ghost is never in the Exit Gate area (H), and never in a doorway the player must pass;
 *  - a ghost on the platform always moves or fades; it never stands like a statue (the platform figure anomaly);
 *  - it stays at least 0.3 m from furniture while it walks;
 *  - ghosts are solid figures that fade out (no see-through ghosts, which could be mistaken for an anomaly).
 */

export type GhostProfile = 'full' | 'reduced';

const SLOW = 0.5;

/** Fade lengths (ms): the reduced profile (reduce flashing) never pops in or out. */
export function ghostFades(profile: GhostProfile, durationMs: number): { inMs: number; outMs: number } {
  const base = profile === 'reduced' ? { inMs: 1200, outMs: 1200 } : { inMs: 700, outMs: 900 };
  // a very short glimpse still has to fit: never more than a third of the event for each fade
  const cap = durationMs / 3;
  return { inMs: Math.min(base.inMs, cap), outMs: Math.min(base.outMs, cap) };
}

export function ghostPlan(eventId: string, _areaId: string | null, seed: number, profile: GhostProfile = 'full'): NpcPlan | null {
  const def = getAmbientEvent(eventId);
  if (!def || def.eventType !== 'ghost' || !def.characterId) return null;
  const ch = def.characterId;
  const dur = def.durationMs;
  let plan: NpcPlan | null = null;
  switch (eventId) {
    case 'GE-01': {
      // a shadow in the doorway behind the turnstiles, turned toward the entrance lobby
      const b = new Builder({ x: 0, z: 4.4 });
      b.act('Stare', 1, 0);
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-02': {
      // a woman steps out from behind a pillar and walks slowly to a door
      const east = unit(seed, 1) < 0.5;
      const route: Pt[] = east ? [{ x: 4.6, z: -3.4 }, { x: 5.6, z: -3.5 }] : [{ x: -4.6, z: -2.6 }, { x: -5.6, z: -1.0 }];
      const b = new Builder(east ? { x: 3.2, z: -2.9 } : { x: -3.2, z: -2.9 });
      b.act('Stand', 1, east ? 0 : 0);
      for (const p of route) b.walk(p, { speed: SLOW, clip: 'WalkSlow' });
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-03': {
      // the old guard stands where the ticket clerk should be
      const b = new Builder({ x: -1.9, z: -7.3 });
      b.act('Stand', 0.4, 0).act('Stare', 0.6);
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-04': {
      // a child sits on a bench, then gets up and walks off toward the platform door
      const bench = pick(BENCH_SEATS.filter((s) => s.yaw === 0), seed, 2); // the benches that face the room
      const b = new Builder(bench.seat);
      b.act('Sit', 1, bench.yaw).walk(bench.approach, { speed: 0.8, clip: 'WalkSlow', approach: true });
      b.walk({ x: 11.6, z: -5 }, { speed: 0.8, clip: 'WalkSlow' }).walk(DOOR.D_G_wait, { speed: 0.8, clip: 'WalkSlow' });
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-05': {
      // something low crawls along the foot of the tool shelves
      const b = new Builder({ x: -12, z: -0.3 });
      b.walk({ x: -8.6, z: -0.3 }, { speed: 0.8, clip: 'Crawl' });
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-06': {
      // a very brief glimpse at the far end of the restroom, where the mirrors are
      const b = new Builder({ x: -10, z: -6.5 });
      b.act('Stand', 1, Math.PI / 2);
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-07': {
      // the last passenger walks slowly to the platform edge, and fades as the train sound comes in
      const b = new Builder({ x: 15.6, z: -3 });
      b.walk({ x: 16.8, z: -4.5 }, { speed: 0.45, clip: 'WalkSlow' }).walk({ x: 18.8, z: -4.5 }, { speed: 0.45, clip: 'WalkSlow' });
      b.act('Fade', 1, Math.PI / 2, true, 3000);
      plan = finish(eventId, ch, b, dur);
      break;
    }
    case 'GE-08': {
      // a faceless figure in front of the sealed door to the exit gate, turning its head slowly
      const b = new Builder({ x: 17, z: -10.8 });
      b.act('Stare', 1, 0);
      plan = finish(eventId, ch, b, dur);
      break;
    }
    default:
      return null;
  }
  const f = ghostFades(profile, plan.totalMs);
  return { ...plan, fadeInMs: f.inMs, fadeOutMs: f.outMs };
}
