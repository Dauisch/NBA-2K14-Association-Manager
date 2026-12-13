// Verhandlungs-Schwierigkeit (optional, Standard „Normal“ = bisheriges Verhalten).
import type { GameState } from './state';

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Leicht', normal: 'Normal', hard: 'Schwer' };
export const DIFF_DESC: Record<Difficulty, string> = {
  easy: 'KI-Klubs nehmen Trades schon bei fairem Wert an, Spieler verlangen etwa 8 % weniger Gehalt.',
  normal: 'Ausgewogen: Die KI will bei Trades etwas mehr Wert zurück, als sie abgibt.',
  hard: 'KI-Klubs verlangen deutlich mehr Gegenwert, Spieler fordern etwa 8 % mehr Gehalt.',
};
export const difficulty = (s: GameState): Difficulty => s.settings.difficulty ?? 'normal';
/** Faktor auf Gehaltsforderungen an dich */
export const askFactor = (s: GameState) => ({ easy: 0.92, normal: 1, hard: 1.08 })[difficulty(s)];
/** Ab diesem Wertverhältnis nimmt die KI einen Trade an */
export const tradeBar = (s: GameState) => ({ easy: 1.0, normal: 1.08, hard: 1.2 })[difficulty(s)];
