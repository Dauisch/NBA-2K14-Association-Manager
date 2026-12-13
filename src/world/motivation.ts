// Vertragsjahr: ehrgeizige Spieler, deren Vertrag ausläuft, spielen um ihren nächsten Vertrag (+1 Tagesform).
import type { GameState } from './state';

export function contractYearTick(s: GameState) {
  for (const p of Object.values(s.players)) {
    const on = !!(p.teamId && p.contract && !p.youth && !p.twoWay && p.contract.expires <= s.season && s.season - p.born <= 33 && p.hidden.ambition >= 65);
    if (on) p.cy = 1; else if (p.cy) delete p.cy;
  }
}
