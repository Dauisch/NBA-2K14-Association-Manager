import { teamName } from './state';
import { makeForecast } from './forecast';
import { setupEuro } from './euro';
import { fixGeneratedRoster } from './foreign';
import { setBoardGoals } from './board';
import { addNationalLeagues } from './domestic';
import { resolveDualConflicts } from './schedule';
import { leagueTeams, teamPlayers } from './state';
import { systemFits } from './tactics';
import { setupCup } from './cup';
import { nameIndex, uniqueName } from './names';
import type { Coach, LeagueId, Player, Pos, Team } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import { contextFromPlayers } from '../engine/skills';
import { refreshPlayer } from '../engine/ratings';
import { generateCoach, generatePlayer, pickNat, resetIds, type Archetype } from '../data/generate';
import { generateRoster, defaultTactics, LEAGUE_BASE } from '../data/roster';
import defaultDb from '../data/default-db.json';
import type { GameState, LeagueMeta, LeagueState, DraftPick } from './state';
import { buildRegularSeason } from './schedule';
import { generateDraftClass } from './manage';
import { addMessage } from './season';
import { campDecision } from './events';
import { startFantasy } from './fantasy';
import { buildMap, playerFrom2k, calibrateOvr } from './ext2k';

export interface DbFile {
  version: number;
  leagues: LeagueMeta[];
  teams: { id: string; league: LeagueId; conf?: string; city: string; name: string; full?: string; abbr: string; colors: [string, string]; market: number; arena: string; domestic?: LeagueId; natLeague?: string }[];
  players?: Partial<Player>[]; // optional: echte/eigene Spieler aus Editor-Datei
  /** Echte Kader je Team-ID: [Position, Vorname, Nachname, Alter zu Beginn der Kader-Saison, Nation, Rating auf NBA-Skala] */
  rosters?: Record<string, [Pos, string, string, number, string, number][]>;
  /** Saison (Endjahr), auf die sich Alter und Kader in rosters beziehen */
  rosterSeason?: number;
  /** Bekannte echte Trikotnummern (voller Name → Nummer) */
  jerseys?: Record<string, number>;
  /** Größe (cm) und Spielertyp bekannter Stars */
  profiles?: Record<string, [number, Archetype]>;
  /** Echte Head Coaches je Team-ID: [Name, Nation, Alter (2026), Rating, Stil] */
  coaches?: Record<string, [string, string, number, number, Coach['style']]>;
  /** 2K14-Karriere: Kader aus der .ROS (wird nicht gespeichert) */
  ros2k?: import('./ext2k').Import2k;
}

/** Echte Ratings sind auf einer gemeinsamen Skala geschätzt; hier auf die Spielskala der Liga umgerechnet (EuroLeague-Basis liegt 9 unter der NBA). */
export function realOvr(league: LeagueId, ovr: number): number {
  if (league === 'NBA') return Math.round(ovr - 3.5 * clamp((90 - ovr) / 20, 0, 1));
  if (league === 'EL') return Math.round(ovr - 6);
  return Math.round(ovr - 12);
}

