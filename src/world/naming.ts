// Namensrechte an der Halle: In der Offseason und Saisonvorbereitung kannst du den Hallennamen an einen (fiktiven) Sponsor verkaufen.
// Mehr Geld pro Jahr bei kürzerer Laufzeit; traditionsbewusste Fans sind beim ersten Verkauf verstimmt.
import type { Team } from '../engine/types';
import type { GameState } from './state';
import { fmtMoney } from './state';
import { Rng } from '../engine/rng';
import { addMessage } from './season';
import { logTx } from './txlog';

export interface NamingOffer { sponsor: string; perYear: number; years: number }

const SPONSORS = ['Nordlicht Energie', 'Brightwave Telekom', 'Alpenquell', 'Kranich Versicherung', 'Silberpfeil Mobility', 'Hafenbank', 'Lumen Solar', 'Falkenstein Brauerei', 'Vireo Tech', 'Atlas Logistik', 'Sternwerk', 'Blauwal Reisen'];

export function namingOpen(s: GameState): boolean {
  return s.phase === 'offseason' || s.phase === 'preseason';
}

export function namingOffers(s: GameState): NamingOffer[] {
  const t = s.teams[s.userTeamId];
  if (t.naming && t.naming.until >= s.season + (s.phase === 'offseason' ? 1 : 0)) return [];
  const rng = new Rng(s.seed + s.season * 101 + 7);
  const pool = rng.shuffle([...SPONSORS]);
  const base = t.finances.budget * (0.025 + t.market * 0.006) * (0.8 + t.prestige / 250);
  return [[3, 1.12], [5, 1], [7, 0.9]].map(([years, f], i) => ({ sponsor: pool[i], years, perYear: Math.round(base * f * rng.range(0.92, 1.08) / 10000) * 10000 }));
}

export function acceptNaming(s: GameState, o: NamingOffer): string {
  const t = s.teams[s.userTeamId];
  const first = !t.naming && !t.namingHistory;
  const start = s.phase === 'offseason' ? s.season + 1 : s.season;
  t.naming = { sponsor: o.sponsor, perYear: o.perYear, until: start + o.years - 1, orig: t.naming?.orig ?? t.arena };
  t.namingHistory = true;
  t.arena = `${o.sponsor} Arena`;
  if (first) t.fanMood = Math.max(5, t.fanMood - 6);
  const cur = s.leagues[t.leagueId].currency;
  logTx(s, '🏟️', `Namensrechte an ${o.sponsor}: ${fmtMoney(o.perYear, cur)} pro Jahr für ${o.years} Jahre`);
  addMessage(s, { from: 'Marketing', subject: `Die Halle heißt jetzt ${t.arena}`, kind: 'info', body: `${o.sponsor} zahlt ${fmtMoney(o.perYear, cur)} pro Saison bis ${t.naming.until - 1}/${String(t.naming.until).slice(2)}.${first ? ' Einige Traditionsfans sind verstimmt (Fanstimmung −6).' : ''}` });
  return `Deal mit ${o.sponsor} unterschrieben.`;
}

/** Monatsanteil der Namensrechte (in monthlyFinances). */
export function namingMonth(t: Team, months: number): number {
  return t.naming ? t.naming.perYear * months / 12 : 0;
}

/** Zum Saisonwechsel: abgelaufene Deals beenden, alter Hallenname kommt zurück. */
export function namingExpiry(s: GameState) {
  for (const t of Object.values(s.teams)) {
    if (!t.naming || t.naming.until > s.season) continue;
    const old = t.naming;
    t.arena = old.orig; t.naming = undefined;
    if (t.id === s.userTeamId) addMessage(s, { from: 'Marketing', subject: 'Namensrechte ausgelaufen', kind: 'info', body: `Der Vertrag mit ${old.sponsor} ist ausgelaufen, die Halle heißt wieder ${old.orig}. In der Saisonvorbereitung kannst du die Namensrechte neu vergeben (Finanzen).` });
  }
}
