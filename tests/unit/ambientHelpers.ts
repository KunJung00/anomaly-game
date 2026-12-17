import { createRng } from '../../src/core/Random';
import { EventScheduler } from '../../src/ambient/EventScheduler';
import { NO_HINTS } from '../../src/ambient/AmbientTypes';
import type { AmbientEvent, AmbientLevel, AnomalyHints } from '../../src/ambient/AmbientTypes';

const ADJ: Record<string, string[]> = { A: ['B'], B: ['A', 'C', 'D', 'E', 'F'], C: ['B'], D: ['B', 'G'], E: ['B'], F: ['B'], G: ['D', 'H'], H: ['G'] };
const TO_H: Record<string, string> = { A: 'B', B: 'D', C: 'B', D: 'G', E: 'B', F: 'B', G: 'H' };

export interface Fired {
  event: AmbientEvent;
  round: number;
  roundSec: number;
  gameMs: number;
  /** Where the (single) player was. */
  playerArea: string;
}

/** One player random-walks the door graph (6-30 s per area), then goes to the Exit Gate after about `roundSeconds`. */
export function playSession(seed: number, level: AmbientLevel, roundSeconds: number, rounds = 8, hints: AnomalyHints = NO_HINTS): Fired[] {
  const sch = new EventScheduler({ seed: seed * 7919 + 1, level, leadMs: 0 });
  const walk = createRng(seed ^ 0x1234567);
  const fired: Fired[] = [];
  let now = 0;
  for (let round = 1; round <= rounds; round++) {
    sch.startRound(round, now);
    let area = 'A';
    let since = 0;
    let dwell = 6 + walk.next() * 24;
    const target = roundSeconds * (0.6 + 0.8 * walk.next());
    let sec = 0;
    for (;;) {
      sec++;
      since++;
      now += 1000;
      if (area === 'H') break;
      if (since >= dwell) {
        since = 0;
        dwell = 6 + walk.next() * 24;
        area = sec >= target ? TO_H[area] : ADJ[area][Math.floor(walk.next() * ADJ[area].length)];
        if (area === 'H') {
          // Decision window: the scheduler must stay quiet.
          for (const e of sch.tick(now, { exploring: true, players: [{ id: 'p1', areaId: 'H', decided: false }], hints })) fired.push({ event: e, round, roundSec: sec, gameMs: sch.gameTimeMs, playerArea: 'H' });
          break;
        }
      }
      for (const e of sch.tick(now, { exploring: true, players: [{ id: 'p1', areaId: area, decided: false }], hints })) {
        fired.push({ event: e, round, roundSec: sec, gameMs: sch.gameTimeMs, playerArea: area });
      }
      if (sec > 3000) break;
    }
    sch.endRound();
  }
  return fired;
}
