// Playoff-Serien: Siegchance über die restlichen Spiele (Heimrecht nach 2-2-1-1-1 bzw. 2-2-1).
import type { Series } from './state';

/** Spielort von Spiel n (0-basiert): true = Team a (besserer Seed) hat Heimrecht. */
export function homeA(bestOf: number, n: number): boolean {
  if (bestOf >= 7) return [true, true, false, false, true, false, true][n] ?? true;
  if (bestOf === 5) return [true, true, false, false, true][n] ?? true;
  if (bestOf === 3) return [true, false, true][n] ?? true;
  return true;
}

/** Wahrscheinlichkeit, dass Team a die Serie gewinnt. pHome/pAway = Siegchance von a zu Hause / auswärts. */
export function seriesOdds(sr: Pick<Series, 'bestOf' | 'winsA' | 'winsB'>, pHome: number, pAway: number): number {
  const need = Math.ceil(sr.bestOf / 2);
  const memo = new Map<string, number>();
  const f = (a: number, b: number): number => {
    if (a >= need) return 1; if (b >= need) return 0;
    const k = `${a}|${b}`; const m = memo.get(k); if (m !== undefined) return m;
    const p = homeA(sr.bestOf, a + b) ? pHome : pAway;
    const v = p * f(a + 1, b) + (1 - p) * f(a, b + 1);
    memo.set(k, v); return v;
  };
  return f(sr.winsA, sr.winsB);
}
