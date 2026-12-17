import { locale } from './format';
import { dec } from './format';
import type { Coach, LeagueId, Player, Ruleset, Team } from '../engine/types';
import type { LeagueContext } from '../engine/skills';
import type { BoxLine, CoachDecision, PbpEvent, ShotEvent } from '../engine/sim';

export interface LeagueMeta {
  id: LeagueId; name: string; ruleset: Ruleset; currency: string; games: number;
  playoffTeams: number; playIn: boolean; seriesLen: number; level: number;
  salaryCap: number; minSalary: number; maxSalary: number; startMonth: number; startDay: number;
}

export interface Game {
  id: string; league: LeagueId; day: number; home: string; away: string;
  played: boolean; score?: [number, number]; ot?: number;
  playoff?: { seriesId: string; label: string };
  tac?: { sys: [string, string]; acts?: [Record<string, { n: number; pts: number }>, Record<string, { n: number; pts: number }>]; start?: [{ pnrD?: string; defense: string }, { pnrD?: string; defense: string }]; end?: [{ pnrD?: string; defense: string }, { pnrD?: string; defense: string }] }; // Taktik-Auswertung (nur eigene Spiele)
  friendly?: boolean; // Testspiel (zählt nirgends)
  cup?: string; plan?: string; oppPlan?: string; // Pokalspiel (Rundenname), zählt nicht für Tabelle/Statistik
  top?: [string, string]; // beste Spieler (Text)
  /** Kompakter Box Score für alle Spiele (auch fremde): je Seite Zeilen [id, pos, starter, sec, pts, fgm, fga, tpm, tpa, ftm, fta, orb, drb, ast, stl, blk, tov, pf, pm] */
  mini?: [MiniLine[], MiniLine[]];
  /** Punkte je Viertel */
  qs?: [number[], number[]];
  att?: number; // Zuschauer
  key?: import('./keyplay').KeyPlay; // entscheidende Szene (nur eigene Spiele)
}

export type MiniLine = [string, string, number, ...number[]];

