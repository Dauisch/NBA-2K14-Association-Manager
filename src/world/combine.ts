import { dec } from './format';
// NBA Draft Combine (Mitte Mai): Körpermaße und Athletik-Tests aller wichtigen Prospects werden öffentlich.
// Die Werte leiten sich aus den echten (versteckten) Ratings ab, mit etwas Tagesform.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { dayOfDate } from './state';
import { addMessage, addNews } from './season';
import { playerValue } from './manage';
const hashStr = (t: string) => { let x = 2166136261; for (const ch of t) x = Math.imul(x ^ ch.charCodeAt(0), 16777619) >>> 0; return x / 4294967296; };

export interface CombineRes { season: number; height: number; wing: number; reach: number; vert: number; sprint: number; lane: number; bench: number }

export const combineDay = (s: GameState) => dayOfDate(s, s.season, 5, 14);

function noise(p: Player, k: string) { return hashStr(p.id + k) - 0.5; } // −0,5 … 0,5, stabil je Spieler

export function combineResult(p: Player, season: number): CombineRes {
  const r = p.ratings;
  return {
    season,
    height: p.heightCm,
    wing: p.wingspanCm,
    reach: Math.round(p.heightCm * 1.32 + (p.wingspanCm - p.heightCm) * 0.5),
    vert: Math.round((58 + r.vertical * 0.42 + noise(p, 'v') * 8) * 10) / 10,          // max. Sprunghöhe in cm
    sprint: Math.round((3.62 - r.speed * 0.0062 + noise(p, 's') * 0.12) * 100) / 100,  // 3/4-Feld-Sprint in s
    lane: Math.round((12.6 - r.agility * 0.019 + noise(p, 'a') * 0.4) * 100) / 100,     // Lane Agility in s
    bench: Math.max(0, Math.round(r.strength * 0.24 - 4 + noise(p, 'b') * 5)),          // Wiederholungen 84 kg
  };
}

/** Am Combine-Tag: Ergebnisse für die 70 wertvollsten Prospects, Nachricht mit den Besten je Test. */
export function combineTick(s: GameState) {
  if (!s.leagues.NBA || s.day !== combineDay(s)) return;
  const pros = Object.values(s.players).filter(p => p.draftYear === s.season && !p.combine).sort((a, b) => playerValue(b, s.season) - playerValue(a, s.season)).slice(0, 70);
  if (!pros.length) return;
  for (const p of pros) p.combine = combineResult(p, s.season);
  const nm = (p: Player) => `${p.firstName} ${p.lastName}`;
  const best = (f: (c: CombineRes) => number, low = false) => [...pros].sort((a, b) => low ? f(a.combine!) - f(b.combine!) : f(b.combine!) - f(a.combine!))[0];
  const v = best(c => c.vert), sp = best(c => c.sprint, true), la = best(c => c.lane, true), w = best(c => c.wing - c.height);
  addNews(s, { league: 'NBA', icon: '📏', text: `Draft Combine: ${nm(v)} springt ${v.combine!.vert} cm hoch, ${nm(sp)} sprintet am schnellsten (${dec(sp.combine!.sprint, 2)} s).` });
  if (s.teams[s.userTeamId].leagueId === 'NBA') addMessage(s, { from: 'Scouting', subject: 'Ergebnisse des Draft Combine', kind: 'scout', action: { label: 'Zum Draft-Board', route: '#/scouting/draft' },
    body: `${pros.length} Prospects wurden gemessen und getestet. Die Werte stehen im Spielerprofil.\n\nBester Sprung: ${nm(v)} (${v.combine!.vert} cm)\nSchnellster Sprint: ${nm(sp)} (${dec(sp.combine!.sprint, 2)} s)\nBeste Lane Agility: ${nm(la)} (${dec(la.combine!.lane, 2)} s)\nLängste Arme im Verhältnis: ${nm(w)} (+${w.combine!.wing - w.combine!.height} cm Spannweite)\n\nAthletik ist nur ein Teil: Wurf, Spielverständnis und Charakter zeigt erst das Probetraining.` });
}

/** Rang eines Werts unter allen Combine-Teilnehmern dieses Jahres (1 = bester). */
export function combineRank(s: GameState, p: Player, key: keyof CombineRes, low = false): [number, number] {
  const all = Object.values(s.players).filter(x => x.combine && x.combine.season === p.combine?.season).map(x => x.combine![key] as number);
  const me = p.combine![key] as number;
  return [1 + all.filter(x => low ? x < me : x > me).length, all.length];
}
