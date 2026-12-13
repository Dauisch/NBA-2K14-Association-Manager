// Live-Spiel übersteht ein Neuladen der Seite (z. B. iPad wirft den Tab aus dem Speicher):
// Die Engine ist mit festem Seed deterministisch, also reicht es, die Zahl der Schritte und
// alle Eingriffe (Wechsel, Taktik, Auszeiten …) mitzuschreiben und beim Laden nachzuspielen.
import type { SimController } from '../engine/sim';

const KEY = 'bm-live';
const MUT = ['setTactics', 'timeout', 'sub', 'manual', 'callPlay', 'clock', 'speech', 'huddle'] as const;
type Entry = [number, string, unknown[]];
interface Saved { save: string; game: string; steps: number; log: Entry[]; manual: boolean; quarter: boolean }

export interface Recorded { c: SimController; meta(m: { manual: boolean; quarter: boolean }): void }

function read(): Saved | null {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) as Saved : null; } catch { return null; }
}

/** Steuerung so verpacken, dass jeder Schritt und jeder Eingriff mitgeschrieben wird. */
export function recordable(c: SimController, save: string, game: string, init?: Saved): Recorded {
  const st: Saved = init ?? { save, game, steps: 0, log: [], manual: false, quarter: false };
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* voll: dann eben nicht */ } };
  const w = { ...c } as SimController;
  w.step = () => { st.steps++; const r = c.step(); write(); return r; };
  for (const m of MUT) {
    const orig = (c as unknown as Record<string, (...a: unknown[]) => unknown>)[m];
    (w as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => { st.log.push([st.steps, m, a]); const r = orig(...a); write(); return r; };
  }
  w.result = () => { if (!c.state().done) { st.log.push([st.steps, 'result', []]); write(); } return c.result(); };
  return { c: w, meta(m) { st.manual = m.manual; st.quarter = m.quarter; write(); } };
}

/** Gespeichertes Live-Spiel nachspielen (nur wenn Spielstand und Spiel passen). */
export function restoreLive(save: string, game: string, make: () => SimController): (Recorded & { manual: boolean; quarter: boolean }) | null {
  const sv = read();
  if (!sv || sv.save !== save || sv.game !== game || sv.steps <= 0) return null;
  const c = make();
  let n = 0;
  const to = (k: number) => { while (n < k && !c.state().done) { c.step(); n++; } };
  for (const [k, m, a] of sv.log) {
    to(k);
    if (m === 'result') { c.result(); continue; }
    (c as unknown as Record<string, (...x: unknown[]) => unknown>)[m]?.(...a);
  }
  to(sv.steps);
  return { ...recordable(c, save, game, { ...sv, steps: n }), manual: sv.manual, quarter: sv.quarter };
}

/** Offenes Live-Spiel aus einem früheren Seitenaufruf? */
export function savedLiveGame(save: string): string | null {
  const sv = read(); return sv && sv.save === save && sv.steps > 0 ? sv.game : null;
}
export function clearLive() { try { localStorage.removeItem(KEY); } catch { /* egal */ } }
