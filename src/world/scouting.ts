import { facBonus } from './facilities';
import { teamName } from './state';
import type { Player } from '../engine/types';
import { RATING_NAMES } from '../engine/types';
import type { GameState } from './state';

function hash(str: string): number { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }

export function staffRating(s: GameState, role: 'scout' | 'dev' | 'medical' | 'assistant'): number {
  const c = Object.values(s.coaches).find(c => c.teamId === s.userTeamId && c.role === role);
  return c ? c.rating : 30;
}

/** Wie gut kennen wir den Spieler? 0–100 */
export function knowledge(s: GameState, p: Player): number {
  if (p.teamId === s.userTeamId || p.loan?.from === s.userTeamId) return Math.min(95, 55 + staffRating(s, 'dev') * 0.45);
  const rep = s.scouting.reports[p.id];
  const fac = facBonus(s.teams[s.userTeamId], 'scouting') * 4; // Rekrutierungszentrum: −6 … +10
  const base = (p.teamId && s.teams[p.teamId]?.leagueId === s.teams[s.userTeamId].leagueId ? 35 : 15) + fac;
  if (!rep) return base;
  return Math.min(95, Math.max(base, rep.accuracy + fac - Math.max(0, (s.day - rep.day) / 60)));
}

/** Potenzial-Spanne aus Sicht des Nutzers (stabil je Spieler). */
export function potRange(s: GameState, p: Player): [number, number] {
  const k = knowledge(s, p);
  const width = Math.round((100 - k) / 6) + 1;
  const off = Math.round((hash(p.id + s.season) - 0.5) * width);
  const c = p.hidden.potential + off;
  // Ältere Spieler entwickeln sich kaum noch: Spanne nach oben begrenzen (ab 28 wenig, ab 31 praktisch nichts)
  const age = s.season - p.born; const room = age >= 31 ? 1 : age >= 28 ? 4 : 99;
  const hi = Math.min(99, p.ovr + room, Math.max(p.ovr, c + Math.ceil(width / 2)));
  const lo = Math.min(hi, Math.max(p.ovr, c - Math.floor(width / 2)));
  return [lo, hi];
}

/** Geschätzter Attributwert (bei geringem Wissen ungenau). */
export function estAttr(s: GameState, p: Player, v: number, key: string): number {
  const k = knowledge(s, p);
  if (k >= 90) return Math.round(v);
  const err = (hash(p.id + key) - 0.5) * (100 - k) / 4;
  return Math.max(1, Math.min(99, Math.round(v + err)));
}

function finishReport(s: GameState, p: Player) {
  const acc = Math.min(95, 50 + staffRating(s, 'scout') * 0.45);
  s.scouting.reports[p.id] = { day: s.day, accuracy: acc, pot: potRange(s, p) };
}

export function scoutCapacity(s: GameState) { return 2 + Math.floor(staffRating(s, 'scout') / 25); }
export function scoutDays(s: GameState, p: Player) {
  const other = !p.teamId || s.teams[p.teamId].leagueId !== s.teams[s.userTeamId].leagueId;
  return Math.max(2, Math.round(9 - staffRating(s, 'scout') / 15 + (other ? 2 : 0)));
}
export function scoutQueue(s: GameState) { return (s.scouting.queue ??= []); }

/** Scout losschicken. In der Offseason (keine Spieltage) gibt es den Bericht sofort. Rückgabe: Hinweistext. */
export function scoutPlayer(s: GameState, p: Player): string {
  if (s.phase === 'offseason') { finishReport(s, p); return `Bericht über ${p.lastName} erstellt.`; }
  const q = scoutQueue(s);
  if (q.some(x => x.pid === p.id)) return `${p.lastName} wird bereits gescoutet.`;
  if (q.length >= scoutCapacity(s)) return `Alle Scouts sind unterwegs (${q.length}/${scoutCapacity(s)}). Ein besserer Chefscout schafft mehr.`;
  const d = scoutDays(s, p);
  q.push({ pid: p.id, due: s.day + d });
  return `Scout unterwegs: Bericht über ${p.lastName} in ${d} Tagen.`;
}

/** Täglich: fertige Berichte zustellen. */
export function processScouting(s: GameState, notify: (subject: string, body: string, pid: string) => void) {
  const q = scoutQueue(s);
  for (const x of q.filter(x => s.day >= x.due)) {
    const p = s.players[x.pid];
    if (!p) continue;
    finishReport(s, p);
    const keys = Object.keys(p.ratings) as (keyof Player['ratings'])[];
    const est = keys.map(k => ({ k, v: estAttr(s, p, p.ratings[k], k) })).sort((a, b) => b.v - a.v);
    const pr = potRange(s, p);
    notify(`Scouting-Bericht: ${p.firstName} ${p.lastName}`,
      `${p.pos}, ${s.season - p.born} Jahre, ${p.teamId ? `${teamName(s.teams[p.teamId])}` : 'vereinslos'}.\nPotenzial: ${pr[0]}–${pr[1]}.\nStärken: ${est.slice(0, 3).map(e => `${RATING_NAMES[e.k]} ${e.v}`).join(', ')}.\nSchwächen: ${est.slice(-3).map(e => `${RATING_NAMES[e.k]} ${e.v}`).join(', ')}.\n\n${pr[1] >= 85 ? 'Fazit: Ein mögliches Top-Talent!' : pr[1] >= 75 ? 'Fazit: Solider Spieler mit Luft nach oben.' : 'Fazit: Eher Rollenspieler.'}`, p.id);
  }
  s.scouting.queue = q.filter(x => s.day < x.due && s.players[x.pid]);
}