const MINI_KEYS = ['sec', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pm'] as const;
export function toMini(b: import('../engine/sim').BoxLine): MiniLine { return [b.id, b.pos, b.starter ? 1 : 0, ...MINI_KEYS.map(k => Math.round((b as any)[k] ?? 0))]; }
/** MiniLine zurück in eine BoxLine (Name aus dem Spielstand) */
export function fromMini(m: MiniLine, name: string): import('../engine/sim').BoxLine {
  const b: any = { id: m[0], pos: m[1], starter: !!m[2], name, gp: 1, gs: m[2], min: 0 };
  MINI_KEYS.forEach((k, i) => { b[k] = m[3 + i] as number; }); b.min = b.sec / 60;
  return b;
}

export interface Series {
  id: string; round: number; label: string; a: string; b: string; // a = besserer Seed (Heimrecht)
  seedA: number; seedB: number; winsA: number; winsB: number; bestOf: number; winner?: string; conf?: string;
  games: string[];
}

export interface PlayoffState {
  stage: 'playin' | 'series' | 'done';
  series: Series[];
  champion?: string;
  playinSeeds?: Record<string, string[]>; // conf -> Seeds 1..8 nach Play-in
}

export interface LeagueState extends LeagueMeta {
  phase: 'pre' | 'regular' | 'playoffs' | 'done';
  playoffs?: PlayoffState;
  ctx: LeagueContext;
  champions: { season: number; team: string; name: string }[];
}

export interface NewsItem { day: number; league: LeagueId; icon: string; text: string; playerId?: string; teamId?: string }

export interface Message {
  id: string; day: number; date: string; from: string; subject: string; body: string; read: boolean;
  kind?: 'info' | 'game' | 'injury' | 'contract' | 'transfer' | 'board' | 'player' | 'scout' | 'staff';
  playerId?: string; action?: { label: string; route: string };
  event?: { kind: string; choices: { label: string; hint: string; effect: string }[]; done: boolean; picked?: number; result?: string };
}

export interface StoredGame {
  id: string; box: [BoxLine[], BoxLine[]]; quarters: [number[], number[]]; pbp: PbpEvent[]; shots: ShotEvent[];
  coach: CoachDecision[]; poss: [number, number];
}

export interface Award { season: number; league: LeagueId; award: string; playerId: string; name: string; teamId: string; line: string }

export interface DraftPick { id: string; league: 'NBA'; season: number; round: 1 | 2; originalTeam: string; owner: string; prot?: number } // prot: Top-N geschützt

export interface TransferOffer {
  id: string; fromTeam: string; toTeam: string; playerIds: string[]; getPlayerIds: string[]; picks?: string[];
  fee?: number; status: 'open' | 'accepted' | 'rejected'; day: number; note?: string;
}

export interface GameState {
  version: number;
  saveId: string;
  saveName: string;
  createdAt: number;
  seed: number;
  rng: number;
  gidSeq?: number; // fortlaufende Spiel-IDs (deterministisch)
  /** 2K14-Karriere: Herkunftsdatei und Zuordnungen (world/ext2k.ts) */
  ext2k?: { file: string; teamMap: Record<string, number>; salaryScale: number; map: import("./ext2k").Map2k; /** Saison beim Anlegen (die .ROS selbst läuft nicht weiter) */ start?: number; /** Draft-Klassen (.FDC) je Draft-Jahr, Base64 */ fdc?: Record<number, string>; /** Verteilung für spätere Jahrgänge (ext2k calibrateWith) */ cal?: import("./ext2k").Cal2k };
  adviceSeen?: Record<string, number>; // Staff-Meeting: bearbeitete Vorschläge (Saison)
  season: number; // Jahr, in dem die Saison endet (2027 = 2026-27)
  startDate: string; // ISO-Datum von Tag 0
  day: number; // aktueller Tag (Index ab startDate)
  phase: 'preseason' | 'season' | 'offseason';
  offseasonStep?: 'draft' | 'resign' | 'freeagency' | 'camp';
  userTeamId: string;
  gmName: string;
  teams: Record<string, Team>;
  players: Record<string, Player>;
  coaches: Record<string, Coach>;
  leagues: Record<LeagueId, LeagueState>;
  games: Game[];
  stored: Record<string, StoredGame>; // ausführliche Spiele (nur eigene + letzte)
  inbox: Message[];
  picks: DraftPick[];
  offers: TransferOffer[];
  scouting: { focus: string; reports: Record<string, { day: number; accuracy: number; pot: [number, number] }>; queue?: { pid: string; due: number }[]; mission?: import('./missions').Mission };
  training: Record<string, { focus: string; intensity: number }>; // pro Spieler
  teamTraining: { focus: 'balanced' | 'offense' | 'defense' | 'shooting' | 'physical' | 'tactics'; intensity: number };
  chat: Record<string, { role: 'gm' | 'player'; text: string; day: number }[]>;
  settings: { aiProvider: 'auto' | 'gemini' | 'groq' | 'local' | 'templates'; apiKey: string; model?: string; /** Lokale KI (Ollama oder Open WebUI auf dem eigenen PC) */ local?: { kind: 'ollama' | 'openwebui'; url: string; model: string; key?: string }; autoSave: boolean; theme?: string; stopOnEvents?: boolean; simMode?: 'ask' | 'quick' | 'live' | 'quarter'; /** Schnellzugriffe in der Seitenleiste (frei belegbar) */ pins?: { hash: string; label: string }[]; difficulty?: import('./difficulty').Difficulty; /** Taktik-Feld: Gesichter statt Trikotnummern */ tacFaces?: boolean; /** Einführung beim Start zeigen */ tutorial?: boolean; /** In 2K14 gespielte Viertellänge in Minuten */ q2k?: number; /** Spaltenreihenfolge des 2K-Box-Scores für den Screenshot-Import */ cols2k?: string };
  board: { expectation: string; confidence: number; strict?: import('./board').Strictness; warned?: number; firedMid?: number; relegated?: number; relegatedFrom?: string; goals?: import('./board').BoardGoal[]; talk?: import('./board').BoardTalk; ultimatum?: import('./board').Ultimatum };
  history: { season: number; league: LeagueId; wins: number; losses: number; result: string }[];
  awards?: Award[];
  cup?: import('./cup').CupState;
  monthSnap?: { season: number; p: Record<string, [number, number, number, number, number, number]> };
  potm?: { season: number; day: number; league: LeagueId; playerId: string; name: string; teamId: string; line: string }[];
  h2h?: Record<string, [number, number]>; // "eigenesTeam|Gegner" -> [Siege, Niederlagen] seit Spielbeginn
  gamePlan?: { gameId: string; stop?: string }; // Matchplan fürs nächste eigene Spiel
  intl?: import('./national').IntlResult[]; // Sommer-Turniere der Nationalmannschaften
  natCoach?: { nat: string; squad?: string[]; since: number; tactics?: import('../engine/types').Tactics; confidence?: number; earned?: number; goal?: string };
  scenario?: { id: import('./scenario').ScenarioId; start: number; until: number; status: 'open' | 'won' | 'lost'; done?: number };
  natFired?: { nat: string; year: number }[]; // optional: du bist zusätzlich Nationaltrainer
  rivals?: Record<string, number>; // Team-ID → bis zu welcher Saison Revanche-Duell
  devDigest?: { since: number; ovr: Record<string, number> }; // Stand für den 4-Wochen-Entwicklungsbericht
  cupHistory?: { season: number; winner: string; runnerUp: string; score: string }[];
  euro?: import('./euro').EuroState;
  euroHistory?: { season: number; winner: string; runnerUp: string }[];
  natCups?: Partial<Record<LeagueId, import('./natcup').NatCup>>;
  natCupHistory?: { league: LeagueId; season: number; winner: string; runnerUp: string; score: string }[];
  news?: NewsItem[];
  deals?: import('./deadline').Deal[];
  fantasy?: import('./fantasy').FantasyDraft;
  analytics?: import('./analytics').Analytics;
  mentors?: import('./mentor').MentorPair[];
  summer?: import('./summer').SummerLeague;
  txlog?: import('./txlog').Tx[]; // Transaktions-Chronik des eigenen Klubs
  bigBoard?: { season: number; ids: string[] }; // eigene Draft-Rangliste
  noQo?: string[]; // Rookies ohne Qualifying Offer (Offseason)
  exc?: { season: number; mle: number; tp: number }; // genutzte Mid-Level-Exceptions (NBA)
  workouts?: (import('./workout').WorkoutNote & { season: number })[];
  rumors?: import('./rumors').Rumor[];
  restNext?: string[]; // vom Nutzer fürs nächste Spiel geschont
  celebrate?: import('./trophy').Celebration | null; // offene Feier (Serie, Conference, Titel)
  seriesSeen?: string[]; confTitles?: { season: number; team: string; conf: string }[];
  daily?: import('./daily').DailyState;
  gleague?: Record<string, import('./farm').GLine>; // simulierte G-League-Statistik // Tagesereignisse (Abstände, Disziplin)
  achievements?: Record<string, number>;
  shortlist?: string[];
  jobOffers?: { teamId: string; reason: string }[];
  fired?: boolean;
  tacPresets?: import('./presets').TacPreset[]; // gespeicherte Taktik-Vorlagen
  recaps?: import('./recap').Recap[]; // Saison-Rückblicke
  vacancies?: import('./gmrep').Vacancy[]; // offene GM-Stellen dieser Offseason
  career?: { teamId: string; from: number; to?: number }[]; // deine GM-Stationen
  chemBonus?: { until: number; value: number };
  press?: import('./press').PressState;
  social?: import('./social').SocialState;
  highlights?: import('./highlight').Highlight[];
  sponsorDeal?: { fix: number; bonus: number; season: number; taken: boolean };
  shortlistSeen?: Record<string, string>;
  forecast?: import('./forecast').Forecast;
  lowerTier?: Partial<Record<LeagueId, import('./relegation').LowerClub[]>>; // Absteiger in den zweiten Ligen (können wieder aufsteigen)
  draftLog?: { season: number; picks: { pick: number; round: number; team: string; from?: string; pid: string; name: string; pos: string; age: number; ovr: number }[]; seen?: boolean };
  lottery?: { season: number; order: string[]; pre: string[]; seen?: boolean };
  finMonths?: number; // abgerechnete Monate der laufenden Saison
  records?: import('./records').Records;
}

export const DAY_MS = 86400000;
export function dateOf(s: Pick<GameState, 'startDate'>, day: number): Date {
  return new Date(new Date(s.startDate + 'T12:00:00Z').getTime() + day * DAY_MS);
}
export function fmtDate(s: Pick<GameState, 'startDate'>, day: number, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) {
  return dateOf(s, day).toLocaleDateString(locale(), { ...opts, timeZone: 'UTC' });
}
export function dayOfDate(s: Pick<GameState, 'startDate'>, y: number, m: number, d: number): number {
  return Math.round((Date.UTC(y, m - 1, d, 12) - new Date(s.startDate + 'T12:00:00Z').getTime()) / DAY_MS);
}

let rosterCache: { s: GameState; map: Map<string, Player[]> } | null = null;
/** Führt fn mit einem Kader-Index aus (nur dort verwenden, wo sich keine Teamzugehörigkeit ändert, z. B. beim Spieltag). */
export function withRosterCache<T>(s: GameState, fn: () => T): T {
  const prev = rosterCache;
  const map = new Map<string, Player[]>();
  for (const p of Object.values(s.players)) if (p.teamId && !p.twoWay) { let l = map.get(p.teamId); if (!l) map.set(p.teamId, (l = [])); l.push(p); }
  rosterCache = { s, map };
  try { return fn(); } finally { rosterCache = prev; }
}
export function teamPlayers(s: GameState, teamId: string): Player[] {
  if (rosterCache && rosterCache.s === s) return (rosterCache.map.get(teamId) ?? []).slice();
  return Object.values(s.players).filter(p => p.teamId === teamId && !p.twoWay);
}

export function fmtMoney(v: number, cur = '$'): string {
  const sign = v < 0 ? '−' : '', a = Math.abs(v);
  if (a >= 1e6) return `${sign}${cur}${dec((a / 1e6), a >= 1e7 ? 1 : 2).replace('.', ',')} Mio.`;
  if (a >= 1e3) return `${sign}${cur}${Math.round(a / 1e3)} Tsd.`;
  return `${sign}${cur}${Math.round(a)}`;
}

/** Teams einer Liga inklusive Clubs, die dort zusätzlich spielen (Doppelbelastung, z. B. Bayern in EuroLeague und BBL) */
export function leagueTeams(s: Pick<GameState, 'teams'>, lg: string): Team[] {
  return Object.values(s.teams).filter(t => t.leagueId === lg || t.domestic === lg);
}

/** Voller Teamname: „Boston Celtics“, bei echten Vereinen der offizielle Name („FC Bayern München“). */
export function teamName(t: { city: string; name: string; full?: string } | undefined | null): string {
  return t ? t.full ?? `${t.city} ${t.name}` : '';
}
/** Kurzname für Fließtext („gegen Boston“, echte Vereine: „gegen Bayern“). */
export function teamShort(t: { city: string; name: string; full?: string } | undefined | null): string {
  return t ? (t.full ? t.name : t.city) : '';
}
