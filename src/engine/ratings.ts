import type { Player, Pos, Ratings, RatingKey } from './types';
import { POSITIONS } from './types';

// Positionsgewichte aus Development/05 (Summe je Position = 100).
const W: Partial<Record<RatingKey, [number, number, number, number, number]>> = {
  three: [10, 16, 9, 5, 2], mid: [5, 10, 6, 4, 2], close: [5, 7, 8, 8, 8], dunk: [0, 2, 4, 4, 6],
  post: [0, 0, 2, 6, 8], ft: [3, 3, 2, 2, 2], handle: [14, 8, 5, 2, 1], pass: [12, 5, 5, 4, 3],
  vision: [9, 4, 4, 3, 2], perD: [8, 10, 9, 4, 1], intD: [0, 0, 3, 9, 11], steal: [4, 4, 4, 2, 1],
  block: [0, 1, 3, 7, 10], oreb: [0, 1, 3, 6, 8], dreb: [1, 2, 5, 9, 10], speed: [7, 6, 5, 3, 2],
  agility: [6, 5, 4, 3, 2], strength: [1, 2, 4, 8, 10], vertical: [2, 3, 4, 3, 3], stamina: [3, 3, 3, 3, 3],
  iq: [10, 8, 8, 5, 5],
};
const IDEAL_H: Record<Pos, number> = { PG: 188, SG: 196, SF: 201, PF: 206, C: 211 };

export function posRating(r: Ratings, heightCm: number, pos: Pos): number {
  const i = POSITIONS.indexOf(pos);
  let sum = 0;
  for (const k in W) sum += (W[k as RatingKey]![i] * r[k as RatingKey]);
  let v = sum / 100;
  const diff = heightCm - IDEAL_H[pos];
  if (diff < 0) v += Math.max(-8, diff / 2.5);
  else v += Math.min(1.5, (diff / 2.5) * 0.3) - Math.max(0, diff - 5) * (pos === 'C' ? 0 : pos === 'PF' ? 0.2 : 0.4);
  // Spreizung: Durchschnittswerte -> OVR-Skala etwas aufziehen, damit Stars hervorstechen
  return Math.round(Math.max(1, Math.min(99, v)));
}

export function allPosRatings(p: Pick<Player, 'ratings' | 'heightCm'>): Record<Pos, number> {
  const o = {} as Record<Pos, number>;
  for (const pos of POSITIONS) o[pos] = posRating(p.ratings, p.heightCm, pos);
  return o;
}

export function bestPos(p: Pick<Player, 'ratings' | 'heightCm'>): { pos: Pos; ovr: number } {
  const all = allPosRatings(p);
  let pos: Pos = 'PG';
  for (const k of POSITIONS) if (all[k] > all[pos]) pos = k;
  return { pos, ovr: all[pos] };
}

/** Hauptposition mit Hysterese: bisherige Position bleibt, solange sie höchstens 2 Punkte schlechter ist. */
export function refreshPlayer(p: Player) {
  const b = bestPos(p);
  const cur = p.pos ? posRating(p.ratings, p.heightCm, p.pos) : -99;
  if (cur >= b.ovr - 2 || (p.real && p.pos)) { p.ovr = cur; return; } // echte Spieler behalten ihre Position
  p.pos = b.pos; p.ovr = b.ovr;
}

/** Tagesrating = OVR ± Moral ± Form ± Fitness ± Verletzung (Development/15). */
export function dayRating(p: Player): number {
  const moral = p.morale >= 80 ? 2 : p.morale >= 60 ? 1 : p.morale >= 40 ? 0 : p.morale >= 20 ? -2 : -3;
  const form = Math.round(p.form);
  const fit = p.fitness >= 90 ? 0 : -Math.min(6, Math.round((90 - p.fitness) / 5));
  const inj = p.injury && p.injury.daysOut <= 0 ? -3 : 0;
  return Math.max(1, Math.min(99, p.ovr + moral + form + fit + inj + (p.cy ?? 0)));
}

/** Multiplikator (≈0.9–1.05) auf alle Attribute im Spiel. */
export function dayFactor(p: Player): number {
  return dayRating(p) / Math.max(1, p.ovr);
}

export function age(p: Player, season: number) { return season - p.born; }

export type Archetype =
  | 'Floor General' | 'Scoring Guard' | '3&D Wing' | 'Slasher' | 'Point Forward' | 'Stretch Four'
  | 'Rim Runner' | 'Post Scorer' | 'Rim Protector' | 'Two-Way Star' | 'Allrounder';

export function archetype(p: Player): Archetype {
  const r = p.ratings;
  const off = (r.three + r.mid + r.close + r.handle) / 4, def = (r.perD + r.intD + r.steal + r.block) / 4;
  if (p.ovr >= 82 && off >= 84 && def >= 84 && Math.abs(off - def) <= 8) return 'Two-Way Star'; // nur echte Zwei-Wege-Spieler, sonst ordnet der Typ den Spielstil ein
  if (p.pos === 'PG' || p.pos === 'SG') {
    if (r.pass + r.vision > r.three + r.mid + 8) return 'Floor General';
    if (r.three >= 70 && r.perD >= 68 && r.handle < 70) return '3&D Wing';
    if (r.close + r.dunk + r.speedBall > r.three + r.mid + r.handle) return 'Slasher';
    return 'Scoring Guard';
  }
  if (p.pos === 'SF') {
    if (r.pass >= 70 && r.handle >= 65) return 'Point Forward';
    if (r.three >= 68 && r.perD >= 65) return '3&D Wing';
    if (r.close + r.dunk > r.three + r.mid + 10) return 'Slasher';
    return 'Allrounder';
  }
  if (r.three >= 66) return 'Stretch Four';
  if (r.block >= 72 && r.intD >= 70) return 'Rim Protector';
  if (r.post >= 68) return 'Post Scorer';
  if (r.dunk >= 66) return 'Rim Runner';
  return 'Allrounder';
}

export function ratingColor(v: number): string {
  if (v >= 90) return 'var(--r90)';
  if (v >= 80) return 'var(--r80)';
  if (v >= 70) return 'var(--r70)';
  if (v >= 60) return 'var(--r60)';
  if (v >= 40) return 'var(--r40)';
  return 'var(--r1)';
}
