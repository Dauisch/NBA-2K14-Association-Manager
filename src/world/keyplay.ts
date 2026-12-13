// Entscheidende Szene eines eigenen Spiels: wird nach dem Spiel aus den Ballbesitz-Ereignissen gewählt und
// als kleiner Datensatz am Spiel gespeichert, damit sie als 2D-Wiederholung abgespielt werden kann.
import type { GameResult, VizEvent } from '../engine/sim';

export interface KeyPlay {
  ev: Omit<VizEvent, 'on' | 'sys' | 'def'>;
  on: [string[], string[]]; sys: string; def: string;
  /** Spielstand nach der Szene (Heim, Gast) */
  after: [number, number];
  /** Überschrift, z. B. „Der Siegtreffer" */
  label: string;
}

const clockTxt = (q: number, t: number) => `${q <= 4 ? `Q${q}` : `OT${q - 4}`} ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
export const keyClock = (k: KeyPlay) => clockTxt(k.ev.q, k.ev.t);

/** Wählt die entscheidende Szene: der letzte Führungswechsel, den der Sieger nicht mehr hergab (in engen Spielen),
 *  sonst die spektakulärste Aktion des Siegers im letzten Viertel (Dunk, Dreier, Block). */
export function pickKeyPlay(res: GameResult): KeyPlay | undefined {
  const viz = res.viz; if (!viz || !viz.length) return;
  const win: 0 | 1 = res.score[0] > res.score[1] ? 0 : 1;
  const sc: [number, number] = [0, 0];
  const after: [number, number][] = [];
  let lastTake = -1;
  viz.forEach((e, i) => {
    const before = sc[win] - sc[1 - win];
    sc[e.side] += e.pts;
    after.push([sc[0], sc[1]]);
    const now = sc[win] - sc[1 - win];
    if (before <= 0 && now > 0) lastTake = i; // letzter Führungswechsel zum Sieger: danach führt er bis zum Schluss
  });
  const margin = Math.abs(res.score[0] - res.score[1]);
  let i = -1, label = '';
  if (lastTake >= 0 && margin <= 10 && viz[lastTake].q >= 4 && viz[lastTake].shooter && !viz[lastTake].tov) {
    i = lastTake;
    const e = viz[i]; const late = e.q >= 4 && e.t <= 120;
    label = e.q > 4 ? 'Die Entscheidung in der Verlängerung' : late ? (e.t <= 10 ? 'Der Siegtreffer in letzter Sekunde' : 'Der Siegtreffer in der Crunchtime') : 'Die Führung, die hielt';
  }
  if (i < 0) {
    // Spektakel: Sieger, spätes Spiel, gewichtet nach Art der Aktion
    let best = -1e9;
    viz.forEach((e, j) => {
      if (e.side !== win || !e.shooter || e.tov) return;
      const lateK = e.q >= 4 ? 6 + (e.t < 180 ? 2 : 0) : e.q === 3 ? 3 : e.q === 2 ? 1 : 0; // späte Szenen zählen deutlich mehr (sonst gewinnt ein And-one aus dem 1. Viertel)
      const gap = Math.abs(after[j][0] - after[j][1]); // Abstand nach der Aktion
      const close = gap <= 6 ? 3 : gap <= 12 ? 1 : 0;
      let v = e.pts * 1.5 + lateK + close + (e.zone === 'rim' && e.made ? 2 : 0) + (e.ft && e.made ? 1 : 0) + (e.blocker ? -9 : 0) + (e.made ? 0 : -20);
      if (e.on && e.on[win].length < 5) v -= 5;
      if (v > best) { best = v; i = j; }
    });
    const e = i >= 0 ? viz[i] : undefined;
    label = !e ? '' : e.zone === 'c3' || e.zone === 'ab3' ? 'Der Dreier des Spiels' : e.zone === 'rim' ? 'Die Aktion des Spiels' : 'Der Wurf des Spiels';
  }
  if (i < 0) return;
  const e = viz[i];
  if (!e.on) return;
  const { on, sys, def, ...ev } = e;
  return { ev, on, sys: sys ?? 'balanced', def: def ?? 'man', after: after[i], label };
}
