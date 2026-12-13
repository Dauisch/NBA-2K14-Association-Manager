import type { GameState } from './state';
import type { Player } from '../engine/types';
import { clamp } from '../engine/rng';
import { teamPlayers } from './state';

/**
 * Teamchemie 0–100 aus der Kader-Kontinuität: Anteil der Top-9, die schon
 * letzte Saison oder seit mindestens 10 Spielen dieser Saison im Team sind.
 */
export function teamChemistry(s: GameState, teamId: string): { chem: number; newcomers: string[] } {
  const first = s.season - s.history.length;
  const top = teamPlayers(s, teamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 9);
  if (!top.length) return { chem: 75, newcomers: [] };
  const newcomers: string[] = [];
  let w = 0, tot = 0;
  top.forEach((p, i) => {
    const weight = i < 5 ? 1.4 : 1;
    tot += weight;
    const prev = p.stats.some(x => x.teamId === teamId && x.season === s.season - 1);
    const cur = p.stats.find(x => x.teamId === teamId && x.season === s.season && !x.playoffs);
    const elsewhere = p.stats.some(x => x.season === s.season && x.teamId !== teamId);
    const original = s.season === first && !elsewhere;
    const gp = cur?.s.gp ?? 0;
    const part = prev || original ? 1 : Math.min(1, gp / 15);
    w += weight * part;
    if (part < 1) newcomers.push(p.id);
  });
  const leader = top.some(p => p.ratings.teamwork >= 75) ? 4 : 0;
  const cap = captainOf(s, teamId);
  const capBonus = cap ? Math.max(-2, Math.min(5, (cap.ratings.leadership - 60) / 6)) : 0;
  const bonus = teamId === s.userTeamId && s.chemBonus && s.day <= s.chemBonus.until ? s.chemBonus.value : 0;
  const legend = Object.values(s.coaches).some(c => c.teamId === teamId && c.ex?.team === teamId) ? 3 : 0; // Klub-Legende im Staff
  return { chem: Math.round(Math.min(100, 45 + 50 * (w / tot) + leader + capBonus + bonus + legend)), newcomers };
}

/** Kapitän eines Teams: gewählt oder automatisch der Spieler mit der besten Führung unter den Top 9. */
export function captainOf(s: GameState, teamId: string): Player | null {
  const t = s.teams[teamId];
  const chosen = t.captain ? s.players[t.captain] : undefined;
  if (chosen && chosen.teamId === teamId) return chosen;
  const top = teamPlayers(s, teamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 9);
  return top.sort((a, b) => b.ratings.leadership - a.ratings.leadership)[0] ?? null;
}

/** Neuen Kapitän ernennen. Der Neue freut sich, ein abgesetzter Kapitän und eitle Stars weniger. */
export function setCaptain(s: GameState, teamId: string, pid: string): string {
  const t = s.teams[teamId];
  const p = s.players[pid];
  if (!p || p.teamId !== teamId) return '';
  const old = captainOf(s, teamId);
  if (old?.id === pid && t.captain === pid) return `${p.lastName} ist schon Kapitän.`;
  t.captain = pid;
  p.morale = clamp(p.morale + 6, 0, 100); p.mood = 'Stolz auf die Kapitänsbinde';
  const notes: string[] = [];
  if (old && old.id !== pid) { old.morale = clamp(old.morale - 4, 0, 100); old.mood = 'Hat die Kapitänsbinde verloren'; notes.push(`${old.lastName} ist enttäuscht`); }
  const stars = teamPlayers(s, teamId).filter(x => !x.youth && x.id !== pid).sort((a, b) => b.ovr - a.ovr).slice(0, 3).filter(x => x.hidden.ego >= 80);
  for (const x of stars) { x.morale = clamp(x.morale - 3, 0, 100); notes.push(`${x.lastName} hätte die Binde gern selbst`); }
  return `${p.firstName} ${p.lastName} ist neuer Kapitän.${notes.length ? ' ' + notes.join(', ') + '.' : ''}`;
}