/** Ersetzt generierte Spieler durch die echten Spieler aus der Datenbank (gleiche Position, stärkster zuerst); der Rest bleibt fiktiv. */
function applyRealRoster(roster: Player[], real: NonNullable<DbFile['rosters']>[string], league: LeagueId, season: number, ageShift: number, rng: Rng, jerseys: Record<string, number> = {}, profiles: NonNullable<DbFile['profiles']> = {}): Player[] {
  const gen = roster.slice().sort((a, b) => b.ovr - a.ovr);
  const out: Player[] = [];
  for (const [pos, first, last, age, nat, ovr] of real) {
    const rep = gen.find(g => g.pos === pos) ?? gen[0];
    const pr = profiles[`${first} ${last}`];
    const p = generatePlayer({ pos, ovr: realOvr(league, ovr), age: age + ageShift, nat, league, season, heightCm: pr?.[0], arch: pr?.[1] }, rng);
    p.firstName = first; p.lastName = last; p.real = true; p.pos = pos; refreshPlayer(p);
    if (rep) { p.jersey = rep.jersey; gen.splice(gen.indexOf(rep), 1); }
    out.push(p);
  }
  // Bekannte echte Trikotnummern zuerst, dann alle übrigen ohne Doppelungen
  const used = new Set<number>();
  for (const p of out) { const j = jerseys[`${p.firstName} ${p.lastName}`]; if (j !== undefined && !used.has(j)) { p.jersey = j; used.add(j); p.realJersey = true; } }
  for (const g of [...out.filter(p => !p.realJersey), ...gen]) { if (used.has(g.jersey)) { let n = 0; while (used.has(n)) n++; g.jersey = n; } used.add(g.jersey); delete g.realJersey; }
  for (const p of out) delete p.realJersey;
  return out.concat(gen);
}

export function salaryFor(ovr: number, league: LeagueId, lg: LeagueMeta): number {
  const base = LEAGUE_BASE[league];
  const level = clamp((ovr - (base - 6)) / 30, 0, 1);
  const v = lg.minSalary + (lg.maxSalary - lg.minSalary) * Math.pow(level, league === 'NBA' ? 1.35 : 1.8);
  const round = league === 'NBA' ? 50000 : 5000;
  return Math.round(v / round) * round;
}

export function rosterContext(players: Player[], teamIds: string[]) {
  const top: Player[] = [];
  for (const id of teamIds) {
    top.push(...players.filter(p => p.teamId === id).sort((a, b) => b.ovr - a.ovr).slice(0, 9));
  }
  return contextFromPlayers(top);
}


