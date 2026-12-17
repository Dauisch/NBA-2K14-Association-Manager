// Echte getradete NBA-Draft-Picks 2027–2033 (Stand 17.12.2026, inkl. DEN↔LAC / BKN↔NOP / PHX↔NOP).
// Nur Teamkürzel (keine Spielernamen, keine Markennamen/Logos).
import type { Team } from '../engine/types';
import type { DraftPick, GameState } from '../world/state';

/** [Saison, Runde, Original-Team, Besitzer, optional Top-N-Schutz] */
export type TradedPickSpec = readonly [number, 1 | 2, string, string] | readonly [number, 1 | 2, string, string, number];

export const NBA_PICKS_AS_OF = '17.12.2026';
export const NBA_PICK_YEARS = 7;

export const TRADED_NBA_PICKS: readonly TradedPickSpec[] = [
  // 2027
  [2027,1,'ATL','SAS'], [2027,1,'BKN','HOU'], [2027,1,'CLE','UTA'], [2027,1,'DAL','CHA',2], [2027,1,'DEN','TOR',5],
  [2027,1,'HOU','BKN'], [2027,1,'LAC','OKC'], [2027,1,'LAL','MEM',4], [2027,1,'MIA','CHA',14], [2027,1,'MIL','NOP'],
  [2027,1,'MIN','PHX'], [2027,1,'NYK','NOP'], [2027,1,'PHX','HOU'], [2027,1,'SAS','OKC'], [2027,1,'TOR','LAC'],
  [2027,1,'UTA','MEM'],
  [2027,2,'BKN','WAS'], [2027,2,'BOS','PHX'], [2027,2,'CHA','SAC'], [2027,2,'CHI','OKC'], [2027,2,'CLE','CHI'],
  [2027,2,'DAL','MIL'], [2027,2,'DEN','UTA'], [2027,2,'GSW','WAS'], [2027,2,'HOU','SAS'], [2027,2,'IND','NOP'],
  [2027,2,'LAC','UTA'], [2027,2,'LAL','NOP'], [2027,2,'MEM','CHA'], [2027,2,'MIA','NYK'], [2027,2,'MIN','POR'],
  [2027,2,'NOP','POR'], [2027,2,'OKC','PHI'], [2027,2,'ORL','UTA'], [2027,2,'PHX','WAS'], [2027,2,'POR','CHA'],
  [2027,2,'SAS','MIA'], [2027,2,'UTA','IND'], [2027,2,'WAS','NYK'],
  // 2028
  [2028,1,'LAC','BOS'], [2028,1,'ORL','POR'], [2028,1,'PHI','BKN',8],
  [2028,2,'ATL','BKN'], [2028,2,'BKN','NOP'], [2028,2,'BOS','SAS'], [2028,2,'CLE','UTA'], [2028,2,'DAL','LAC'],
  [2028,2,'DEN','WAS'], [2028,2,'GSW','PHI'], [2028,2,'HOU','CHA'], [2028,2,'LAC','DET'], [2028,2,'LAL','WAS'],
  [2028,2,'MEM','BKN'], [2028,2,'MIA','DET'], [2028,2,'MIL','BOS'], [2028,2,'MIN','DEN'], [2028,2,'NOP','SAS'],
  [2028,2,'NYK','UTA'], [2028,2,'OKC','PHI'], [2028,2,'ORL','CHA'], [2028,2,'PHX','NYK'], [2028,2,'POR','CHI'],
  [2028,2,'SAC','POR'], [2028,2,'UTA','SAC'], [2028,2,'WAS','ORL'],
  // 2029
  [2029,1,'BOS','POR'], [2029,1,'CHA','PHX'], [2029,1,'CLE','CHA'], [2029,1,'DAL','HOU'], [2029,1,'HOU','NOP'],
  [2029,1,'IND','LAC'], [2029,1,'LAL','DAL'], [2029,1,'MIL','POR'], [2029,1,'MIN','UTA',5], [2029,1,'NYK','BKN'],
  [2029,1,'PHX','HOU'], [2029,1,'POR','WAS'],
  [2029,2,'ATL','CHA'], [2029,2,'BOS','OKC'], [2029,2,'CLE','ATL'], [2029,2,'DAL','BKN'], [2029,2,'DEN','CHA'],
  [2029,2,'GSW','BKN'], [2029,2,'HOU','DAL'], [2029,2,'IND','POR'], [2029,2,'LAC','SAS'], [2029,2,'LAL','WAS'],
  [2029,2,'MEM','BKN'], [2029,2,'MIA','OKC'], [2029,2,'MIL','DET'], [2029,2,'MIN','CHA'], [2029,2,'NOP','SAS'],
  [2029,2,'NYK','CHI'], [2029,2,'ORL','MEM'], [2029,2,'PHX','NYK'], [2029,2,'POR','MEM'], [2029,2,'SAC','NYK'],
  [2029,2,'WAS','IND'],
  // 2030
  [2030,1,'GSW','MEM',20], [2030,1,'ORL','MEM'],
  [2030,2,'ATL','OKC'], [2030,2,'BOS','BKN'], [2030,2,'CLE','SAS'], [2030,2,'DAL','BKN'], [2030,2,'DEN','OKC'],
  [2030,2,'HOU','MEM'], [2030,2,'IND','CHI'], [2030,2,'LAC','UTA'], [2030,2,'LAL','BKN'], [2030,2,'MIA','OKC'],
  [2030,2,'MIL','ORL'], [2030,2,'MIN','SAC'], [2030,2,'NYK','ATL'], [2030,2,'PHI','NYK'], [2030,2,'PHX','WAS'],
  [2030,2,'POR','PHI'], [2030,2,'SAC','SAS'], [2030,2,'TOR','LAC'], [2030,2,'UTA','CHA'], [2030,2,'WAS','BOS'],
  // 2031
  [2031,1,'CLE','LAC'], [2031,1,'LAL','UTA'], [2031,1,'MIA','MIL'], [2031,1,'MIN','SAC'], [2031,1,'NYK','BKN'],
  [2031,1,'PHI','BOS'], [2031,1,'PHX','MEM'], [2031,1,'TOR','LAC'],
  [2031,2,'ATL','OKC'], [2031,2,'CLE','UTA'], [2031,2,'DAL','DET'], [2031,2,'DEN','CHI'], [2031,2,'GSW','DET'],
  [2031,2,'LAL','BKN'], [2031,2,'MIA','WAS'], [2031,2,'MIL','CHA'], [2031,2,'MIN','CHI'], [2031,2,'NOP','ORL'],
  [2031,2,'NYK','CHI'], [2031,2,'ORL','OKC'], [2031,2,'PHX','CHA'], [2031,2,'SAC','DEN'], [2031,2,'TOR','MEM'],
  [2031,2,'WAS','LAL'],
  // 2032
  [2032,1,'DEN','BKN'],
  [2032,2,'CLE','UTA'], [2032,2,'DAL','NYK'], [2032,2,'DEN','BKN'], [2032,2,'HOU','CHI'], [2032,2,'LAL','OKC'],
  [2032,2,'MIA','BKN'], [2032,2,'MIL','CHA'], [2032,2,'MIN','CHA'], [2032,2,'SAC','LAC'], [2032,2,'TOR','BKN'],
  [2032,2,'UTA','WAS'], [2032,2,'WAS','LAL'],
  // 2033
  [2033,1,'LAL','UTA'], [2033,1,'MIA','MIL'], [2033,1,'MIN','CHA'], [2033,1,'PHX','CHA'], [2033,1,'TOR','LAC'],
  [2033,2,'DAL','WAS'], [2033,2,'GSW','MEM'], [2033,2,'HOU','CHA'], [2033,2,'MIA','MIL'], [2033,2,'MIN','CHA'],
  [2033,2,'OKC','MEM'], [2033,2,'PHX','NYK'], [2033,2,'SAC','ATL'], [2033,2,'TOR','LAC'],
];

