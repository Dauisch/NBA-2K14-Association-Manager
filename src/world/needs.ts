import { dec } from './format';
import type { Pos } from '../engine/types';
import { POSITIONS } from '../engine/types';
import { posRating } from '../engine/ratings';
import { skills, type SkillKey } from '../engine/skills';
import type { GameState } from './state';
import { teamPlayers } from './state';

export interface Need { icon: string; text: string; weight: number; pos?: Pos; arch?: string }

/** Co-Trainer-Analyse: Wo ist der Kader dünn oder schwach? (sortiert, wichtigste zuerst) */
export function rosterNeeds(s: GameState, teamId = s.userTeamId): Need[] {
  const t = s.teams[teamId];
  const lg = s.leagues[t.leagueId];
  const ps = teamPlayers(s, teamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr);
  if (!ps.length) return [];
  const top8 = ps.slice(0, 8);
  const avgTop5 = ps.slice(0, 5).reduce((a, p) => a + p.ovr, 0) / Math.min(5, ps.length);
  const out: Need[] = [];
  const NAME: Record<Pos, string> = { PG: 'Point Guard', SG: 'Shooting Guard', SF: 'Small Forward', PF: 'Power Forward', C: 'Center' };
  let weakest: { pos: Pos; v: number } | null = null;
  for (const pos of POSITIONS) {
    const rated = ps.map(p => ({ p, v: posRating(p.ratings, p.heightCm, pos) })).sort((a, b) => b.v - a.v);
    const best = rated[0]?.v ?? 0;
    const natural = ps.filter(p => p.pos === pos).length;
    const gap = avgTop5 - best;
    if (!weakest || best < weakest.v) weakest = { pos, v: best };
    if (gap > 4) out.push({ icon: '🎯', text: `Kein starker ${NAME[pos]}: Der beste kommt nur auf ${Math.round(best)} (Startfünf im Schnitt ${Math.round(avgTop5)}).`, weight: gap, pos });
    else if (natural < 2) out.push({ icon: '👥', text: `Wenig Tiefe auf ${NAME[pos]}: nur ${natural} gelernte${natural === 1 ? 'r' : ''} Spieler.`, weight: 2.5 + (natural === 0 ? 2 : 0), pos });
  }
  const sk = top8.map(skills);
  const rel = (...keys: SkillKey[]) => sk.reduce((a, x) => a + keys.reduce((b, k) => b + x[k] - lg.ctx[k], 0) / keys.length, 0) / sk.length;
  const areas: [string, string, number, string, Pos | undefined][] = [
    ['🎯', 'Dreierwurf', rel('three'), '3&D Wing', undefined],
    ['🧠', 'Spielmacher', rel('pass', 'create'), 'Floor General', 'PG'],
    ['🛡️', 'Ringschutz', rel('intD', 'block'), 'Rim Protector', 'C'],
    ['🔒', 'Flügelverteidigung', rel('perD', 'steal'), '3&D Wing', undefined],
    ['💪', 'Rebounds', rel('dreb', 'oreb'), 'Rim Runner', undefined],
  ];
  for (const [icon, name, v, arch, pos] of areas) if (v < -1.5) out.push({ icon, text: `${name} unter Liga-Schnitt (${dec(v, 1)}). Gesucht: ${arch}.`, weight: -v, arch, pos });
  if (!out.length && weakest) out.push({ icon: '✅', text: `Der Kader ist ausgewogen. Am meisten bringt ein besserer ${NAME[weakest.pos]} (bester aktuell: ${Math.round(weakest.v)}).`, weight: 0.5, pos: weakest.pos });
  return out.sort((a, b) => b.weight - a.weight).slice(0, 4);
}