export type DbTeam = DbFile['teams'][number];
/** Legt ein Team mit Kader, Jugendspielern, Finanzen und Head Coach an. */
export function buildTeam(s: GameState, t: DbTeam, rng: Rng, season: number, human: boolean, db?: DbFile) {
  const strength = rng.normal(0, 1.5) + (t.market - 3) * 0.4;
  const team: Team = {
    id: t.id, leagueId: t.league, conf: t.conf, city: t.city, name: t.name, full: t.full, abbr: t.abbr, colors: t.colors, arena: t.arena,
    market: t.market, prestige: Math.round(clamp(50 + strength * 8 + t.market * 3, 10, 99)), tactics: defaultTactics(),
    finances: { budget: 0, cash: 0, revenue: 0, expenses: 0, ticketPrice: 0 }, fanMood: 60,
    human, domestic: t.domestic, natLeague: t.natLeague,
  };
  s.teams[t.id] = team;
  const lg = s.leagues[t.league];
  let roster = fixGeneratedRoster(generateRoster(t.league, strength, season, rng, t.league === 'NBA' ? 15 : 13), t.league, season, new Rng(season * 31 + [...t.id].reduce((h, c) => h * 7 + c.charCodeAt(0), 0) % 100000));
  const real = db?.rosters?.[t.id];
  if (real?.length) roster = applyRealRoster(roster, real, t.league, season, season - (db?.rosterSeason ?? season), rng, db?.jerseys, db?.profiles);
  const r2k = db?.ros2k?.teams[t.id];
  if (r2k && s.ext2k) roster = r2k.map(rp => playerFrom2k(rp, s.ext2k!.map, season, rng, s.ext2k!.salaryScale));
  let payroll = 0;
  for (const p of roster) {
    p.teamId = t.id;
    if (!p.ext2k || !p.contract) {
      const yrs = p.born >= season - 22 ? rng.int(1, 4) : rng.int(0, 4);
      p.contract = { salary: (p.ext2k ? lg.minSalary : salaryFor(p.ovr, t.league, lg) * rng.range(0.8, 1.2)), expires: season + (p.ext2k ? 0 : yrs) };
      p.contract.salary = Math.round(p.contract.salary / 10000) * 10000;
    }
    payroll += p.contract.salary;
    p.fitness = 100; p.morale = rng.int(55, 85);
    p.history.push({ season, ovr: p.ovr, pot: p.hidden.potential, teamId: t.id });
    s.players[p.id] = p;
  }
  // Europäische Clubs: Jugendspieler
  if (t.league !== 'NBA') {
    for (let i = 0; i < 3; i++) {
      const y = generatePlayer({ ovr: LEAGUE_BASE[t.league] - 16 + rng.int(-3, 4), age: rng.int(16, 18), league: t.league, season }, rng);
      y.teamId = t.id; y.youth = true; y.contract = { salary: lg.minSalary * 0.3, expires: season + 2 };
      y.jersey = 60 + i; y.history.push({ season, ovr: y.ovr, pot: y.hidden.potential, teamId: t.id });
      s.players[y.id] = y;
    }
  }
  const budgetBase = t.league === 'NBA' ? lg.salaryCap * 1.05 : payroll * 1.12;
  team.finances = { budget: Math.round(Math.max(budgetBase, payroll * 1.03)), cash: Math.round(payroll * 0.25), revenue: 0, expenses: 0, ticketPrice: t.league === 'NBA' ? 95 : t.league === 'EL' ? 45 : 25 };
  const hc = generateCoach('head', season, rng, 50 + team.prestige * 0.12, pickNat(t.league, rng));
  const rc = db?.coaches?.[t.id];
  if (rc) { // echter Head Coach: Name, Alter, Stil; Teilwerte um das geschätzte Rating gestreut
    const [name, nat, age, rating, style] = rc;
    const k = (v: number) => Math.round(clamp(rating + (v - hc.rating) * 0.5, 30, 97));
    Object.assign(hc, { name, nat, age: age + (season - 1 - 2026), style, tactical: k(hc.tactical), adjust: k(hc.adjust), manMgmt: k(hc.manMgmt), development: k(hc.development) });
    hc.rating = Math.round(hc.tactical * 0.35 + hc.adjust * 0.3 + hc.manMgmt * 0.2 + hc.development * 0.15);
  }
  hc.teamId = t.id; hc.salary = t.league === 'NBA' ? rng.int(3, 10) * 1e6 : t.league === 'EL' ? rng.int(4, 15) * 1e5 : t.league === 'BBL' ? rng.int(1, 4) * 1e5 : Math.round(lg.maxSalary * rng.range(0.05, 0.2) / 10000) * 10000;
  s.coaches[hc.id] = hc;
  return { team, hc };
}

/** Zuletzt gewählter KI-Anbieter (im Browser gemerkt, gilt auch für neue Spielstände) */
function lastProvider(): GameState['settings']['aiProvider'] {
  try { const v = typeof localStorage !== 'undefined' ? localStorage.getItem('bm-ai-provider') : null; if (v === 'local' || v === 'gemini' || v === 'groq' || v === 'templates' || v === 'auto') return v; } catch { /* privat */ }
  return 'auto';
}

export interface NewGameOpts { teamId: string; gmName: string; seed?: number; db?: DbFile; saveName?: string; natCoach?: string; strict?: import('./board').Strictness; fantasy?: boolean }