/** Erzeugt alle NBA-Draft-Picks ab `startSeason` für `years` Jahre; mit `real = true` inkl. realer Besitzrechte. */
export function buildNbaPicks(teams: Team[], startSeason: number, years = NBA_PICK_YEARS, real = true): DraftPick[] {
  const nba = teams.filter(t => t.leagueId === 'NBA');
  const byAbbr = new Map(nba.map(t => [t.abbr, t.id]));
  const traded = new Map<string, { owner: string; prot?: number }>();
  if (real) {
    for (const spec of TRADED_NBA_PICKS) {
      const [season, round, orig, own, prot] = spec;
      const origId = byAbbr.get(orig), ownerId = byAbbr.get(own);
      if (origId && ownerId) traded.set(`${season}-${round}-${origId}`, { owner: ownerId, prot });
    }
  }
  const out: DraftPick[] = [];
  for (let y = startSeason; y < startSeason + years; y++) {
    for (const t of nba) {
      for (const r of [1, 2] as const) {
        const tr = traded.get(`${y}-${r}-${t.id}`);
        const pk: DraftPick = {
          id: `pk-${y}-${r}-${t.id}`,
          league: 'NBA',
          season: y,
          round: r,
          originalTeam: t.id,
          owner: tr?.owner ?? t.id,
          ...(tr?.prot ? { prot: tr.prot } : {}),
        };
        out.push(pk);
      }
    }
  }
  return out;
}

/** Aktualisiert die NBA-Draft-Picks eines laufenden Spielstands ab der aktuellen Saison auf den realen Stand. */
export function applyRealNbaPicks(s: GameState): number {
  const fresh = buildNbaPicks(Object.values(s.teams), s.season, NBA_PICK_YEARS);
  s.picks = fresh;
  return fresh.filter(p => p.owner !== p.originalTeam).length;
}

/** Einheitliche Pick-Beschriftung: markiert getradete Picks klar mit „(von XXX)“ und optionalem Schutz. */
export function formatPick(s: GameState, pk: DraftPick): string {
  const from = pk.originalTeam !== pk.owner ? `von ${s.teams[pk.originalTeam]?.abbr ?? pk.originalTeam}` : "";
  const prot = pk.prot ? `Top-${pk.prot}` : "";
  const extra = [from, prot].filter(Boolean).join(", ");
  return `${pk.season} R${pk.round}${extra ? ` (${extra})` : ""}`;
}
