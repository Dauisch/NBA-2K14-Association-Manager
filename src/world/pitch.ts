// Pitch-Gespräch in der Free Agency: Du betonst zwei Argumente. Treffen sie, was dem Spieler wichtig ist,
// und kann dein Klub sie auch liefern, sinkt seine Forderung; ein schwacher Pitch kostet etwas.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, leagueTeams } from './state';
import { teamStrength } from './create';
import { staffRating, knowledge } from './scouting';
import { facilities } from './facilities';
import { addMessage } from './season';

export type PitchKey = 'win' | 'role' | 'dev' | 'city';
export const PITCH: Record<PitchKey, { icon: string; label: string }> = {
  win: { icon: '🏆', label: 'Titelchancen' },
  role: { icon: '⭐', label: 'Rolle & Spielzeit' },
  dev: { icon: '📈', label: 'Entwicklung' },
  city: { icon: '🏙️', label: 'Stadt & Bühne' },
};

/** Was dem Spieler wichtig ist (0–1, Summe ≈ 1). */
export function priorities(s: GameState, p: Player): Record<PitchKey, number> {
  const h = p.hidden, age = s.season - p.born;
  const raw: Record<PitchKey, number> = {
    win: h.ambition / 100 * (age >= 28 ? 1.4 : 1),
    role: h.ego / 100 * (age <= 30 ? 1.2 : 0.8),
    dev: age <= 24 ? h.coachability / 100 * 1.3 : 0.1,
    city: (h.ego + (100 - h.loyalty)) / 200 * 0.8,
  };
  const sum = Object.values(raw).reduce((a, x) => a + x, 0);
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v / sum])) as Record<PitchKey, number>;
}

/** Wie glaubwürdig dein Klub das Argument liefern kann (0–1). */
export function strengths(s: GameState, p: Player): Record<PitchKey, number> {
  const me = s.teams[s.userTeamId];
  const all = leagueTeams(s, me.leagueId).map(t => teamStrength(s, t.id)).sort((a, b) => b - a);
  const rank = all.indexOf(teamStrength(s, me.id));
  const mine = teamPlayers(s, me.id).filter(x => !x.youth).sort((a, b) => b.ovr - a.ovr);
  const slot = mine.filter(x => x.ovr > p.ovr).length; // wäre Nr. slot+1
  const fac = facilities(me).training;
  return {
    win: 1 - rank / Math.max(1, all.length - 1),
    role: slot <= 1 ? 1 : slot <= 4 ? 0.75 : slot <= 8 ? 0.4 : 0.1,
    dev: Math.min(1, (staffRating(s, 'dev') / 100) * 0.7 + fac / 5 * 0.3),
    city: me.market / 5,
  };
}

export const pitchDone = (s: GameState, p: Player) => p.pitch?.season === s.season && p.pitch.team === s.userTeamId;
/** Faktor auf die Forderung an dein Team (1 = kein Gespräch). */
export const pitchFactor = (s: GameState, p: Player) => pitchDone(s, p) ? p.pitch!.f : 1;

/** Hinweis des Scouts, was ihm wichtig ist (nur mit genug Wissen über den Spieler). */
export function pitchHint(s: GameState, p: Player): string {
  if (knowledge(s, p) < 45) return 'Dein Scout weiß zu wenig über ihn, um zu sagen, was ihm wichtig ist.';
  const pr = priorities(s, p);
  const top = (Object.keys(pr) as PitchKey[]).sort((a, b) => pr[b] - pr[a])[0];
  return `Dein Scout meint: Am wichtigsten ist ihm wohl ${PITCH[top].label}.`;
}

export function doPitch(s: GameState, p: Player, keys: PitchKey[]): string {
  if (pitchDone(s, p)) return 'Mit ihm hast du diese Saison schon gesprochen';
  if (keys.length !== 2) return 'Wähle genau zwei Argumente';
  const pr = priorities(s, p), st = strengths(s, p);
  // Treffer: Wichtigkeit × Glaubwürdigkeit; 0,35 ist ein durchschnittlicher Pitch
  const score = keys.reduce((a, k) => a + pr[k] * (st[k] * 2 - 0.4), 0);
  const f = Math.round(Math.max(0.92, Math.min(1.05, 1 - (score - 0.35) * 0.2)) * 1000) / 1000;
  p.pitch = { season: s.season, team: s.userTeamId, f };
  const good = keys.filter(k => pr[k] >= 0.28 && st[k] >= 0.55), weak = keys.filter(k => st[k] < 0.35);
  const text = f <= 0.96 ? `${p.lastName} ist beeindruckt${good.length ? ` (${good.map(k => PITCH[k].label).join(', ')})` : ''}. Er kommt dir beim Gehalt entgegen.`
    : f >= 1.01 ? `Das Gespräch lief schlecht${weak.length ? `: ${weak.map(k => PITCH[k].label).join(' und ')} nimmt er euch nicht ab` : ''}. Er will jetzt etwas mehr.`
      : `${p.lastName} hört höflich zu, mehr aber nicht.`;
  addMessage(s, { from: 'Free Agency', subject: `Gespräch mit ${p.firstName} ${p.lastName}`, kind: 'transfer', playerId: p.id, body: `${text}\nForderung an euch: ${f < 1 ? '−' : f > 1 ? '+' : '±'}${Math.abs(Math.round((f - 1) * 100))} %.` });
  return text;
}
