import { teamName } from './state';
// Geschützte Draftpicks (NBA): Erstrunden-Picks lassen sich beim Trade schützen (Top-5, Top-10, Top-14).
// Landet der Pick nach der Lotterie in diesem Bereich, bleibt er beim ursprünglichen Team, und der Empfänger geht leer aus (vereinfacht, ohne Übertrag ins Folgejahr).
import type { GameState, DraftPick } from './state';
import { teamStrength } from './create';
import { leagueTeams } from './state';
import { addMessage } from './season';
import { logTx } from './txlog';

export const PROTECTIONS = [0, 5, 10, 14] as const;

/** Grober Tabellenplatz von unten (1 = schwächstes Team) nach Kaderstärke. */
function rankFromBottom(s: GameState, teamId: string): number {
  const list = leagueTeams(s, 'NBA').map(t => ({ id: t.id, v: teamStrength(s, t.id) })).sort((a, b) => a.v - b.v);
  return list.findIndex(x => x.id === teamId) + 1;
}

/** Wahrscheinlichkeit, dass der Schutz greift. Für spätere Jahre zieht sie Richtung Zufall (prot/30). */
export function protChance(s: GameState, pk: DraftPick, prot: number): number {
  if (!prot || pk.round !== 1) return 0;
  const r = rankFromBottom(s, pk.originalTeam);
  const base = Math.min(1, Math.max(0, 0.5 + (prot + 0.5 - r) / 6));
  const ahead = Math.max(0, pk.season - s.season - (s.phase === 'offseason' ? 1 : 0));
  const w = Math.pow(0.6, ahead) * (s.phase === 'offseason' ? 1 : 0.8); // während der Saison bleibt Unsicherheit
  return w * base + (1 - w) * prot / 30;
}

/** Faktor auf den Trade-Wert eines Picks. */
export function protFactor(s: GameState, pk: DraftPick, prot = pk.prot ?? 0): number {
  return 1 - protChance(s, pk, prot);
}

export function protLabel(prot?: number): string { return prot ? `Top-${prot} geschützt` : ''; }

/** Nach der Lotterie: greifende Schutzklauseln auflösen. */
export function applyProtections(s: GameState, order: string[]) {
  for (const pk of s.picks) {
    if (pk.season !== s.season || pk.round !== 1 || !pk.prot) continue;
    const pos = order.indexOf(pk.originalTeam) + 1;
    const prot = pk.prot; delete pk.prot;
    if (pos < 1 || pos > prot || pk.owner === pk.originalTeam) continue;
    const loser = pk.owner;
    pk.owner = pk.originalTeam;
    const o = s.teams[pk.originalTeam], l = s.teams[loser];
    if (loser === s.userTeamId || pk.originalTeam === s.userTeamId) {
      const mine = pk.originalTeam === s.userTeamId;
      addMessage(s, { from: 'NBA', subject: `Pick-Schutz greift: Pick #${pos}`, body: mine ? `Dein Erstrunden-Pick landet auf Platz ${pos} und war Top-${prot} geschützt. Er bleibt bei dir, ${teamName(l)} geht leer aus.` : `Der Pick von ${teamName(o)} landet auf Platz ${pos} und war Top-${prot} geschützt. Er bleibt dort, du gehst leer aus.`, kind: 'info', action: { label: 'Zum Draft', route: '#/offseason' } });
      logTx(s, '🛡️', mine ? `Pick-Schutz greift: Pick #${pos} bleibt bei dir (${l.name} geht leer aus)` : `Pick-Schutz greift: Pick #${pos} von ${o.name} bleibt dort`);
    }
  }
}
