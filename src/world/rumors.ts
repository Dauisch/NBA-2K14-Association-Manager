import { teamName } from './state';
// Gerüchteküche: wöchentliche Transfergerüchte aus den Medien. Hinweise auf wechselwillige Spieler anderer Klubs
// und auf Klubs, die eigene Spieler beobachten.
import type { Rng } from '../engine/rng';
import type { GameState } from './state';
import { teamPlayers } from './state';
import { rosterNeeds } from './needs';
import { tradesClosed } from './transfers';
import { addNews } from './season';

export interface Rumor { day: number; text: string; pid: string; teamId: string; mine?: boolean }

const OUTLETS = ['Basketball-Insider', 'Sportbild', 'Hoops-Report', 'Vereinsnahe Quellen', 'Spieleragent im Podcast'];

export function weeklyRumors(s: GameState, rng: Rng) {
  if (s.phase === 'offseason') return;
  const lid = s.teams[s.userTeamId].leagueId;
  if (tradesClosed(s, lid)) return;
  const out: Rumor[] = [];
  const recent = (pid: string, team: string) => (s.rumors ?? []).some(r => r.pid === pid && r.teamId === team && s.day - r.day <= 42);
  const mineTop = teamPlayers(s, s.userTeamId).filter(p => !p.youth).map(p => p.ovr).sort((a, b) => b - a);
  const bar = (mineTop[7] ?? 0) - 2; // nur Spieler, die dem eigenen Kader helfen würden
  // 1) Unzufriedene oder transfergelistete Leistungsträger anderer Klubs
  if (rng.chance(0.6)) {
    const cands = Object.values(s.players).filter(p => p.teamId && p.teamId !== s.userTeamId && s.teams[p.teamId]?.leagueId === lid && !p.youth
      && (p.transferListed || p.morale < 40) && p.ovr >= bar && !recent(p.id, p.teamId));
    const top = cands.sort((a, b) => b.ovr - a.ovr).slice(0, 8);
    if (top.length) {
      const p = rng.pick(top); const t = s.teams[p.teamId!];
      const why = p.transferListed ? 'steht auf der Transferliste und' : p.morale < 30 ? 'ist sauer über seine Rolle und' : 'ist unzufrieden und';
      out.push({ day: s.day, pid: p.id, teamId: t.id, text: `${rng.pick(OUTLETS)}: ${p.firstName} ${p.lastName} (${t.abbr}, ${p.pos}, OVR ${p.ovr}) ${why} wäre für das richtige Angebot zu haben.` });
    }
  }
  // 2) Ein anderer Klub beobachtet einen eigenen Spieler (passt zu dessen Kaderbedarf)
  if (rng.chance(0.4)) {
    const mine = teamPlayers(s, s.userTeamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 9);
    const others = Object.values(s.teams).filter(t => t.leagueId === lid && t.id !== s.userTeamId);
    for (let i = 0; i < 4 && mine.length && others.length; i++) {
      const t = rng.pick(others);
      const need = rosterNeeds(s, t.id)[0];
      const p = need?.pos ? mine.find(x => x.pos === need.pos) : undefined;
      if (!p || recent(p.id, t.id)) continue;
      out.push({ day: s.day, pid: p.id, teamId: t.id, mine: true, text: `${rng.pick(OUTLETS)}: ${teamName(t)} sucht einen ${p.pos} und beobachtet ${p.firstName} ${p.lastName}.` });
      break;
    }
  }
  for (const r of out) addNews(s, { league: lid, icon: '🗣️', text: r.text, playerId: r.pid });
  s.rumors = [...out, ...(s.rumors ?? [])].slice(0, 12);
}
