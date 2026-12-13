// Reisestrapazen: weite Flüge, Zeitzonen und Back-to-Backs kosten etwas Form am Spieltag.
import type { Game, GameState } from './state';
import { distKm, tzDiff } from '../data/geo';

export interface TravelInfo { from: string; km: number; tz: number; b2b: boolean; rest: number; pen: number }

function lastGame(s: GameState, teamId: string, before: number): Game | undefined {
  let best: Game | undefined;
  for (const x of s.games) if (x.played && x.day < before && (x.home === teamId || x.away === teamId) && (!best || x.day > best.day)) best = x;
  return best;
}

/** Anreise eines Teams zu einem Spiel (Abzug auf die Tagesform, 0 bis 0,05). */
export function travelInfo(s: GameState, g: Game, teamId: string): TravelInfo {
  const t = s.teams[teamId];
  const venue = s.teams[g.home].city;
  const prev = lastGame(s, teamId, g.day);
  const last = prev ? s.teams[prev.home].city : t.city;
  const from = distKm(last, venue) === null ? t.city : last; // unbekannter Ort (Kurzstrecke im Inland): ab Heimat rechnen
  const rest = prev ? g.day - prev.day - 1 : 9;
  const km = distKm(from, venue) ?? 0, tz = tzDiff(from, venue);
  const b2b = rest === 0;
  const raw = km / 1000 * 0.006 + tz * 0.006;
  const pen = Math.min(0.05, raw * (b2b ? 1.5 : rest >= 2 ? 0.3 : 1));
  return { from, km, tz, b2b, rest, pen: Math.round(pen * 1000) / 1000 };
}
