import type { Ruleset } from './types';

export interface Rules {
  id: Ruleset;
  quarterSec: number;
  otSec: number;
  shotClock: number;
  orebReset: number;
  foulOut: number;
  bonusFouls: number; // ab diesem Teamfoul im Viertel gibt es Freiwürfe
  timeouts: number;
  /** Ziel-Ballbesitze pro 48 min (NBA) bzw. 40 min (FIBA) bei Tempo 0 */
  basePossLen: number; // durchschnittliche Halbfeld-Dauer in Sekunden
}

export const RULES: Record<Ruleset, Rules> = {
  NBA: { id: 'NBA', quarterSec: 720, otSec: 300, shotClock: 24, orebReset: 14, foulOut: 6, bonusFouls: 5, timeouts: 7, basePossLen: 13.3 },
  FIBA: { id: 'FIBA', quarterSec: 600, otSec: 300, shotClock: 24, orebReset: 14, foulOut: 5, bonusFouls: 5, timeouts: 5, basePossLen: 14.2 },
};
