import { describe, expect, it } from 'vitest';
import { ScareDirector } from '../../src/jumpscare/ScareDirector';
import type { DirectorSettings, MultiContext } from '../../src/jumpscare/ScareDirector';
import type { ScareEvent, ScareProfile } from '../../src/jumpscare/ScareTypes';

class FakePresenter {
  starts: Array<{ event: ScareEvent; profile: ScareProfile; preview: boolean }> = [];
  cancels: number[] = [];
  busy = false;
  get active(): boolean {
    return this.busy;
  }
  start(event: ScareEvent, profile: ScareProfile, preview = false): boolean {
    if (this.busy) return false;
    this.starts.push({ event, profile, preview });
    return true;
  }
  update(): void {}
  cancel(fadeMs = 150): void {
    this.cancels.push(fadeMs);
    this.busy = false;
  }
}

function make(settings: Partial<DirectorSettings> = {}, over: Partial<{ audio: boolean; hidden: boolean; reduced: boolean | null }> = {}) {
  const presenter = new FakePresenter();
  const state = { jumpScares: 'normal', scareMaxIntensity: 'full', reduceFlashing: 'auto', ...settings } as DirectorSettings;
  const dir = new ScareDirector({
    presenter,
    settings: () => state,
    prefersReducedMotion: () => (over.reduced === undefined ? false : over.reduced),
    audioRunning: () => over.audio ?? true,
    hidden: () => over.hidden ?? false,
    makeSeed: () => 42,
  });
  return { dir, presenter, state };
}

const ctx = (over: Partial<MultiContext> = {}): MultiContext => ({ exploring: true, roundId: 3, myId: 'me', areaId: 'B', decided: false, ...over });
let id = 0;
const msg = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1, type: 'scare', roundId: 3, scareId: ++id, kind: 'SC201', tier: 2, variant: 1, seed: 5, roll: 0, scope: 'player', areaId: 'B', targetId: 'me', delayMs: 1500, ...over,
});

/** Deliver a message and advance the clock past its start time. */
function deliver(dir: ScareDirector, m: Record<string, unknown>, c: MultiContext = ctx(), waitSec = 2): boolean {
  const ok = dir.onServerScare(m, c);
  for (let i = 0; i < waitSec * 10; i++) dir.updateMulti(0.1, c);
  return ok;
}