export function newGame(o: NewGameOpts): GameState {
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = new Rng(seed);
  resetIds();
  const db: DbFile = o.db ?? (defaultDb as unknown as DbFile);
  const season = 2027;
  const s: GameState = {
    version: 1, saveId: `save-${Date.now().toString(36)}`, saveName: o.saveName ?? '', createdAt: Date.now(),
    seed, rng: seed, season, startDate: `${season - 1}-09-15`, day: 0, phase: 'preseason',
    userTeamId: o.teamId, gmName: o.gmName || 'GM',
    teams: {}, players: {}, coaches: {}, leagues: {} as GameState['leagues'], games: [], stored: {}, inbox: [], picks: [], offers: [],
    scouting: { focus: 'all', reports: {} }, training: {}, teamTraining: { focus: 'balanced', intensity: 2 }, chat: {},
    settings: { aiProvider: lastProvider(), apiKey: '', autoSave: true },
    board: { expectation: '', confidence: 60, strict: o.strict ?? 'normal' },
    history: [],
  };
  for (const lm of db.leagues) {
    s.leagues[lm.id] = { ...lm, phase: 'pre', ctx: {} as any, champions: [] };
  }
  if (db.ros2k) {
    const all = Object.values(db.ros2k.teams).flat();
    s.ext2k = { file: db.ros2k.fileName, teamMap: db.ros2k.teamMap, salaryScale: db.ros2k.salaryScale, map: buildMap(all), start: season, fdc: db.ros2k.fdc };
  }
  for (const t of db.teams) {
    const { team, hc } = buildTeam(s, t, rng, season, t.id === o.teamId, db);
    if (t.id === o.teamId) {
      // eigener Zufallsstrom: die Welt ist für jede Teamwahl mit gleichem Seed identisch (Vorschau im Startbildschirm)
      const staffRng = new Rng(seed + 7919);
      for (const role of ['assistant', 'dev', 'scout', 'medical'] as Coach['role'][]) {
        const c = generateCoach(role, season, staffRng, 52); c.teamId = t.id; c.salary = Math.round(hc.salary * 0.2);
        s.coaches[c.id] = c;
      }
    }
  }
  // Freie Agenten und freie Trainer
  if (db.ros2k && s.ext2k) { // Free Agents aus der Datei
    for (const rp of db.ros2k.freeAgents) {
      const p = playerFrom2k(rp, s.ext2k.map, season, rng, s.ext2k.salaryScale);
      p.teamId = null; p.contract = null;
      p.history.push({ season, ovr: p.ovr, pot: p.hidden.potential, teamId: null });
      s.players[p.id] = p;
    }
  }
  if (db.ros2k) { const ps = Object.values(s.players); const cal = calibrateOvr(ps.filter(p => p.teamId), ps.filter(p => !p.teamId), season); if (s.ext2k?.fdc) s.ext2k.cal = cal; }
  for (const lid of (db.ros2k ? [] : Object.keys(s.leagues)) as LeagueId[]) {
    const n = lid === 'NBA' ? 40 : 25;
    for (let i = 0; i < n; i++) {
      const p = generatePlayer({ ovr: LEAGUE_BASE[lid] - 4 + rng.int(-6, 4), age: rng.int(21, 34), league: lid, season }, rng);
      p.history.push({ season, ovr: p.ovr, pot: p.hidden.potential, teamId: null });
      s.players[p.id] = p;
    }
  }
  { const idx = nameIndex(), nr = new Rng(seed + 31); const ps = Object.values(s.players); for (const p of [...ps.filter(p => p.real), ...ps.filter(p => !p.real)]) uniqueName(p, idx, nr); }
  // Nationale Ligen der EuroLeague-Clubs (eigener Zufallsstrom: die übrige Welt bleibt für denselben Seed gleich)
  addNationalLeagues(s, new Rng(seed + 104729));
  for (let i = 0; i < 16; i++) {
    const c = generateCoach(rng.pick(['head', 'head', 'assistant', 'dev', 'scout', 'medical']), season, rng, rng.range(40, 70));
    c.salary = rng.int(2, 30) * 1e5; s.coaches[c.id] = c;
  }
  // NBA-Draftpicks
  const nbaTeams = Object.values(s.teams).filter(t => t.leagueId === 'NBA');
  for (let y = season; y < season + 4; y++) for (const t of nbaTeams) for (const r of [1, 2] as const) {
    const pk: DraftPick = { id: `pk-${y}-${r}-${t.id}`, league: 'NBA', season: y, round: r, originalTeam: t.id, owner: t.id };
    s.picks.push(pk);
  }
  if (o.natCoach) s.natCoach = { nat: o.natCoach, since: season };
  startSeason(s, rng);
  // Eingespieltheit: jedes Team kennt zum Start sein bestpassendes System (Liga-Kontext steht erst jetzt)
  for (const t of Object.values(s.teams)) { const best = systemFits(s, t.id)[0]?.id; if (best) t.sysFam = { [best]: 90 }; }
  if (o.fantasy) startFantasy(s, rng);
  s.rng = rng.state;
  if (!o.fantasy) makeForecast(s);
  return s;
}

