import { describe, it, expect, vi } from 'vitest';
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => undefined, del: async () => undefined }));
import { newGame } from '../src/world/create';
import { packState, unpackState } from '../src/ui/store';

describe('Speichern', () => {
  it('komprimiert den Spielstand verlustfrei und liest alte Stände weiter', async () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'Test', seed: 3 });
    const packed = await packState(s) as { v: number; gz: ArrayBuffer };
    expect(packed.v).toBe(2);
    expect(packed.gz.byteLength).toBeLessThan(JSON.stringify(s).length / 3);
    expect(JSON.stringify(await unpackState(packed))).toBe(JSON.stringify(s));
    expect(await unpackState(s)).toBe(s); // altes Format: rohes Objekt
  });
});

import { clockAt, whistleAt, plan } from '../src/ui/play-anim';
import type { VizEvent } from '../src/engine/sim';
describe('Live-Spiel Uhren', () => {
  const from = { side: 1, holder: 'x', hSide: 1, off: [], def: [], ball: [0, 0] } as never;
  it('Wurfuhr springt nach Foul ohne Freiwürfe auf 14 und die Uhr steht beim Pfiff', () => {
    const ev = { side: 0, act: 'pnr', q: 2, t: 400, dur: 18, shooter: 'a', zone: 'mid', made: true, pts: 2, pf: { by: 'd', on: 'a', kind: 'reach', fts: 0, tf: 2 } } as unknown as VizEvent;
    const P = plan(ev, from);
    expect(P.p).toBeGreaterThan(P.b);
    const before = clockAt(ev, from, P.b - 0.001), during = clockAt(ev, from, (P.b + P.p) / 2), after = clockAt(ev, from, P.p + 0.001);
    expect(during.el).toBeCloseTo(before.el, 1); // Uhr steht
    expect(before.shot).toBeLessThan(14);
    expect(after.shot).toBe(14);
    expect(clockAt(ev, from, P.c).el).toBeCloseTo(18, 5);
    expect(whistleAt(ev, from)[0]).toBeCloseTo(P.b, 5); // Pfiff beim Foul, nicht erst am Ende
  });
  it('Pfiff beim Wurffoul kommt mit dem Wurf', () => {
    const ev = { side: 0, act: 'iso', q: 1, t: 300, dur: 12, shooter: 'a', zone: 'rim', made: false, ft: true, pts: 2 } as unknown as VizEvent;
    const w = whistleAt(ev, from); expect(w.length).toBe(1); expect(w[0]).toBeLessThan(1); expect(w[0]).toBeGreaterThan(plan(ev, from).p);
  });
});