describe('multiplayer client resolution', () => {
  it('shows a valid scare at its start time, in the right profile', () => {
    const { dir, presenter } = make();
    expect(dir.onServerScare(msg(), ctx())).toBe(true);
    for (let i = 0; i < 10; i++) dir.updateMulti(0.1, ctx());
    expect(presenter.starts.length).toBe(0); // 1.5 s lead time not over yet
    for (let i = 0; i < 10; i++) dir.updateMulti(0.1, ctx());
    expect(presenter.starts.length).toBe(1);
    expect(presenter.starts[0]?.profile).toBe('full');
    const r = make({ reduceFlashing: 'on' });
    deliver(r.dir, msg());
    expect(r.presenter.starts[0]?.profile).toBe('reduced');
  });

  it('drops invalid, duplicate, wrong-round and late messages, and a cancel clears the queue', () => {
    const { dir, presenter } = make();
    expect(dir.onServerScare({ nonsense: true }, ctx())).toBe(false);
    const m = msg();
    expect(dir.onServerScare(m, ctx())).toBe(true);
    expect(dir.onServerScare(m, ctx())).toBe(false);
    expect(dir.onServerScare(msg({ roundId: 2 }), ctx())).toBe(false);
    expect(dir.onServerScare(msg(), ctx({ exploring: false }))).toBe(false);
    dir.cancelAll(0);
    for (let i = 0; i < 40; i++) dir.updateMulti(0.1, ctx());
    expect(presenter.starts.length).toBe(0);
    // late: the clock jumps well past the start time
    const l = make();
    l.dir.onServerScare(msg(), ctx());
    l.dir.updateMulti(5, ctx());
    expect(l.presenter.starts.length).toBe(0);
  });

  it('skips silently in blocked situations: off, too strong, decided, area H, wrong area or target, no audio, hidden tab', () => {
    const cases: Array<[string, ReturnType<typeof make>, Record<string, unknown>, MultiContext]> = [
      ['off', make({ jumpScares: 'off' }), msg(), ctx()],
      ['subtle skips T2', make({ scareMaxIntensity: 'subtle' }), msg(), ctx()],
      ['standard skips T3', make({ scareMaxIntensity: 'standard' }), msg({ kind: 'SC301', tier: 3, variant: 0 }), ctx()],
      ['decided', make(), msg(), ctx({ decided: true })],
      ['in H', make(), msg(), ctx({ areaId: 'H' })],
      ['between areas', make(), msg(), ctx({ areaId: null })],
      ['other target', make(), msg({ targetId: 'someone' }), ctx()],
      ['other area (area scope)', make(), msg({ kind: 'SC202', tier: 2, scope: 'area', areaId: 'C' }), ctx()],
      ['no audio', make({}, { audio: false }), msg(), ctx()],
      ['hidden tab', make({}, { hidden: true }), msg(), ctx()],
    ];
    for (const [name, m, message, c] of cases) {
      deliver(m.dir, message, c);
      expect(m.presenter.starts.length, name).toBe(0);
    }
    // the same message shows when nothing blocks it
    const ok = make();
    deliver(ok.dir, msg({ kind: 'SC202', tier: 2, scope: 'area', areaId: 'B' }));
    expect(ok.presenter.starts.length).toBe(1);
  });

  it('a decision key press holds T2/T3 back for a moment', () => {
    const { dir, presenter } = make();
    dir.onServerScare(msg(), ctx());
    dir.noteDecisionKey();
    for (let i = 0; i < 25; i++) dir.updateMulti(0.1, ctx());
    expect(presenter.starts.length).toBe(0);
  });

  it('thins by the client level with a shared roll, and the sets are nested (low in normal in high)', () => {
    const shownBy = (level: 'low' | 'normal' | 'high'): Set<number> => {
      const { dir, presenter } = make({ jumpScares: level });
      const set = new Set<number>();
      let t = 0;
      for (let roll = 0; roll < 1000; roll += 25) {
        // a new round for every test message, so the per-round cap and spacing do not interfere
        const c = ctx({ roundId: 100 + roll });
        dir.onServerScare(msg({ roundId: 100 + roll, roll, kind: 'SC203', tier: 2, variant: 0 }), c);
        const before = presenter.starts.length;
        for (let i = 0; i < 70; i++) dir.updateMulti(0.1, c); // > 5 s: the spacing rule is not what is tested here
        t += 1;
        if (presenter.starts.length > before) set.add(roll);
      }
      return set;
    };
    const low = shownBy('low');
    const normal = shownBy('normal');
    const high = shownBy('high');
    expect([...low].every((r) => normal.has(r))).toBe(true);
    expect([...normal].every((r) => high.has(r))).toBe(true);
    expect(high.size).toBe(40);
    expect(normal.size).toBeGreaterThan(low.size);
    expect(high.size).toBeGreaterThan(normal.size);
    expect(normal.size / 40).toBeCloseTo(0.72, 1);
    expect(low.size / 40).toBeCloseTo(0.4, 1);
  });

  it('caps what one client shows per round (low 2) and keeps 5 s between scares', () => {
    const { dir, presenter } = make({ jumpScares: 'low' });
    const c = ctx();
    for (let k = 0; k < 4; k++) {
      dir.onServerScare(msg({ roll: 0, kind: 'SC203', tier: 2, variant: 0 }), c);
      for (let i = 0; i < 70; i++) dir.updateMulti(0.1, c);
    }
    expect(presenter.starts.length).toBe(2);
    // two scares in quick succession: the second is skipped by the spacing rule
    const q = make({ jumpScares: 'high' });
    q.dir.onServerScare(msg({ kind: 'SC203', tier: 2, variant: 0 }), c);
    q.dir.onServerScare(msg({ kind: 'SC203', tier: 2, variant: 1 }), c);
    for (let i = 0; i < 30; i++) q.dir.updateMulti(0.1, c);
    expect(q.presenter.starts.length).toBe(1);
  });

  it('a new round resets the caps and drops queued scares; leaving the exploring phase cancels the running one', () => {
    const { dir, presenter } = make();
    const c = ctx();
    dir.onServerScare(msg(), c);
    dir.updateMulti(0.1, ctx({ roundId: 4 }));
    for (let i = 0; i < 30; i++) dir.updateMulti(0.1, ctx({ roundId: 4 }));
    expect(presenter.starts.length).toBe(0);
    presenter.busy = true;
    dir.updateMulti(0.1, ctx({ roundId: 4, exploring: false }));
    expect(presenter.cancels).toContain(150);
  });

  it('preview plays a sample without a scheduler', () => {
    const { dir, presenter } = make({ reduceFlashing: 'on' });
    dir.preview();
    expect(presenter.starts[0]).toMatchObject({ preview: true, profile: 'reduced' });
  });
});

describe('singleplayer', () => {
  const sctx = (over = {}) => ({ exploring: true, roundNumber: 1, areaId: 'B', x: 0, z: 0, ...over });

  it('fires scares from the local scheduler, never when off, and a reset starts a fresh session', () => {
    const on = make({ jumpScares: 'high' });
    for (let i = 0; i < 1000; i++) {
      on.dir.updateSingle(0.1, sctx());
      on.presenter.busy = false;
    }
    expect(on.presenter.starts.length).toBeGreaterThan(0);
    expect(on.presenter.starts.every((s) => s.event.areaId === 'B')).toBe(true);
    const off = make({ jumpScares: 'off' });
    for (let i = 0; i < 3000; i++) off.dir.updateSingle(0.1, sctx());
    expect(off.presenter.starts.length).toBe(0);
    on.dir.resetSession();
    expect(on.presenter.cancels.length).toBeGreaterThan(0);
  });

  it('does nothing while a decision is being made (area H) or the round is not exploring', () => {
    for (const c of [sctx({ areaId: 'H' }), sctx({ exploring: false }), sctx({ areaId: null })]) {
      const { dir, presenter } = make({ jumpScares: 'high' });
      for (let i = 0; i < 4000; i++) dir.updateSingle(0.1, c);
      expect(presenter.starts.length).toBe(0);
    }
  });

  it('respects scareMaxIntensity by downgrading (subtle shows only T1)', () => {
    const { dir, presenter } = make({ jumpScares: 'high', scareMaxIntensity: 'subtle' });
    for (let i = 0; i < 6000; i++) {
      dir.updateSingle(0.1, sctx({ roundNumber: 1 + Math.floor(i / 1500) }));
      presenter.busy = false;
    }
    expect(presenter.starts.length).toBeGreaterThan(0);
    expect(presenter.starts.every((s) => s.event.tier === 1)).toBe(true);
  });
});
