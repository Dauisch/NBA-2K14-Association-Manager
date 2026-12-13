import { NATIONAL_IDS } from '../data/national';
// Arena-Wirtschaft: Fanartikel (Trikots, Merchandise) und Catering mit eigenem Preis, Trikot-Bestseller.
import type { GameState } from './state';
import { teamPlayers } from './state';
import { clamp } from '../engine/rng';

type Team = GameState['teams'][string];
/** Preisstufen als Faktor auf den Standardpreis */
export const PRICE_STEPS = [0.7, 0.85, 1, 1.2, 1.5];
/** Standard-Trikotpreis (Annahme): NBA 120 $, EuroLeague 90 €, BBL 70 € */
export const JERSEY_PRICE: Record<string, number> = { NBA: 120, EL: 90, BBL: 70, ...Object.fromEntries(NATIONAL_IDS.map(id => [id, 65])) };
/** Standard-Ausgabe pro Zuschauer fürs Catering (Annahme): NBA 25 $, EuroLeague 12 €, BBL 9 € */
export const CATERING_SPEND: Record<string, number> = { NBA: 25, EL: 12, BBL: 9, ...Object.fromEntries(NATIONAL_IDS.map(id => [id, 8])) };

/** Star-Power: wie zugkräftig die drei besten Spieler sind (1 = Ligadurchschnitt) */
export function starPower(s: GameState, t: Team): number {
  const ps = teamPlayers(s, t.id).sort((a, b) => b.ovr - a.ovr).slice(0, 3);
  if (!ps.length) return 1;
  const v = ps.reduce((n, p, i) => n + Math.pow(Math.max(1, p.ovr - 55), 1.6) * [1, 0.6, 0.4][i], 0) / 2;
  const ref = t.leagueId === 'NBA' ? 160 : t.leagueId === 'EL' ? 115 : 75;
  return clamp(v / ref, 0.6, 1.7);
}

/**
 * Nachfrage-Modell für Fanartikel/Catering: lineare Nachfrage, Preisempfindlichkeit sinkt mit Fan-Stimmung und Stars.
 * Rückgabe: Absatz (1 = normal) und Umsatz-Faktor gegenüber Standardpreis bei normaler Nachfrage.
 */
export function priceDemand(ratio: number, fanMood: number, star: number, kind: 'merch' | 'catering') {
  const k = clamp((kind === 'merch' ? 1.15 : 1.3) - (fanMood - 50) / 250 - (kind === 'merch' ? (star - 1) * 0.45 : 0), 0.45, 1.8);
  const volume = clamp(1 - (ratio - 1) * k, 0.1, 1.4);
  return { volume, factor: ratio * volume, k };
}

/** Monatliche Fanartikel-Einnahmen (Anteil am Grundumsatz) inkl. Star-Power und Erfolg */
export function merchMonth(s: GameState, t: Team, base: number, mood: number, starMean = 1) {
  const star = starPower(s, t) / Math.max(0.5, starMean); // relativ zum Ligaschnitt, damit die Liga im Mittel gleich viel einnimmt
  const ratio = t.finances.merch ?? 1;
  const d = priceDemand(ratio, t.fanMood, star, 'merch');
  const revenue = base * 0.08 * mood * (0.75 + 0.25 * star) * d.factor;
  return { revenue, star, volume: d.volume, ratio };
}
/** attendance: Auslastung relativ zur normalen Nachfrage (1 = normal) */
export function cateringMonth(t: Team, base: number, attendance: number) {
  const ratio = t.finances.catering ?? 1;
  const d = priceDemand(ratio, t.fanMood, 1, 'catering');
  return { revenue: base * 0.05 * attendance * d.factor, ratio, volume: d.volume };
}

/** Verkaufte Trikots auf die Spieler verteilen (Beliebtheit nach Stärke, Rolle, Alter) */
export function sellJerseys(s: GameState, t: Team, merchRevenue: number) {
  const price = (JERSEY_PRICE[t.leagueId] ?? 90) * (t.finances.merch ?? 1);
  const units = Math.round(merchRevenue * 0.45 / price);
  const ps = teamPlayers(s, t.id);
  const w = ps.map(p => Math.pow(Math.max(1, p.ovr - 50), 2.2) * (s.season - p.born <= 23 ? 1.25 : 1) * (t.tactics.starters?.includes(p.id) ? 1.3 : 1));
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  const b = t.finances.breakdown!; const j = (b.jerseys ??= {});
  ps.forEach((p, i) => { j[p.id] = (j[p.id] ?? 0) + Math.round(units * w[i] / sum); });
}

/** Trikot-Bestseller der laufenden Saison */
export function jerseyTop(s: GameState, t: Team, n = 5) {
  const j = t.finances.breakdown?.jerseys ?? {};
  return Object.entries(j).filter(([id]) => s.players[id]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id, u]) => ({ p: s.players[id], units: u }));
}

/** Ligaweites Trikot-Ranking der laufenden Saison (alle Teams der Liga, inkl. Doppelstarter) */
export function leagueJerseyTop(s: GameState, lid: string, n = 10) {
  const out: { p: GameState['players'][string]; units: number; team: Team }[] = [];
  for (const t of Object.values(s.teams)) {
    if (t.leagueId !== lid && t.domestic !== lid) continue;
    for (const [id, u] of Object.entries(t.finances.breakdown?.jerseys ?? {})) { const p = s.players[id]; if (p && p.teamId === t.id) out.push({ p, units: u, team: t }); }
  }
  return out.sort((a, b) => b.units - a.units).slice(0, n);
}
