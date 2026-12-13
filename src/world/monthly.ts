import { dec } from './format';
import type { GameState } from './state';
import { addMessage, addNews } from './season';
import { clamp } from '../engine/rng';

/**
 * Spieler des Monats je Liga (alle 30 Tage während der Hauptrunde):
 * beste Durchschnittsnote seit dem letzten Stichtag, Mindestanzahl Spiele.
 * Merkt sich dafür einen Schnappschuss der Saisonsummen jedes Spielers.
 */
export function playerOfMonth(s: GameState) {
  const snap = s.monthSnap && s.monthSnap.season === s.season ? s.monthSnap.p : {};
  const next: Record<string, [number, number, number, number, number, number]> = {};
  const cand: Record<string, { id: string; avg: number; gp: number; pts: number; reb: number; ast: number }[]> = {};
  for (const p of Object.values(s.players)) {
    if (!p.teamId) continue;
    const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
    const gsum = p.grades && p.grades.season === s.season ? p.grades.sum : 0, gn = p.grades && p.grades.season === s.season ? p.grades.n : 0;
    const cur: [number, number, number, number, number, number] = [st?.s.gp ?? 0, st?.s.pts ?? 0, st ? st.s.orb + st.s.drb : 0, st?.s.ast ?? 0, gsum, gn];
    next[p.id] = cur;
    const old = snap[p.id] ?? [0, 0, 0, 0, 0, 0];
    const gp = cur[0] - old[0], n = cur[5] - old[5];
    if (gp <= 0 || n <= 0 || cur[0] < old[0]) continue;
    const lg = s.teams[p.teamId].leagueId;
    (cand[lg] ??= []).push({ id: p.id, avg: (cur[4] - old[4]) / n, gp, pts: (cur[1] - old[1]) / gp, reb: (cur[2] - old[2]) / gp, ast: (cur[3] - old[3]) / gp });
  }
  const first = !s.monthSnap || s.monthSnap.season !== s.season;
  s.monthSnap = { season: s.season, p: next };
  if (first) return; // erster Stichtag der Saison: nur Schnappschuss
  for (const lg of Object.values(s.leagues)) {
    if (lg.phase !== 'regular') continue;
    const list = cand[lg.id] ?? [];
    const minGp = Math.max(3, Math.round(Math.max(0, ...list.map(x => x.gp)) * 0.7));
    const best = list.filter(x => x.gp >= minGp).sort((a, b) => b.avg - a.avg || b.pts - a.pts)[0];
    if (!best) continue;
    const p = s.players[best.id], t = s.teams[p.teamId!];
    const line = `${dec(best.pts, 1)} Pkt, ${dec(best.reb, 1)} Reb, ${dec(best.ast, 1)} Ast, Ø Note ${dec(best.avg, 1)}`;
    (s.potm ??= []).push({ season: s.season, day: s.day, league: lg.id, playerId: p.id, name: `${p.firstName} ${p.lastName}`, teamId: t.id, line });
    if (s.potm.length > 60) s.potm.shift();
    addNews(s, { league: lg.id, icon: '🌟', text: `Spieler des Monats (${lg.name}): ${p.firstName} ${p.lastName} (${t.abbr}) mit ${line}.`, playerId: p.id, teamId: t.id });
    if (t.id === s.userTeamId) {
      p.morale = clamp(p.morale + 6, 0, 100);
      addMessage(s, { from: lg.name, subject: `${p.lastName} ist Spieler des Monats`, kind: 'info', playerId: p.id, body: `${p.firstName} ${p.lastName} wird zum Spieler des Monats gewählt: ${line}. Er ist mächtig stolz.` });
    }
  }
}
