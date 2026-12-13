// Transaktions-Chronik deines Klubs: Verpflichtungen, Trades, Verlängerungen, Entlassungen, Draft, Leihen.
import type { GameState } from './state';

export interface Tx { season: number; day: number; icon: string; text: string; pid?: string }
const MAX = 400;

export function logTx(s: GameState, icon: string, text: string, pid?: string) {
  (s.txlog ??= []).unshift({ season: s.season, day: s.day, icon, text, pid });
  if (s.txlog.length > MAX) s.txlog.length = MAX;
}
