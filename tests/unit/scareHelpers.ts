import { createRng } from '../../src/core/Random';
import { ScareScheduler } from '../../src/jumpscare/ScareScheduler';
import type { ScareEvent, ScareLevel, ScareTier } from '../../src/jumpscare/ScareTypes';

const ADJ: Record<string, string[]> = { A: ['B'], B: ['A', 'C', 'D', 'E', 'F'], C: ['B'], D: ['B', 'G'], E: ['B'], F: ['B'], G: ['D', 'H'], H: ['G'] };
const TO_H: Record<string, string> = { A: 'B', B: 'D', C: 'B', D: 'G', E: 'B', F: 'B', G: 'H' };

export interface Fired {
  event: ScareEvent;
  /** Area of the player when it fired and seconds into the round. */
  area: string;
  roundSec: number;
  gameMs: number;
  round: number;
}

export interface SessionResult {
  fired: Fired[];
  rounds: number;
}

/**
 * A simple player model for tests: random walk over the real door graph (6-30 s per area), then to the Exit Gate
 * after about `roundSeconds`. Ticks the scheduler once per second like the real game.
 */
export function playSession(seed: number, level: ScareLevel, roundSeconds: number, rounds = 8, maxTier: ScareTier = 3): SessionResult {
  const sch = new ScareScheduler({ seed: seed * 7919 + 1, level, maxTier, leadMs: 0 });
  const walk = createRng(seed ^ 0x1234567);
  const fired: Fired[] = [];
  let now = 0;
  for (let round = 1; round <= rounds; round++) {
    let area = 'A';
    let sinceMove = 0;
    let dwell = 6 + walk.next() * 24;
    const target = roundSeconds * (0.6 + 0.8 * walk.next());
    let sec = 0;
    for (;;) {
      sec++;
      sinceMove++;
      now += 1000;
      if (area === 'H' && sinceMove >= 5 && sec >= target) break;
      if (sinceMove >= dwell) {
        sinceMove = 0;
        dwell = 6 + walk.next() * 24;
        const options = ADJ[area] as string[];
        area = sec >= target ? (TO_H[area] ?? area) : (options[Math.floor(walk.next() * options.length)] as string);
        if (sec >= target) dwell = 6;
      }
      const e = sch.tick({ exploring: true, roundNumber: round, players: [{ id: 'me', areaId: area, x: 0, z: 0, decided: false, recentDecisionInput: false }] }, now);
      if (e) fired.push({ event: e, area, roundSec: sch.gameTimeMs / 1000, gameMs: sch.gameTimeMs, round });
      if (sec > 5000) throw new Error('round did not end');
    }
    // feedback screen: not exploring
    now += 3000;
    sch.tick({ exploring: false, roundNumber: round, players: [] }, now);
  }
  return { fired, rounds };
}
