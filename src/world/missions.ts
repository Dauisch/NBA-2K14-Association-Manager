// Scouting-Reisen: Der Chefscout bereist eine Liga (oder den Draft-Jahrgang / die Free Agents) und bringt
// eine grobe Einschätzung aller Spieler dort mit, dazu Geheimtipps.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { staffRating, potRange } from './scouting';
import { addMessage } from './season';

export interface Mission { target: string; start: number; due: number }

export function missionTargets(s: GameState): [string, string][] {
  const out: [string, string][] = Object.values(s.leagues).map(l => [l.id, l.name] as [string, string]);
  out.push(['draft', 'NBA-Draft-Jahrgang'], ['fa', 'Free Agents']);
  return out;
}
export const missionDays = (s: GameState) => Math.max(10, Math.round(30 - staffRating(s, 'scout') / 5));
export const missionAccuracy = (s: GameState) => Math.min(80, 40 + staffRating(s, 'scout') * 0.4);

function pool(s: GameState, target: string): Player[] {
  const ps = Object.values(s.players).filter(p => !p.retired && p.teamId !== s.userTeamId);
  if (target === 'draft') return ps.filter(p => p.draftYear);
  if (target === 'fa') return ps.filter(p => !p.teamId && !p.draftYear && !p.youth);
  return ps.filter(p => p.teamId && (s.teams[p.teamId].leagueId === target || s.teams[p.teamId].domestic === target));
}

export function startMission(s: GameState, target: string): string {
  if (s.scouting.mission) return 'Der Chefscout ist schon auf Reise';
  const name = missionTargets(s).find(t => t[0] === target)?.[1] ?? target;
  if (s.phase === 'offseason') { s.scouting.mission = { target, start: s.day, due: s.day }; finishMission(s); return `Bericht zu ${name} erstellt`; }
  const d = missionDays(s);
  s.scouting.mission = { target, start: s.day, due: s.day + d };
  return `Der Chefscout reist los: ${name}, Bericht in ${d} Tagen`;
}

/** Täglich aufrufen: fertige Reise auswerten. */
export function missionTick(s: GameState) {
  const m = s.scouting.mission;
  if (m && s.day >= m.due) finishMission(s);
}

function finishMission(s: GameState) {
  const m = s.scouting.mission!;
  s.scouting.mission = undefined;
  const acc = missionAccuracy(s);
  const ps = pool(s, m.target);
  for (const p of ps) {
    const rep = s.scouting.reports[p.id];
    if (!rep || rep.accuracy - Math.max(0, (s.day - rep.day) / 60) < acc) s.scouting.reports[p.id] = { day: s.day, accuracy: acc, pot: potRange(s, p) };
  }
  const age = (p: Player) => s.season - p.born;
  // Geheimtipps: junge Spieler mit großem Abstand zwischen Potenzial und aktuellem Können (aus Sicht des Scouts)
  const gems = ps.filter(p => age(p) <= 23).map(p => ({ p, up: potRange(s, p)[1] - p.ovr })).sort((a, b) => b.up - a.up || b.p.ovr - a.p.ovr).slice(0, 5);
  // Schnäppchen: gute Spieler mit niedrigem Gehalt
  const cheap = ps.filter(p => p.contract && age(p) <= 30).map(p => ({ p, v: p.ovr - Math.log10(Math.max(1, p.contract!.salary)) * 4 })).sort((a, b) => b.v - a.v).slice(0, 3);
  const name = missionTargets(s).find(t => t[0] === m.target)?.[1] ?? m.target;
  const line = (p: Player) => `${p.firstName} ${p.lastName} (${p.pos}, ${age(p)} J., ${p.teamId ? s.teams[p.teamId].name : 'vereinslos'}): OVR ${p.ovr}, Potenzial ${potRange(s, p).join('–')}`;
  addMessage(s, { from: 'Chefscout', subject: `Scouting-Reise: ${name}`, kind: 'scout', playerId: gems[0]?.p.id,
    body: `Ich habe ${ps.length} Spieler gesehen und kenne sie jetzt ordentlich (Genauigkeit ${Math.round(acc)} %).\n\nGeheimtipps:\n${gems.map(g => '• ' + line(g.p)).join('\n') || '• keine'}${cheap.length && m.target !== 'draft' ? `\n\nPreiswert:\n${cheap.map(c => '• ' + line(c.p)).join('\n')}` : ''}`,
    action: { label: 'Talente ansehen', route: m.target === 'draft' ? '#/scouting/draft' : '#/scouting/talents' } });
}
