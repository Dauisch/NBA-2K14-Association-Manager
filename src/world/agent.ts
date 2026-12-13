// Verhandlung mit dem Spieleragenten (Development/09): Geduld, Gegenangebote, Laufzeitwunsch, Rollenversprechen.
import { clamp } from '../engine/rng';
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { fmtMoney } from './state';
import { rankInLeague } from './create';
import { NTC_FACTOR } from './notrade';

export type AgentType = 'greedy' | 'fair' | 'loyal';
export const AGENT_NAMES: Record<AgentType, string> = { greedy: 'Hart verhandelnder Agent', fair: 'Fairer Agent', loyal: 'Spielernaher Agent' };

function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
export function agentOf(p: Player): AgentType { const h = hash(p.id) % 10; return h < 3 ? 'greedy' : h < 8 ? 'fair' : 'loyal'; }

/** Wunsch-Laufzeit: Junge wollen kurz (nächster Vertrag wird größer), Ältere wollen Sicherheit. */
export function preferredYears(s: GameState, p: Player): number {
  const age = s.season - p.born;
  return age <= 24 ? 2 : age <= 28 ? 3 : age <= 31 ? 3 : 2;
}

export interface NegState { patience: number; blockedUntil: number; lastCounter?: number }
export function negState(s: GameState, p: Player): NegState {
  const n = (p.neg ??= { patience: 0, blockedUntil: -1 });
  if (n.patience <= 0 && s.day >= n.blockedUntil) { const a = agentOf(p); n.patience = a === 'greedy' ? 3 : a === 'fair' ? 4 : 5; n.lastCounter = undefined; }
  return n;
}

export interface NegResult { ok: boolean; reason: string; counter?: { salary: number; years: number }; patience: number }

/**
 * Bewertet ein Angebot. ask = Grundforderung (bereits mit Wechselbereitschaft/Loyalität verrechnet).
 * promiseStarter: Startplatz-Versprechen senkt die Forderung (wird später geprüft).
 */
export type ContractOption = 'player' | 'team' | undefined;
export const OPTION_FACTOR = { player: 0.94, team: 1.07 } as const;

/** Wie viel ist dem Spieler eine Playoff-Prämie wert? (Chance auf Playoffs × Ehrgeiz; harte Agenten wollen lieber Fixgehalt) */
export function bonusWeight(s: GameState, p: Player): number {
  const pPO = clamp(1.15 - rankInLeague(s, s.userTeamId) / Object.values(s.teams).filter(t => t.leagueId === s.teams[s.userTeamId].leagueId).length * 1.2, 0.1, 0.95);
  return pPO * (0.6 + p.hidden.ambition / 250) * (agentOf(p) === 'greedy' ? 0.8 : 1);
}

export function negotiate(s: GameState, p: Player, ask: number, salary: number, years: number, promiseStarter: boolean, cur: string, option?: ContractOption, bonus = 0, ntc = false): NegResult {
  const n = negState(s, p);
  if (s.day < n.blockedUntil) return { ok: false, reason: `Der Agent hat die Gespräche abgebrochen. Neuer Versuch ab ${Math.ceil(n.blockedUntil - s.day)} Tagen.`, patience: 0 };
  const a = agentOf(p);
  const pref = preferredYears(s, p);
  const premium = 0.04 * Math.abs(years - pref);
  let need = ask * (1 + premium) * (a === 'greedy' ? 1.04 : a === 'loyal' ? 0.97 : 1);
  if (promiseStarter) need *= p.hidden.ambition > 60 ? 0.92 : 0.95;
  if (option && years >= 2) need *= OPTION_FACTOR[option];
  if (ntc) need *= NTC_FACTOR;
  if (bonus > 0) salary += bonus * bonusWeight(s, p);
  if (salary >= need * 0.98) return { ok: true, reason: 'Einigung erzielt!', patience: n.patience };
  const ratio = salary / need;
  n.patience -= ratio < 0.8 ? 2 : 1;
  const counter = Math.round((need * (a === 'greedy' ? 1.02 : 1) - (bonus > 0 ? bonus * bonusWeight(s, p) : 0)) / 10000) * 10000;
  n.lastCounter = counter;
  if (n.patience <= 0) {
    n.blockedUntil = s.day + 14;
    p.morale = clamp(p.morale - 3, 0, 100);
    return { ok: false, reason: `${ratio < 0.8 ? 'Das Angebot empfindet der Agent als Beleidigung. ' : ''}Der Agent bricht die Gespräche ab (2 Wochen Pause).`, patience: 0 };
  }
  const yrsTxt = years !== pref ? ` Lieber wären ihm ${pref} Jahre.` : '';
  const tone = ratio < 0.8 ? 'Das ist weit weg von unserer Vorstellung.' : ratio < 0.92 ? 'Wir liegen noch auseinander.' : 'Wir sind nah dran.';
  return { ok: false, reason: `${tone} Für ${fmtMoney(counter, cur)} pro Saison unterschreibt er.${yrsTxt}`, counter: { salary: counter, years: pref }, patience: n.patience };
}