export function startSeason(s: GameState, rng: Rng) {
  const all = Object.values(s.players);
  for (const lg of Object.values(s.leagues)) {
    const teams = leagueTeams(s, lg.id);
    lg.ctx = rosterContext(all, teams.map(t => t.id));
    lg.phase = 'pre';
    lg.playoffs = undefined;
    s.games.push(...buildRegularSeason(s, lg, teams, rng));
  }
  resolveDualConflicts(s);
  s.games.sort((a, b) => a.day - b.day);
  setupCup(s, rng);
  setupEuro(s, rng);
  generateDraftClass(s, rng);
  const user = s.teams[s.userTeamId];
  // Eine Prognose für alles (Vorstand, Saisonvorschau, Experten-Tipp auf der Übersicht), damit überall derselbe Platz steht
  makeForecast(s);
  const n = leagueTeams(s, user.leagueId).length;
  const rank = s.forecast?.order.indexOf(user.id) !== undefined && s.forecast.order.indexOf(user.id) >= 0 ? s.forecast.order.indexOf(user.id) + 1 : rankInLeague(s, user.id);
  s.board.expectation = expectationFor(rank, n);
  setBoardGoals(s);
  // Saisonvorschau der Experten
  const fav = (lid: LeagueId) => leagueTeams(s, lid).sort((a, b) => teamStrength(s, b.id) - teamStrength(s, a.id)).slice(0, 3).map(t => `${teamName(t)}`);
  s.chemBonus = undefined;
  campDecision(s);
  addMessage(s, { from: 'Experten', subject: `Saisonvorschau ${s.season - 1}/${String(s.season).slice(2)}`, kind: 'info',
    body: `Die Experten sehen ${teamName(user)} auf Platz ${rank} von ${n}.\nDer Vorstand erwartet: ${s.board.expectation}.\n\nTitelfavoriten:\n${([...new Set(['NBA', 'EL', 'BBL', ...(user.domestic ? [user.domestic] : [])])] as LeagueId[]).filter(l => s.leagues[l]).map(l => `${s.leagues[l].name}: ${fav(l).join(', ')}`).join('\n')}` });
}

export const expectationFor = (rank: number, n: number) => rank <= 2 ? 'Meistertitel' : rank <= n * 0.25 ? 'Halbfinale erreichen' : rank <= n * 0.5 ? 'Playoffs erreichen' : rank <= n * 0.75 ? 'Um die Playoffs kämpfen' : 'Junge Spieler entwickeln';

/** Rang der Kaderstärke (Top-8-OVR) in der eigenen Liga, 1 = stärkster Kader. */
export function rankInLeague(s: GameState, teamId: string): number {
  const lgId = s.teams[teamId].leagueId;
  const str = (id: string) => {
    const ps = Object.values(s.players).filter(p => p.teamId === id && !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 8);
    return ps.reduce((x, p) => x + p.ovr, 0);
  };
  const list = leagueTeams(s, lgId).map(t => ({ id: t.id, v: str(t.id) })).sort((a, b) => b.v - a.v);
  return list.findIndex(x => x.id === teamId) + 1;
}

export function teamStrength(s: GameState, teamId: string): number {
  const ps = teamPlayers(s, teamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 8);
  const w = [1.3, 1.2, 1.1, 1.0, 1.0, 0.8, 0.7, 0.6];
  let sum = 0, ws = 0; ps.forEach((p, i) => { sum += p.ovr * w[i]; ws += w[i]; });
  return ws ? Math.round(sum / ws) : 0;
}

