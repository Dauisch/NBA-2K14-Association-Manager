import { askFactor, tradeBar } from '../src/world/difficulty';
import { gmReputation, vacancies, applyForJob, careerLog } from '../src/world/gmrep';
import { toggleBoard, moveBoard, boardIds, autoPick } from '../src/world/bigboard';
import { maxSalary, supermaxEligible } from '../src/world/maxdeal';
import { namingOffers, acceptNaming, namingExpiry } from '../src/world/naming';
import { weeklyPoach } from '../src/world/poach';
import { toggleFarm, farmBlock, weeklyFarm } from '../src/world/farm';
import { staffExpiring, extendStaff } from '../src/world/staffdeal';
import { buyoutFactor } from '../src/world/buyout';
import { signTenDay, tenDayBlock, tenDayTick, convertTenDay, hardship } from '../src/world/tenday';
import { protChance, applyProtections } from '../src/world/protect';
import { waiverTick } from '../src/world/waivers';
import { matchSheet } from '../src/world/rfa';
import { ntcConsent } from '../src/world/notrade';
import { extendContract } from '../src/world/transfers';
import { maybeBecomeCoach } from '../src/world/excoach';
import { doPitch, priorities, strengths, type PitchKey } from '../src/world/pitch';
import { refreshPlayer } from '../src/engine/ratings';
import { travelInfo } from '../src/world/travel';
import { buyoutPlayers } from '../src/world/buyout';
import { startMission, missionDays } from '../src/world/missions';
import { knowledge } from '../src/world/scouting';
import { rivalOffers } from '../src/world/rivals';
import { faAsk, willingness } from '../src/world/transfers';
import { draftOffers, acceptDraftOffer } from '../src/world/drafttrade';
import { exceptionsLeft, signFreeAgent, MLE } from '../src/world/transfers';
import { releasePlayer, releaseTerms } from '../src/world/transfers';
import { canStash, returnLoans } from '../src/world/loan';
import { playSummerLeague, summerOpen } from '../src/world/summer';
import { twoWayBlock, signTwoWay, toggleCallUp, convertTwoWay, twoWayPlayers, TWO_WAY_GAMES } from '../src/world/twoway';
import { canScheduleFriendly, friendlyDays, scheduleFriendly, friendlies } from '../src/world/friendly';
import { canLoan, loanOffers, loanOut } from '../src/world/loan';
import { inviteWorkout, workoutOf, workoutOpen, workoutSlots } from '../src/world/workout';
import { potRange } from '../src/world/scouting';
import { seriesOdds, homeA } from '../src/world/series';
import { injuryRisk, toggleRestNext } from '../src/world/medical';
import { assignMentor, canMentor, canBeMentee, weeklyMentoring } from '../src/world/mentor';
import { lineupRows } from '../src/world/analytics';
import { autoDraft, onClock, available, blockReason, draftPlayer } from '../src/world/fantasy';
import { freeAgents, apron2 } from '../src/world/manage';
import { deadlineStatus, seasonDeals } from '../src/world/deadline';
import { describe, it, expect } from 'vitest';
import { newGame } from '../src/world/create';
import { pendingPlayoffGame, activeRoster, advanceDay, allLeaguesDone, addMessage, standings, milestones, nextUserGame, restedToday, CONCUSSION, injuryLabel } from '../src/world/season';
import { draftProspects } from '../src/world/manage';
import { applySummerTraining, contractOptions, teamOptionDecisions, enterOffseason, runDraft, processExpiring, startNewSeason, draftOrder, askingSalary, apron1, payroll } from '../src/world/manage';
import { negotiate, preferredYears } from '../src/world/agent';
import { resolveEvent, weeklyEvents, jerseyOffer, bigLeapOffers } from '../src/world/events';
import { freeJersey } from '../src/world/manage';
import { records } from '../src/world/records';
import { teamPlayers, dayOfDate } from '../src/world/state';
import { teamChemistry, captainOf, setCaptain } from '../src/world/chemistry';
import { tradesClosed, deadlineDay, suggestTrade, evaluateTrade, executeTrade } from '../src/world/transfers';
import { upgradeFacility, facilities } from '../src/world/facilities';
import { toggleShortlist, checkShortlist } from '../src/world/shortlist';
import { jobMarket, acceptJob } from '../src/world/career';
import { Rng } from '../src/engine/rng';
import { playSummerTournament, nationalRoster, nationalPool } from '../src/world/national';
import { setRole, roleOf } from '../src/world/roles';
import { ticketModel } from '../src/world/manage';
import { leagueJerseyTop } from '../src/world/arena';
import { ultimatumAfterGame, boardDelta } from '../src/world/board';
import { scoutReport } from '../src/world/scoutreport';
import { staffAdvice, acceptAdvice, dismissAdvice } from '../src/world/meeting';

describe('Spielsysteme', () => {
  it('Agent: niedriges Angebot → Gegenangebot, Gegenangebot wird angenommen, Geduld läuft ab', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 3 });
    const p = teamPlayers(s, 'bbl-bam')[0];
    const ask = askingSalary(s, p, 'BBL');
    const r1 = negotiate(s, p, ask, ask * 0.5, 2, false, '€');
    expect(r1.ok).toBe(false);
    expect(r1.counter).toBeTruthy();
    const r2 = negotiate(s, p, ask, r1.counter!.salary, r1.counter!.years, false, '€');
    expect(r2.ok).toBe(true);
    let last = r1;
    for (let i = 0; i < 6; i++) last = negotiate(s, p, ask, ask * 0.5, 2, false, '€');
    expect(last.patience).toBe(0);
    expect(negotiate(s, p, ask, ask * 2, 2, false, '€').ok).toBe(false); // gesperrt
  });

  it('Saison: Rekorde, Lotterie, Draft, Ereignisse, Deadline, Rollen', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 8 });
    const p = teamPlayers(s, 'bbl-bam').sort((a, b) => b.ovr - a.ovr)[8];
    setRole(s, p, 'starter');
    expect(roleOf(s, p), 'Saisontest #1').toBe('starter');
    let g = 0, resolved = 0;
    while (!allLeaguesDone(s) && g++ < 400) {
      advanceDay(s);
      if (s.day === deadlineDay(s, 'BBL') + 2) expect(tradesClosed(s, 'BBL'), 'Saisontest #2').toBe(true);
      for (const m of s.inbox) if (m.event && !m.event.done) { resolveEvent(s, m, 0); resolved++; }
    }
    const r = records(s);
    expect(r.game.NBA?.pts?.v, 'Saisontest #3').toBeGreaterThan(35);
    expect(r.game.NBA?.reb?.v, 'Saisontest #4').toBeLessThan(35);
    expect(s.inbox.some(m => m.subject.startsWith('BBL: Auszeichnungen') && m.body.includes('Meistverkauftes Trikot'))).toBe(true);
    expect(s.news?.some(n => n.text.startsWith('Trikot-König')), 'Saisontest #5').toBe(true);
    // Meister-Nachrichten nur für die großen Ligen, nicht für fremde nationale Ligen; eigene Liga mit eigenem Abschneiden
    const champMsgs = s.inbox.filter(m => m.subject.includes('Meister'));
    expect(champMsgs.some(m => m.from === 'Liga ACB'), 'Saisontest #6').toBe(false);
    // Frankreich und Israel spielen wie in echt ein Play-In 7–10, Spanien nicht
    expect(s.leagues.LNB.playoffs?.series.some(x => x.label === 'Play-In 8'), 'Saisontest #6b').toBe(true);
    expect(s.leagues.ISR.playoffs?.series.some(x => x.label === 'Play-In 8'), 'Saisontest #6c').toBe(true);
    expect(s.leagues.ACB.playoffs?.series.some(x => x.round === 0), 'Saisontest #6d').toBe(false);
    expect(Object.values(s.teams).filter(t => t.leagueId === 'ABA' || t.domestic === 'ABA').length, 'Saisontest #6e').toBe(18);
    expect(s.leagues.ABA.playoffs?.series.some(x => x.label === 'Play-In 8'), 'Saisontest #6f').toBe(true);
    expect(champMsgs.some(m => m.from === s.leagues.BBL.name && /Ihr|Euer/.test(m.body)), 'Saisontest #7').toBe(true);
    enterOffseason(s);
    expect(tradesClosed(s, 'NBA'), 'Saisontest #8').toBe(false);
    expect(s.lottery?.order.length, 'Saisontest #9').toBe(14);
    const order = draftOrder(s);
    expect(order[0].original, 'Saisontest #10').toBe(s.lottery!.order[0]);
    runDraft(s); processExpiring(s); startNewSeason(s);
    expect(s.season, 'Saisontest #11').toBe(2028);
    expect(teamPlayers(s, 'bbl-bam').filter(x => !x.youth).length, 'Saisontest #12').toBeGreaterThanOrEqual(11);
    console.log('Ereignisse beantwortet:', resolved);
  }, 120000);

  it('Ticketpreis: teurer = leerer', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 1 });
    const t = s.teams['bbl-bam'];
    const lo = ticketModel({ ...t, finances: { ...t.finances, ticketPrice: 15 } });
    const hi = ticketModel({ ...t, finances: { ...t.finances, ticketPrice: 40 } });
    expect(hi.attendance).toBeLessThan(lo.attendance);
  });

  it('Trade-Finder und Einrichtungen', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 5 });
    const other = Object.values(s.teams).find(t => t.leagueId === 'NBA' && t.id !== 'nba-bos')!;
    const target = teamPlayers(s, other.id).sort((a, b) => b.ovr - a.ovr)[4];
    const r = suggestTrade(s, other.id, { give: [], get: [target.id], givePicks: [], getPicks: [], fee: 0 });
    if (r) expect(evaluateTrade(s, other.id, r.prop).ok).toBe(true);
    const mine = teamPlayers(s, 'nba-bos').sort((a, b) => b.ovr - a.ovr)[3];
    const r2 = suggestTrade(s, other.id, { give: [mine.id], get: [], givePicks: [], getPicks: [], fee: 0 });
    expect(r2).toBeTruthy();
    expect(evaluateTrade(s, other.id, r2!.prop).ok).toBe(true);
    const t = s.teams['nba-bos'];
    const lvl = facilities(t).training;
    t.finances.cash = 1e9;
    expect(upgradeFacility(s, 'training')).toBeNull();
    expect(facilities(t).training).toBe(lvl + 1);
  });

  it('Beobachtungsliste meldet Trade-Block und Vereinslosigkeit', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 6 });
    const p = Object.values(s.players).find(x => x.teamId && x.teamId !== 'bbl-bam')!;
    expect(toggleShortlist(s, p.id)).toBe(true);
    const n0 = s.inbox.length;
    p.transferListed = true; checkShortlist(s);
    expect(s.inbox[0].subject).toContain('Trade-Block');
    p.teamId = null; p.transferListed = false; checkShortlist(s);
    expect(s.inbox[0].subject).toContain('vereinslos');
    expect(s.inbox.length).toBe(n0 + 2);
    checkShortlist(s);
    expect(s.inbox.length).toBe(n0 + 2);
  });

  it('Entlassung und Jobwechsel', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 7 });
    s.board.confidence = 5;
    jobMarket(s, new Rng(1));
    expect(s.fired).toBe(true);
    expect(s.jobOffers!.length).toBeGreaterThan(0);
    const to = s.jobOffers![0].teamId;
    acceptJob(s, to);
    expect(s.userTeamId).toBe(to);
    expect(s.fired).toBe(false);
    expect(s.board.confidence).toBe(55);
  });

  it('Pressekonferenz und Sponsor', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 9 });
    addMessage(s, { from: 'Pressestelle', subject: 'PK', body: '', kind: 'board', event: { kind: 'press', done: false, choices: [{ label: 'a', hint: '', effect: 'pressBack' }] } });
    const before = teamPlayers(s, 'bbl-bam')[0].morale;
    expect(resolveEvent(s, s.inbox[0], 0)).toContain('Spieler');
    expect(teamPlayers(s, 'bbl-bam')[0].morale).toBeGreaterThan(before - 0.01);
    s.sponsorDeal = { fix: 100000, bonus: 200000, season: s.season, taken: false };
    const cash = s.teams['bbl-bam'].finances.cash;
    addMessage(s, { from: 'M', subject: 'S', body: '', kind: 'board', event: { kind: 'sponsor', done: false, choices: [{ label: 'a', hint: '', effect: 'sponsorFixed' }] } });
    resolveEvent(s, s.inbox[0], 0);
    expect(s.teams['bbl-bam'].finances.cash).toBe(cash + 100000);
  });

  it('BBL-Pokal: K.-o.-Runden, Sieger, zählt nicht für die Tabelle', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 4 });
    expect(s.cup?.teams.length).toBe(16);
    expect(s.games.filter(g => g.cup?.startsWith('BBL-Pokal')).length).toBe(8);
    const end = dayOfDate(s, s.season, 3, 10);
    while (s.day < end) advanceDay(s);
    expect(s.cup!.winner).toBeTruthy();
    expect(s.cup!.rounds.length).toBe(4);
    expect(s.games.filter(g => g.cup?.startsWith('BBL-Pokal')).length).toBe(15);
    expect(s.cupHistory?.length).toBe(1);
    const lg = standings(s, 'BBL');
    const regular = s.games.filter(g => g.league === 'BBL' && g.played && !g.cup && !g.playoff).length;
    expect(lg.reduce((a, r) => a + r.w, 0)).toBe(regular);
  }, 120000);

  it('Wechselwunsch eines unzufriedenen Spielers', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 5 });
    s.leagues.BBL.phase = 'regular';
    const p = teamPlayers(s, 'bbl-bam').filter(x => !x.youth).sort((a, b) => b.ovr - a.ovr)[0];
    p.hidden.ambition = 90;
    for (let i = 0; i < 60 && !s.inbox.some(m => m.event?.kind === 'transferRequest'); i++) { p.morale = 15; weeklyEvents(s, new Rng(100 + i)); }
    const m = s.inbox.find(x => x.event?.kind === 'transferRequest')!;
    expect(m.playerId).toBe(p.id);
    resolveEvent(s, m, 0);
    expect(p.transferListed).toBe(true);
    expect(s.news?.some(n => n.text.includes('Wechsel'))).toBe(true);
  });

  it('Spieler des Monats', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 6 });
    const end = dayOfDate(s, s.season - 1, 12, 31);
    while (s.day < end) advanceDay(s);
    const lgs = new Set((s.potm ?? []).map(x => x.league));
    for (const l of ['NBA', 'EL', 'BBL']) expect(lgs.has(l as never)).toBe(true);
    expect(s.news?.some(n => n.text.startsWith('Spieler des Monats'))).toBe(true);
    // ligaweites Trikot-Ranking: auch KI-Teams verkaufen Trikots
    const top = leagueJerseyTop(s, 'BBL', 10);
    expect(top.length).toBe(10);
    expect(new Set(top.map(x => x.team.id)).size).toBeGreaterThan(2);
    expect(top[0].units).toBeGreaterThanOrEqual(top[9].units);
  }, 120000);

  it('Kapitän beeinflusst die Teamchemie', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 7 });
    const ps = teamPlayers(s, 'bbl-bam').filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 9);
    const lo = [...ps].sort((a, b) => a.ratings.leadership - b.ratings.leadership)[0];
    const auto = teamChemistry(s, 'bbl-bam').chem;
    expect(setCaptain(s, 'bbl-bam', lo.id)).toContain('Kapitän');
    expect(captainOf(s, 'bbl-bam')?.id).toBe(lo.id);
    expect(teamChemistry(s, 'bbl-bam').chem).toBeLessThanOrEqual(auto);
  });

  it('Trikotnummer eines Vereinsidols zurückziehen', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 12 });
    const p = teamPlayers(s, 'bbl-bam').sort((a, b) => b.ovr - a.ovr)[0];
    p.ovr = 70;
    const base = p.stats[0] ?? null;
    p.stats = [0, 1, 2, 3].map(i => ({ ...(base ?? {}), season: s.season - i, teamId: 'bbl-bam', league: 'BBL', playoffs: false, s: { ...(base?.s ?? {}), gp: 34 } }) as any);
    jerseyOffer(s, p);
    const no = p.jersey; p.teamId = null;
    const m = s.inbox.find(x => x.event?.kind === 'jersey')!;
    expect(m).toBeTruthy();
    resolveEvent(s, m, 0);
    expect(s.teams['bbl-bam'].retiredJerseys?.[0].no).toBe(no);
    for (let i = 0; i < 40; i++) expect(freeJersey(s, 'bbl-bam', new Rng(i))).not.toBe(no);
  });

  it('Ausstiegsklausel: Star will eine Liga höher', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 14 });
    const p = teamPlayers(s, 'bbl-bam').sort((a, b) => b.ovr - a.ovr)[0];
    p.ovr = 66; p.born = s.season - 25; p.contract = { salary: p.contract!.salary, expires: s.season + 2 };
    for (let i = 0; i < 20 && !s.inbox.some(m => m.event?.kind === 'bigLeap'); i++) bigLeapOffers(s, new Rng(i));
    const m = s.inbox.find(x => x.event?.kind === 'bigLeap' && x.playerId === p.id)!;
    expect(m).toBeTruthy();
    const cash = s.teams['bbl-bam'].finances.cash;
    resolveEvent(s, m, 0);
    expect(s.teams[p.teamId!].leagueId).toBe('EL');
    expect(s.teams['bbl-bam'].finances.cash).toBeGreaterThan(cash);
  });

  it('Spieler- und Teamoptionen', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 15 });
    const [a, b, c] = teamPlayers(s, 'bbl-bam').filter(p => !p.youth).sort((x, y) => y.ovr - x.ovr);
    a.born = s.season - 26; a.contract = { salary: 10000, expires: s.season + 1, option: 'player' }; // unterbezahlt → steigt aus
    b.contract = { salary: b.contract!.salary, expires: s.season + 1, option: 'team' };
    c.contract = { salary: c.contract!.salary, expires: s.season + 1, option: 'team' };
    teamOptionDecisions(s); contractOptions(s);
    expect(a.contract!.expires).toBe(s.season);
    const msgs = s.inbox.filter(m => m.event?.kind === 'teamOption');
    expect(msgs.length).toBe(2);
    resolveEvent(s, msgs.find(m => m.playerId === b.id)!, 1);
    expect(b.contract!.expires).toBe(s.season);
    s.offseasonStep = 'resign'; processExpiring(s); // offene Option (c) wird automatisch gezogen
    expect(c.teamId).toBe('bbl-bam'); expect(c.contract!.option).toBeUndefined();
    expect(b.teamId).toBeNull(); expect(a.teamId).toBeNull();
  });

  it('Karriere-Meilensteine', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 16 });
    const [young, old] = teamPlayers(s, 'bbl-bam');
    young.born = s.season - 21; old.born = s.season - 30;
    for (const p of [young, old]) p.stats = [{ season: s.season, teamId: 'bbl-bam', league: 'BBL', playoffs: false, s: { gp: 80, pts: 1005 } as any }];
    const box = { pts: 20, orb: 0, drb: 3, ast: 2, sec: 1800 } as any;
    milestones(s, young, box, 'bbl-bam'); milestones(s, old, box, 'bbl-bam');
    const ms = s.inbox.filter(m => m.subject.includes('1.000 Karriere-Punkte'));
    expect(ms.length).toBe(1);
    expect(ms[0].playerId).toBe(young.id);
  });

  it('Matchplan gilt nur für ein Spiel', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 17 });
    const g = nextUserGame(s)!;
    const opp = g.home === 'bbl-bam' ? g.away : g.home;
    const star = teamPlayers(s, opp).sort((a, b) => b.ovr - a.ovr)[0];
    s.gamePlan = { gameId: g.id, stop: star.id };
    for (let i = 0; i < 60 && !g.played; i++) advanceDay(s);
    expect(g.played).toBe(true);
    expect(g.plan).toBe(star.id);
    expect(s.gamePlan).toBeUndefined();
  });

  it('Kabinenkonflikt: Partei ergreifen', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 18 });
    const [a, b] = teamPlayers(s, 'bbl-bam');
    a.morale = 50; b.morale = 50;
    addMessage(s, { from: 'x', subject: 'x', body: '', playerId: a.id, event: { kind: 'conflict', done: false, choices: [{ label: '', hint: '', effect: `cfSide|${a.id}|${b.id}` }] } });
    resolveEvent(s, s.inbox.find(m => m.event?.kind === 'conflict')!, 0);
    expect(a.morale).toBe(60); expect(b.morale).toBe(35);
  });

  it('Sommertraining verbessert den gewählten Bereich', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 19 });
    const p = teamPlayers(s, 'bbl-bam')[0];
    const before = p.ratings.three;
    p.summerFocus = 'shooting';
    applySummerTraining(s, new Rng(1));
    expect(p.ratings.three).toBeGreaterThan(before + 0.5);
    expect(p.summerFocus).toBeUndefined();
    expect(s.inbox.some(m => m.subject === 'Bilanz des Sommertrainings')).toBe(true);
  });

  it('Nationalteams: Sommer-Turnier mit Sieger und MVP', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 20 });
    expect(nationalRoster(s, 'GER').length).toBe(12);
    const r = playSummerTournament(s, new Rng(3), 2027)!;
    expect(r.name).toContain('Weltmeisterschaft');
    expect(r.field.length).toBe(16);
    expect(r.winner).toBeTruthy(); expect(r.mvp).toBeTruthy();
    expect(s.players[r.mvp!.id].intl?.medals.length).toBe(1); expect(s.players[r.mvp!.id].intl!.caps).toBeGreaterThan(0);
    expect(playSummerTournament(s, new Rng(3), 2026)).toBeNull(); // kein Turnier
    expect(playSummerTournament(s, new Rng(3), 2029)!.field.every(n => n !== 'USA')).toBe(true); // EuroBasket
  });

  it('Nationaltrainer: eigene Nominierung und Turnierbilanz', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 21, natCoach: 'LAT' });
    expect(s.natCoach?.nat).toBe('LAT');
    const pool = nationalPool(s, 'LAT', 24);
    s.natCoach!.squad = pool.slice(-12).map(p => p.id); // bewusst die schwächeren
    const r = playSummerTournament(s, new Rng(4), 2027)!;
    expect(r.field).toContain('LAT');
    expect(r.mine?.games.length).toBeGreaterThan(0);
    expect(r.mine!.squad.some(id => pool.slice(-12).some(p => p.id === id))).toBe(true);
    expect(s.natCoach!.squad).toBeUndefined();
    expect(s.inbox.some(m => m.from === 'Verband')).toBe(true);
    expect(s.inbox.some(m => m.subject.startsWith('Bewertung') || m.subject.startsWith('❌'))).toBe(true);
  });

  it('Nationaltrainer: Entlassung bei verfehltem Ziel und wenig Vertrauen', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 22, natCoach: 'FRA' });
    s.natCoach!.confidence = 26;
    const pool = nationalPool(s, 'FRA', 40); s.natCoach!.squad = pool.slice(-12).map(p => p.id);
    let fired = false;
    for (let i = 0; i < 6 && !fired; i++) { s.intl = []; if (!s.natCoach) break; s.natCoach.confidence = 26; s.natCoach.squad = pool.slice(-12).map(p => p.id); playSummerTournament(s, new Rng(10 + i), 2027); fired = !s.natCoach; }
    expect(fired).toBe(true);
    expect(s.natFired?.[0].nat).toBe('FRA');
  });

  it('Doppelbelastung: Bayern spielt EuroLeague und BBL ohne Terminkollision', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 30 });
    const g = s.games.filter(x => x.home === 'el-muc' || x.away === 'el-muc');
    expect(g.filter(x => x.league === 'EL').length).toBe(38);
    expect(g.filter(x => x.league === 'BBL' && !x.cup).length).toBe(34);
    const days = g.map(x => x.day); expect(new Set(days).size).toBe(days.length);
    expect(standings(s, 'BBL').some(r => r.team.id === 'el-muc')).toBe(true);
  });

  it('NBA-Aprons begrenzen Trades', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 8 });
    const me = teamPlayers(s, 'nba-bos').filter(p => !p.youth && p.contract).sort((a, b) => (a.contract!.salary) - (b.contract!.salary));
    // Payroll künstlich über den First Apron heben
    me[me.length - 1].contract!.salary += apron1(s) - payroll(s, 'nba-bos') + 5e6;
    const other = Object.values(s.teams).find(t => t.leagueId === 'NBA' && t.id !== 'nba-bos')!;
    const theirs = teamPlayers(s, other.id).filter(p => !p.youth && p.contract).sort((a, b) => b.contract!.salary - a.contract!.salary)[0];
    const r = evaluateTrade(s, other.id, { give: [me[0].id], get: [theirs.id], givePicks: [], getPicks: [], fee: 0 });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('Apron');
  });
});

import { createSim } from '../src/engine/sim';
import { prepareGame } from '../src/world/season';
describe('Live-Spiel', () => {
  it('schrittweise spielbar mit Auszeit, Wechsel und Taktik-Änderung', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const p = prepareGame(s, g, new Rng(1));
    const c = createSim(p.A, p.B, { ...p.opts, rng: new Rng(2), record: true });
    const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
    for (let i = 0; i < 30; i++) c.step();
    expect(c.viz.length).toBeGreaterThan(10);
    expect(c.timeout(me)).toBe(true);
    const st = c.state();
    c.manual(me, true);
    expect(c.sub(me, st.court[me][0].id, st.bench[me].find(b => !b.out)!.id)).toBe(true);
    c.setTactics(me, { defense: 'zone', pace: 2 });
    expect(c.state().tac[me].defense).toBe('zone');
    while (!c.step()) { /* */ }
    const r = c.result();
    expect(r.score[0]).toBeGreaterThan(40); expect(r.score[0]).not.toBe(r.score[1]);
  });
  it('Halbzeitansprache nur einmal und nur in der Pause', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const p = prepareGame(s, g, new Rng(1));
    const c = createSim(p.A, p.B, { ...p.opts, rng: new Rng(2), record: true });
    const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
    expect(c.speech(me, 'calm').ok).toBe(false);
    while (c.state().q < 3) c.step();
    const r = c.speech(me, 'demand');
    expect(r.ok).toBe(true);
    expect(c.speech(me, 'praise').ok).toBe(false);
    expect(c.peek().pbp.some(e => e.text.startsWith('Halbzeitansprache'))).toBe(true);
  });
  it('Hitzköpfe bekommen Technische Fouls, ruhige kaum', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const techs = (temper: number) => { let n = 0; for (let i = 0; i < 6; i++) {
      const p = prepareGame(s, g, new Rng(1));
      for (const pl of [...p.A.players, ...p.B.players]) pl.hidden.temperament = temper;
      const c = createSim(p.A, p.B, { ...p.opts, rng: new Rng(10 + i), record: true });
      while (!c.step()) { /* */ }
      n += c.result().pbp.filter(e => e.kind === 'tech').length; } return n; };
    const calm = techs(10), hot = techs(99);
    for (const pl of Object.values(s.players)) pl.hidden.temperament = 50;
    expect(hot).toBeGreaterThan(calm + 3);
  });
  it('Platzverweis führt zu einem Spiel Sperre', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const p = teamPlayers(s, 'el-muc').sort((a, b) => b.ovr - a.ovr)[0];
    p.suspended = 1;
    const g = nextUserGame(s)!;
    while (!g.played) advanceDay(s);
    expect(p.suspended).toBeUndefined();
    expect(p.stats.every(x => x.s.gp === 0)).toBe(true);
  });
  it('Closing Lineup steht in knappen Schlussphasen auf dem Feld', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
    let used = 0;
    for (let i = 0; i < 12; i++) {
      const p = prepareGame(s, g, new Rng(1));
      const side = me === 0 ? p.A : p.B;
      const closers = side.players.slice().sort((a, b) => a.ovr - b.ovr).slice(0, 5).map(x => x.id); // bewusst die Schwächsten
      const mirror = { ...side, players: side.players.map(x => ({ ...x })) }; // gleich starker Gegner, damit es knapp wird
      side.team = { ...side.team, tactics: { ...side.team.tactics, closers } };
      const c = me === 0 ? createSim(side, mirror, { ...p.opts, rng: new Rng(30 + i), record: true }) : createSim(mirror, side, { ...p.opts, rng: new Rng(30 + i), record: true });
      while (!c.step()) { /* */ }
      if (c.result().coach.some(x => x.side === me && x.text.startsWith('Closing'))) used++;
    }
    expect(used).toBeGreaterThan(0);
  });
  it('Hack-a-Player schickt den Gefoulten oft an die Linie', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1, opp = (1 - me) as 0 | 1;
    const run = (hack: boolean) => { const p = prepareGame(s, g, new Rng(1)); const c = createSim(p.A, p.B, { ...p.opts, rng: new Rng(5), record: true });
      const target = c.state().court[opp][4].id; if (hack) c.setTactics(me, { hack: target });
      while (!c.step()) { /* */ } return c.result().box[opp].find(b => b.id === target)!.fta; };
    expect(run(true)).toBeGreaterThan(run(false) + 10);
  });
  it('Spieler-Anweisungen verändern Wurfanzahl und Wurfauswahl', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
    const run = (ins?: 'more' | 'three') => { let fga = 0, tpa = 0; for (let i = 0; i < 6; i++) {
      const p = prepareGame(s, g, new Rng(1)); const side = me === 0 ? p.A : p.B;
      const c0 = createSim(p.A, p.B, { ...p.opts, rng: new Rng(9) }); const target = c0.state().court[me][1].id;
      if (ins) side.team = { ...side.team, tactics: { ...side.team.tactics, instr: { [target]: ins } } };
      const c = createSim(p.A, p.B, { ...p.opts, rng: new Rng(40 + i) }); while (!c.step()) { /* */ }
      const b = c.result().box[me].find(x => x.id === target)!; fga += b.fga; tpa += b.tpa; } return { fga, tpa }; };
    const base = run(), more = run('more'), three = run('three');
    expect(more.fga).toBeGreaterThan(base.fga);
    expect(three.tpa).toBeGreaterThan(base.tpa);
  });
  it('angesagter Spielzug und Uhr-Management wirken', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!;
    while (s.day < g.day) advanceDay(s);
    const mk = () => { const p = prepareGame(s, g, new Rng(1)); return createSim(p.A, p.B, { ...p.opts, rng: new Rng(2), record: true }); };
    const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
    // Spielzug: der nächste eigene Halbfeld-Angriff ist ein Post-up
    const c = mk();
    c.callPlay(me, 'post');
    for (let i = 0; i < 60 && c.state().call[me]; i++) c.step();
    expect(c.state().call[me]).toBeUndefined();
    expect(c.peek().pbp.some(e => e.text.startsWith('Angesagter Spielzug: '))).toBe(true);
    // Uhr runterspielen: deutlich weniger eigene Angriffe als schnell abschließen
    const poss = (m: 'hold' | 'fast') => { const x = mk(); x.clock(me, m); while (!x.step()) { /* */ } return x.result().poss[me]; };
    expect(poss('hold')).toBeLessThan(poss('fast') - 15);
  });
});

import { finishPress } from '../src/world/press';
describe('Pressekonferenz', () => {
  it('wird nach Spielen angesetzt und wirkt auf Fans/Moral/Medien', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 11 });
    let n = 0;
    while (!s.press?.open && n++ < 120) advanceDay(s);
    expect(s.press?.open).toBeTruthy();
    const c = s.press!.open!;
    expect(c.questions.length).toBeGreaterThan(0);
    for (const q of c.questions) q.picked = 0;
    const done = finishPress(s)!;
    expect(done.done).toBe(true);
    expect(done.headline).toBeTruthy();
    expect(s.press!.past[0].id).toBe(c.id);
    expect(s.press!.open).toBeUndefined();
  });
});

import { goalStatus, budgetTalk } from '../src/world/board';
describe('Vorstand', () => {
  it('setzt Saisonziele und führt Budgetgespräche', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 5 });
    expect(s.board.goals?.length).toBeGreaterThanOrEqual(3);
    for (const g of s.board.goals!) expect(goalStatus(s, g).progress).toBeTruthy();
    const b0 = s.teams[s.userTeamId].finances.budget;
    const r = budgetTalk(s, 5);
    expect(budgetTalk(s, 20)).toBe(r); // nur einmal pro Saison
    if (r.ok) expect(s.teams[s.userTeamId].finances.budget).toBeGreaterThan(b0);
  });
});

describe('Highlight des Spieltags', () => {
  it('wird je Liga und Spieltag gemerkt', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 9 });
    for (let i = 0; i < 20; i++) advanceDay(s);
    expect((s.highlights ?? []).length).toBeGreaterThan(0);
    const h = s.highlights![0];
    expect(h.title).toBeTruthy(); expect(s.players[h.pid]).toBeTruthy();
    const days = new Set(s.highlights!.map(x => `${x.day}|${x.league}`));
    expect(days.size).toBe(s.highlights!.length);
  });
});

describe('Fan-Netz', () => {
  it('reagiert auf Neuzugänge', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 12 });
    advanceDay(s);
    const other = Object.values(s.players).find(p => p.teamId && p.teamId !== s.userTeamId && !p.youth)!;
    other.teamId = s.userTeamId;
    advanceDay(s);
    expect(s.social!.feed.some(p => p.playerId === other.id || p.text.includes(other.lastName))).toBe(true);
  });
});

describe('Entscheidende Szene', () => {
  it('wird bei eigenen Spielen gespeichert und passt zum Ergebnis', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 21 });
    for (let i = 0; i < 30; i++) advanceDay(s);
    const mine = s.games.filter(g => g.played && (g.home === s.userTeamId || g.away === s.userTeamId));
    expect(mine.length).toBeGreaterThan(2);
    for (const g of mine) {
      if (g.cup) continue;
      const k = g.key!; expect(k).toBeTruthy();
      expect(k.on[0].length).toBe(5); expect(k.on[1].length).toBe(5);
      expect(k.ev.shooter).toBeTruthy();
      const win = g.score![0] > g.score![1] ? 0 : 1;
      expect(k.ev.side).toBe(win);
      expect(k.after[0] + k.after[1]).toBeLessThanOrEqual(g.score![0] + g.score![1]);
    }
    const others = s.games.filter(g => g.played && g.home !== s.userTeamId && g.away !== s.userTeamId);
    expect(others.every(g => !g.key)).toBe(true);
  });
});

describe('Nationale Ligen', () => {
  it('EuroLeague-Clubs spielen ihre nationale Liga mit Tabelle, ohne Terminkollision', () => {
    const s = newGame({ teamId: 'el-mad', gmName: 'T', seed: 4 });
    expect(s.leagues.ACB).toBeTruthy();
    expect(s.teams['el-mad'].domestic).toBe('ACB');
    const acb = Object.values(s.teams).filter(t => t.leagueId === 'ACB' || t.domestic === 'ACB');
    expect(acb.length).toBe(18);
    const mine = s.games.filter(g => g.home === 'el-mad' || g.away === 'el-mad');
    expect(mine.filter(g => g.league === 'ACB').length).toBe(34);
    const days = mine.map(g => g.day);
    expect(new Set(days).size).toBe(days.length);
    for (let i = 0; i < 40; i++) advanceDay(s);
    const st = standings(s, 'ACB');
    expect(st.length).toBe(18);
    expect(st.some(r => r.w + r.l > 0)).toBe(true);
  });
});

describe('Ultimatum des Vorstands', () => {
  it('wird bei wenig Vertrauen gestellt und nach den Spielen ausgewertet', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 13 });
    s.board.confidence = 15;
    let n = 0;
    while (n++ < 80 && !(s.board.ultimatum?.done)) { advanceDay(s); if (s.board.confidence > 15 && !s.board.ultimatum) s.board.confidence = 15; }
    const u = s.board.ultimatum!;
    expect(u).toBeTruthy();
    expect(u.done).toBeTruthy();
    expect(u.played).toBeLessThanOrEqual(u.games);
    expect(s.inbox.some(m => m.subject.includes('Ultimatum'))).toBe(true);
  }, 20000);
});

describe('Strenge des Vorstands', () => {
  const lose = (s: ReturnType<typeof newGame>, n: number) => { for (let i = 0; i < n; i++) ultimatumAfterGame(s, false); };
  it('Streng: verfehltes Ultimatum = sofortige Entlassung, neuer Klub mitten in der Saison', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 14, strict: 'strict' });
    for (let i = 0; i < 20; i++) advanceDay(s);
    s.board.confidence = 28;
    lose(s, 1); expect(s.board.ultimatum).toBeTruthy();
    lose(s, 5);
    expect(s.fired).toBe(true);
    expect(s.board.firedMid).toBe(s.season);
    const to = s.jobOffers![0].teamId;
    acceptJob(s, to);
    expect(s.userTeamId).toBe(to);
    expect(s.fired).toBe(false);
    expect(s.board.strict).toBe('strict');
    expect(s.board.goals?.length).toBeGreaterThan(1);
    for (let i = 0; i < 10; i++) advanceDay(s);
    expect(s.teams['bbl-bam'].human).toBe(false);
  }, 60000);
  it('Normal: erst letzte Warnung, Entlassung erst unter 6 %', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 14 });
    s.board.confidence = 20; lose(s, 1); lose(s, 3);
    expect(s.board.ultimatum?.done).toBe('fail');
    expect(s.fired).toBeFalsy();
    s.board.confidence = 5; lose(s, 1);
    expect(s.fired).toBe(true);
  });
  it('Geduldig: kein Rauswurf während der Saison, Verluste kleiner', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 14, strict: 'easy' });
    s.board.confidence = 20; lose(s, 1);
    expect(s.board.ultimatum).toBeFalsy();
    s.board.confidence = 10; lose(s, 1); lose(s, 6);
    expect(s.board.ultimatum?.done).toBe('fail');
    s.board.confidence = 2; lose(s, 3);
    expect(s.fired).toBeFalsy();
    expect(boardDelta(s, -10)).toBe(-6);
  });
});

describe('Load Management bei Doppelbelastung', () => {
  it('schont nur in der nationalen Hauptrunde, wenn eingeschaltet', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 15 });
    const t = s.teams['el-muc'];
    const mine = s.games.filter(g => g.home === t.id || g.away === t.id).slice(0, 30);
    expect(mine.every(g => restedToday(s, t.id, g).length === 0)).toBe(true);
    t.tactics.restDomestic = true;
    const dom = mine.filter(g => g.league === 'BBL' && !g.cup), el = mine.filter(g => g.league === 'EL');
    expect(el.every(g => restedToday(s, t.id, g).length === 0)).toBe(true);
    expect(dom.some(g => restedToday(s, t.id, g).length > 0)).toBe(true);
  });
});

describe('Staff-Meeting', () => {
  it('Vorschläge annehmen wirkt, abgelehnte kommen nicht wieder', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 17 });
    const t = s.teams['bbl-bam'];
    const ps = teamPlayers(s, t.id).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr);
    ps[0].born = s.season - 33; ps[1].born = s.season - 32; t.tactics.rest = 'none';
    t.tactics.offense = 'princeton'; t.sysFam = { ...(t.sysFam ?? {}) };
    let adv = staffAdvice(s);
    const rest = adv.find(a => a.key === 'rest');
    expect(rest).toBeTruthy();
    acceptAdvice(s, rest!);
    expect(t.tactics.rest).toBe('b2b');
    adv = staffAdvice(s);
    expect(adv.some(a => a.key === 'rest')).toBe(false);
    const sys = adv.find(a => a.key.startsWith('sys-'));
    if (sys) { dismissAdvice(s, sys); expect(staffAdvice(s).some(a => a.key === sys.key)).toBe(false); expect(t.tactics.offense).toBe('princeton'); }
  });
});

describe('Scouting-Bericht', () => {
  it('liefert System, Form und Auffälligkeiten', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 18 });
    for (let i = 0; i < 60; i++) advanceDay(s);
    const g = nextUserGame(s)!; const opp = g.home === 'bbl-bam' ? g.away : g.home;
    const r = scoutReport(s, g, opp);
    expect(r.system.length).toBeGreaterThan(2);
    expect(r.form.length).toBeGreaterThan(0);
    expect(r.thin).toBe(false);
    expect(r.tip.length).toBeGreaterThan(10);
  }, 60000);
});

describe('Gehirnerschütterungs-Protokoll', () => {
  it('stufenweise Rückkehr, frühestens nach 5 Tagen, nicht verfügbar während des Protokolls', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 19 });
    const p = teamPlayers(s, 'bbl-bam').filter(x => !x.youth).sort((a, b) => b.ovr - a.ovr)[0];
    p.injury = { name: CONCUSSION, severity: 2, daysOut: 8, gamesOut: 0, protocol: 1 };
    let days = 0;
    while (p.injury && days < 60) { advanceDay(s); days++; if (p.injury) { expect(p.injury.daysOut).toBeGreaterThan(0); expect(injuryLabel(p.injury)).toContain('Protokoll'); } }
    expect(p.injury).toBeNull();
    expect(days).toBeGreaterThanOrEqual(5);
    expect(s.inbox.some(m => m.subject.includes('freigegeben'))).toBe(true);
  }, 60000);
});

describe('Reproduzierbarkeit', () => {
  it('gleicher Seed ergibt die gleiche Saison', () => {
    const run = () => { const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 21 }); for (let i = 0; i < 70; i++) advanceDay(s); return s.games.filter(g => g.played).map(g => `${g.id}:${g.score!.join('-')}`).join(','); };
    expect(run()).toBe(run());
  }, 120000);
});

describe('Nationale Pokale', () => {
  it('Final Eight mit Sieger, ohne Terminkollision', () => {
    const s = newGame({ teamId: 'el-mad', gmName: 'T', seed: 11 });
    const end = dayOfDate(s, s.season, 2, 28);
    while (s.day < end) advanceDay(s);
    const h = s.natCupHistory ?? [];
    expect(h.length).toBe(8);
    const cg = s.games.filter(g => g.cup?.includes('Final Eight'));
    expect(cg.length).toBe(56);
    for (const g of cg) expect(s.games.filter(x => x !== g && x.day === g.day && [x.home, x.away].some(t => t === g.home || t === g.away)).length).toBe(0);
  }, 120000);
});

describe('Trade-Deadline-Tag', () => {
  it('Welle von Deals am Deadline-Tag, Noten, danach keine Trades mehr; eigene Trades im Protokoll', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 23 });
    const other = Object.values(s.teams).find(t => t.leagueId === 'BBL' && t.id !== 'bbl-bam')!;
    const mine = teamPlayers(s, 'bbl-bam').filter(p => !p.youth).sort((a, b) => a.ovr - b.ovr)[0];
    const theirs = teamPlayers(s, other.id).filter(p => !p.youth).sort((a, b) => a.ovr - b.ovr)[0];
    for (let i = 0; i < 20; i++) advanceDay(s);
    executeTrade(s, other.id, { give: [mine.id], get: [theirs.id], givePicks: [], getPicks: [], fee: 0 });
    expect(s.deals![0].user).toBe(true);
    expect(s.deals![0].a.gets[0].id).toBe(theirs.id);
    const dl = deadlineDay(s, 'BBL');
    while (s.day < dl) advanceDay(s);
    expect(deadlineStatus(s).left).toBe(0);
    expect(s.inbox.some(m => m.subject.includes('Deadline-Tag') && m.action?.route === '#/deadline')).toBe(true);
    while (s.day <= dl + 5) advanceDay(s);
    const bbl = seasonDeals(s, 'BBL');
    const wave = bbl.filter(d => d.day >= dl - 1 && d.day <= dl);
    expect(wave.length).toBeGreaterThanOrEqual(1);
    expect(bbl.every(d => d.day <= dl)).toBe(true);
    for (const d of bbl) for (const side of [d.a, d.b]) expect(['A', 'B+', 'B', 'C', 'D', 'F']).toContain(side.grade);
    // Käufer bekommt im Deadline-Deal einen Routinier
    const dd = wave.find(d => !d.user)!;
    expect(dd.a.gets[0].age).toBeGreaterThanOrEqual(27);
  }, 120000);
});

describe('Fantasy-Draft', () => {
  it('verteilt alle Kader neu, Schlange, KI bis zum Nutzer, danach spielbar', () => {
    for (const teamId of ['bbl-bam', 'nba-bos']) {
      const s = newGame({ teamId, gmName: 'T', seed: 29, fantasy: true });
      const f = s.fantasy!;
      const lg = s.teams[teamId].leagueId;
      expect(teamPlayers(s, teamId).filter(p => !p.youth).length).toBe(0);
      expect(freeAgents(s).some(p => p.fpool)).toBe(false);
      // Schlange: letzter der ersten Runde ist erster der zweiten
      expect(onClock(s, f.order.length - 1)).toBe(onClock(s, f.order.length));
      autoDraft(s);
      expect(onClock(s)).toBe(teamId);
      const best = available(s).filter(p => !blockReason(s, teamId, p)).sort((a, b) => b.ovr - a.ovr)[0];
      expect(draftPlayer(s, teamId, best.id)).toBe(true);
      expect(best.teamId).toBe(teamId);
      autoDraft(s, true);
      expect(f.done).toBe(true);
      const teams = Object.values(s.teams).filter(t => t.leagueId === lg);
      for (const t of teams) expect(teamPlayers(s, t.id).filter(p => !p.youth).length).toBe(f.rounds);
      expect(new Set(f.picks.map(x => x.player)).size).toBe(f.picks.length);
      if (lg === 'NBA') for (const t of teams) expect(payroll(s, t.id)).toBeLessThan(apron2(s) * 1.1);
      expect(s.inbox.some(m => m.subject === 'Fantasy-Draft abgeschlossen')).toBe(true);
      for (let i = 0; i < 50; i++) advanceDay(s);
      expect(s.games.some(g => g.played && (g.home === teamId || g.away === teamId))).toBe(true);
    }
  }, 120000);
});

describe('Analyse', () => {
  it('Fünfer und Wurfzonen passen zu den Boxscores', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 31 });
    for (let i = 0; i < 60; i++) advanceDay(s);
    const a = s.analytics!;
    expect(a.games).toBeGreaterThan(3);
    const mine = s.games.filter(g => g.played && (g.home === 'bbl-bam' || g.away === 'bbl-bam'));
    expect(a.games).toBe(mine.length);
    const sec = Object.values(a.lineups).reduce((x, l) => x + l.sec, 0);
    expect(sec / a.games).toBeGreaterThan(40 * 60 * 0.9);
    const pts = Object.values(a.lineups).reduce((x, l) => x + l.pf, 0);
    const real = mine.reduce((x, g) => x + g.score![g.home === 'bbl-bam' ? 0 : 1], 0);
    expect(Math.abs(pts - real)).toBeLessThanOrEqual(real * 0.02);
    const fga = Object.values(a.team).reduce((x, z) => x + z![0], 0);
    expect(fga / a.games).toBeGreaterThan(50);
    expect(lineupRows(s, 1).length).toBeGreaterThan(0);
  }, 60000);
});

describe('Mentoring', () => {
  it('guter Mentor hebt Work Ethic des Schützlings, schlechter senkt die Einstellung', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 37 });
    const ps = teamPlayers(s, 'bbl-bam');
    const vets = ps.filter(p => !canMentor(s, p));
    const kids = ps.filter(p => !canBeMentee(s, p));
    expect(vets.length).toBeGreaterThan(1); expect(kids.length).toBeGreaterThan(1);
    const good = vets[0], bad = vets[1], y1 = kids[0], y2 = kids[1];
    Object.assign(good.ratings, { leadership: 90, workEthic: 92 }); good.hidden.professionalism = 90; good.hidden.ego = 30;
    Object.assign(bad.ratings, { leadership: 30, workEthic: 30 }); bad.hidden.professionalism = 20; bad.hidden.ego = 30;
    y1.ratings.workEthic = 50; y2.hidden.professionalism = 60;
    expect(assignMentor(s, good.id, y1.id).ok).toBe(true);
    expect(assignMentor(s, bad.id, y2.id).ok).toBe(true);
    expect(assignMentor(s, good.id, y2.id).ok).toBe(false);
    const pro2 = y2.hidden.professionalism;
    for (let i = 0; i < 12; i++) weeklyMentoring(s);
    expect(y1.ratings.workEthic).toBeGreaterThan(51);
    expect(y1.ratings.workEthic).toBeLessThanOrEqual(92);
    expect(y2.hidden.professionalism).toBeLessThan(pro2);
    expect(s.inbox.some(m => m.subject.startsWith('Mentoring'))).toBe(true);
  });
});

describe('Medizin', () => {
  it('Risiko steigt mit Müdigkeit, geschonter Spieler fehlt genau ein Spiel', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 41 });
    const star = teamPlayers(s, 'bbl-bam').filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr)[0];
    const r0 = injuryRisk(s).find(r => r.p.id === star.id)!.perGame;
    star.fitness = 70;
    const r1 = injuryRisk(s).find(r => r.p.id === star.id)!.perGame;
    expect(r1).toBeGreaterThan(r0 * 1.2);
    star.fitness = 100;
    toggleRestNext(s, star.id);
    const g = nextUserGame(s)!;
    expect(activeRoster(s, 'bbl-bam', g).some(p => p.id === star.id)).toBe(false);
    while (!g.played) advanceDay(s);
    expect(s.restNext).toEqual([]);
    const box = s.stored[g.id].box[g.home === 'bbl-bam' ? 0 : 1];
    expect(box.some(b => b.id === star.id)).toBe(false);
    const levels = injuryRisk(s).map(r => r.level);
    expect(levels.filter(l => l === 'hoch').length).toBeLessThan(levels.length / 2);
  }, 60000);
});

describe('Playoff-Serienchance', () => {
  it('Heimrecht und Spielstand wirken richtig', () => {
    expect(seriesOdds({ bestOf: 7, winsA: 0, winsB: 0 }, 0.5, 0.5)).toBeCloseTo(0.5, 5);
    expect(seriesOdds({ bestOf: 7, winsA: 0, winsB: 0 }, 0.56, 0.44)).toBeGreaterThan(0.5);
    expect(seriesOdds({ bestOf: 7, winsA: 3, winsB: 0 }, 0.5, 0.5)).toBeCloseTo(15 / 16, 5);
    expect(seriesOdds({ bestOf: 5, winsA: 2, winsB: 2 }, 0.6, 0.4)).toBeCloseTo(0.6, 5);
    expect(homeA(7, 6)).toBe(true); expect(homeA(7, 2)).toBe(false);
  });
});

describe('Playoff-Vorschau', () => {
  it('nächstes Playoffspiel ist vorab sichtbar und behält den Matchplan', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 3 });
    let guard = 0;
    while (!pendingPlayoffGame(s) && !allLeaguesDone(s) && guard++ < 400) advanceDay(s);
    const pg = pendingPlayoffGame(s);
    expect(pg).not.toBeNull();
    if (!pg) return;
    const lg = s.leagues[pg.league];
    const opp = pg.home === 'el-muc' ? pg.away : pg.home;
    const star = teamPlayers(s, opp).sort((a, b) => b.ovr - a.ovr)[0];
    s.gamePlan = { gameId: pg.id, stop: star.id };
    const se = lg.playoffs!.series.find(x => x.id === pg.playoff!.seriesId)!;
    const n = se.games.length;
    while (se.games.length === n) advanceDay(s);
    const real = s.games.find(g => g.id === se.games[n])!;
    // Das eigene Serienspiel wird zu Tagesbeginn angelegt (für Live-Spiele) und erst danach gespielt
    while (!real.played) advanceDay(s);
    expect(real.plan).toBe(star.id);
  }, 120000);
});

describe('Probetraining', () => {
  it('nur NBA ab April, begrenzte Plätze, danach genaues Potenzial', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 43 });
    const pros = Object.values(s.players).filter(p => p.draftYear).sort((a, b) => b.hidden.potential - a.hidden.potential);
    expect(inviteWorkout(s, pros[0]).ok).toBe(false); // zu früh
    while (s.day < dayOfDate(s, s.season, 4, 1)) advanceDay(s);
    let n = 0;
    for (const p of pros.filter(p => p.hidden.ego < 80)) { if (inviteWorkout(s, p).ok) n++; }
    expect(n).toBe(workoutSlots(s));
    const done = pros.find(p => workoutOf(s, p.id))!;
    const r = potRange(s, done);
    expect(r[1] - r[0]).toBeLessThanOrEqual(2);
    expect(s.inbox.some(m => m.subject.startsWith('Probetraining'))).toBe(true);
    const bbl = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 43 });
    expect(workoutOpen(bbl)).not.toBe('');
  }, 120000);
});

describe('Playoff-Prämie', () => {
  it('senkt das nötige Fixgehalt und wird nur mit Playoffs gezahlt', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 47 });
    const p = teamPlayers(s, 'el-muc').filter(x => !x.youth).sort((a, b) => b.ovr - a.ovr)[2];
    p.morale = 80;
    const ask = 1_000_000;
    const a = negotiate(s, p, ask, 900_000, preferredYears(s, p), false, '€');
    const b = negotiate(s, p, ask, 900_000, preferredYears(s, p), false, '€', undefined, 400_000);
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(true);
    p.contract!.poBonus = 100_000;
    const cash = s.teams['el-muc'].finances.cash;
    let g = 0; while (!allLeaguesDone(s) && g++ < 420) advanceDay(s);
    const made = !!s.leagues.EL.playoffs?.series.some(x => x.round > 0 && (x.a === 'el-muc' || x.b === 'el-muc'));
    const c0 = s.teams['el-muc'].finances.cash;
    enterOffseason(s);
    const m = s.inbox.find(x => x.subject.includes('Playoff-Prämien'));
    expect(m?.subject).toBe(made ? 'Playoff-Prämien ausgezahlt' : 'Keine Playoff-Prämien fällig');
    void cash; void c0;
  }, 120000);
});

describe('Gerüchteküche', () => {
  it('erzeugt Gerüchte mit echten Spielern', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 53 });
    for (let i = 0; i < 90; i++) advanceDay(s);
    const rs = s.rumors ?? [];
    expect(rs.length).toBeGreaterThan(0);
    for (const r of rs) { expect(s.players[r.pid]).toBeTruthy(); expect(r.text.length).toBeGreaterThan(20); }
    expect(rs.some(r => !r.mine)).toBe(true);
  }, 60000);
});

describe('Leihe', () => {
  it('junger Spieler sammelt Spielzeit beim Leihklub und kehrt zurück', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 59 });
    const ps = teamPlayers(s, 'el-muc').filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr);
    let kid = ps.slice(6).find(p => s.season - p.born <= 23);
    if (!kid) { kid = ps[ps.length - 1]; kid.born = s.season - 20; }
    expect(canLoan(s, kid)).toBe('');
    const offers = loanOffers(s, kid);
    expect(offers.length).toBeGreaterThan(0);
    expect(loanOut(s, kid, offers[0].teamId).ok).toBe(true);
    expect(kid.teamId).toBe(offers[0].teamId);
    expect(evaluateTrade(s, offers[0].teamId, { give: [], get: [kid.id], givePicks: [], getPicks: [], fee: 0 }).ok).toBe(false);
    let g = 0; while (!allLeaguesDone(s) && g++ < 420) advanceDay(s);
    const st = kid.stats.filter(x => x.season === s.season && x.teamId === offers[0].teamId);
    expect(st.reduce((a, x) => a + x.s.gp, 0)).toBeGreaterThan(10);
    enterOffseason(s);
    expect(kid.teamId).toBe('el-muc');
    expect(kid.loan).toBeUndefined();
    expect(s.inbox.some(m => m.subject.includes('kehrt von der Leihe zurück'))).toBe(true);
  }, 120000);
});

describe('Testspiele', () => {
  it('vor dem Saisonstart, zählen nicht, bringen Eingespieltheit und Ticketgeld', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 61 });
    expect(canScheduleFriendly(s)).toBe('');
    const opp = Object.values(s.teams).find(t => t.leagueId === 'EL')!.id;
    const d = friendlyDays(s, opp);
    expect(d.length).toBeGreaterThan(0);
    expect(scheduleFriendly(s, opp, d[0], true).ok).toBe(true);
    const g = friendlies(s)[0];
    const sys = s.teams['nba-bos'].tactics.offense ?? 'balanced';
    const fam0 = s.teams['nba-bos'].sysFam?.[sys] ?? 0;
    const cash0 = s.teams['nba-bos'].finances.cash;
    while (!g.played) advanceDay(s);
    expect(standings(s, 'NBA').find(r => r.team.id === 'nba-bos')!.w + standings(s, 'NBA').find(r => r.team.id === 'nba-bos')!.l).toBe(0);
    expect(s.teams['nba-bos'].sysFam?.[sys] ?? 0).toBeGreaterThanOrEqual(fam0);
    expect(s.teams['nba-bos'].finances.cash).toBeGreaterThan(cash0 - 1); // Ticketgeld (monatliche Abrechnung kann dazwischen liegen)
    expect(s.h2h?.[`nba-bos|${opp}`]).toBeUndefined();
  }, 60000);
});

describe('Two-Way', () => {
  it('zählt nicht zum Kader/Cap, spielt hochgezogen mit, Limit und Umwandlung', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 63 });
    const n0 = teamPlayers(s, 'nba-bos').length, pay0 = payroll(s, 'nba-bos');
    const fa = freeAgents(s).filter(p => !twoWayBlock(s, p)).sort((a, b) => b.ovr - a.ovr)[0];
    expect(fa).toBeDefined();
    expect(signTwoWay(s, fa)).toBeNull();
    expect(teamPlayers(s, 'nba-bos').length).toBe(n0);
    expect(payroll(s, 'nba-bos')).toBe(pay0);
    expect(twoWayPlayers(s, 'nba-bos')).toHaveLength(1);
    // stark machen, damit er in die besten 13 kommt
    for (const k of Object.keys(fa.ratings) as (keyof typeof fa.ratings)[]) fa.ratings[k] = 96;
    refreshPlayer(fa);
    expect(activeRoster(s, 'nba-bos').includes(fa)).toBe(false);
    toggleCallUp(s, fa);
    expect(activeRoster(s, 'nba-bos').includes(fa)).toBe(true);
    let guard = 0;
    while (!fa.twoWay!.gp && guard++ < 120) advanceDay(s);
    expect(fa.twoWay!.gp).toBe(1);
    fa.twoWay!.gp = TWO_WAY_GAMES;
    expect(activeRoster(s, 'nba-bos').includes(fa)).toBe(false);
    const ext = teamPlayers(s, 'nba-bos').sort((a, b) => a.ovr - b.ovr)[0];
    if (teamPlayers(s, 'nba-bos').length >= 15) { ext.teamId = null; ext.contract = null; }
    expect(convertTwoWay(s, fa)).toBeNull();
    expect(fa.twoWay).toBeUndefined();
    expect(teamPlayers(s, 'nba-bos').includes(fa)).toBe(true);
  }, 120000);
});

describe('Summer League', () => {
  it('nach dem Draft: 5 Spiele, Statistiken, genauere Scouting-Berichte', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 65 });
    expect(summerOpen(s)).not.toBe('');
    enterOffseason(s);
    expect(summerOpen(s)).toBe('Erst nach dem Draft');
    runDraft(s);
    expect(summerOpen(s)).toBe('');
    expect(playSummerLeague(s)).toBe('');
    expect(s.summer!.games.length).toBe(5);
    expect(s.summer!.rows.length).toBeGreaterThanOrEqual(8);
    const r = s.summer!.rows[0];
    expect(r.pts / r.gp).toBeGreaterThan(3);
    expect(s.scouting.reports[r.id].accuracy).toBeGreaterThanOrEqual(80);
    expect(summerOpen(s)).not.toBe('');
    expect(s.inbox.some(m => m.subject.startsWith('Summer League'))).toBe(true);
  }, 120000);
});

describe('Draft-and-Stash', () => {
  it('gedrafteter Europäer spielt ein Jahr in Europa, Rechte und Rookie-Vertrag bleiben', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 67 });
    enterOffseason(s); runDraft(s);
    let p = teamPlayers(s, 'nba-bos').filter(x => x.contract?.rookie && !x.stats.some(z => z.league === 'NBA' && z.s.gp > 0)).sort((a, b) => b.ovr - a.ovr)[0];
    expect(p).toBeDefined();
    p = p!;
    p.nat = 'ESP'; p.born = s.season - 20;
    expect(canStash(s, p)).toBe('');
    const pay0 = payroll(s, 'nba-bos');
    const rookie = { ...p.contract! };
    const offers = loanOffers(s, p);
    expect(offers.length).toBeGreaterThan(0);
    expect(loanOut(s, p, offers[0].teamId).ok).toBe(true);
    expect(s.teams[p.teamId!].leagueId).not.toBe('NBA');
    expect(payroll(s, 'nba-bos')).toBe(pay0 - rookie.salary);
    returnLoans(s);
    expect(p.teamId).toBe('nba-bos');
    expect(p.contract!.salary).toBe(rookie.salary);
    expect(p.contract!.expires).toBe(rookie.expires + 1);
    p.nat = 'USA';
    expect(canStash(s, p)).not.toBe('');
  }, 120000);
});

describe('Totes Geld', () => {
  it('NBA-Entlassung bleibt auf dem Cap, Stretch verteilt', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 69 });
    const ps = teamPlayers(s, 'nba-bos').filter(p => p.contract && p.contract.expires >= s.season + 1).sort((a, b) => b.contract!.salary - a.contract!.salary);
    const a = ps[0], b = ps[1];
    const pay0 = payroll(s, 'nba-bos');
    const ta = releaseTerms(s, a, false);
    releasePlayer(s, a);
    expect(a.teamId).toBeNull();
    expect(s.teams['nba-bos'].dead).toHaveLength(1);
    expect(Math.abs(payroll(s, 'nba-bos') - pay0)).toBeLessThan(20000); // gleiches Gehalt, nur als totes Geld
    const sal = b.contract!.salary, tb = releaseTerms(s, b, true);
    expect(tb.years).toBe(2 * (b.contract!.expires - s.season + 1) + 1);
    expect(tb.amount).toBeLessThan(sal);
    const before = payroll(s, 'nba-bos');
    releasePlayer(s, b, true);
    expect(payroll(s, 'nba-bos')).toBeLessThan(before);
    expect(ta.until).toBeGreaterThanOrEqual(s.season + 1);
  });
});

describe('Mid-Level-Exception', () => {
  it('ein Topf pro Saison', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 71 });
    const lg = s.leagues.NBA;
    // über den Cap bringen
    const ps = teamPlayers(s, 'nba-bos');
    while (payroll(s, 'nba-bos') < lg.salaryCap + 1_000_000) ps[0].contract!.salary += 5_000_000;
    while (teamPlayers(s, 'nba-bos').length > 12) { const x = teamPlayers(s, 'nba-bos').sort((a, b) => a.ovr - b.ovr)[0]; x.teamId = null; x.contract = null; }
    expect(exceptionsLeft(s).mle).toBe(MLE);
    const fas = freeAgents(s).sort((a, b) => b.ovr - a.ovr);
    let signed = 0;
    for (const p of fas.slice(0, 40)) { const r = signFreeAgent(s, p, 9_000_000, 2); if (r.ok) signed++; if (signed) break; }
    expect(signed).toBe(1);
    expect(exceptionsLeft(s).mle).toBe(MLE - 9_000_000);
    expect(exceptionsLeft(s).tp).toBe(0);
    const again = fas.slice(40).map(p => signFreeAgent(s, p, 9_000_000, 2)).find(r => !r.ok && r.reason.includes('Cap'));
    expect(again).toBeDefined();
  });
});

describe('Draft-Day-Trades', () => {
  it('Pick nach unten tauschen bringt Zukunftspick', () => {
    const s = newGame({ teamId: 'nba-den', gmName: 'T', seed: 5 });
    enterOffseason(s);
    const o = draftOffers(s).find(x => x.kind === 'down');
    expect(o).toBeDefined();
    const before = s.picks.filter(k => k.owner === 'nba-den').length;
    acceptDraftOffer(s, o!.id);
    expect(s.picks.filter(k => k.owner === 'nba-den').length).toBe(before + o!.get.length - o!.give.length);
    expect(draftOrder(s).some(x => x.id === o!.get[0] && x.owner === 'nba-den')).toBe(true);
    runDraft(s);
    expect(teamPlayers(s, 'nba-den').some(p => p.contract?.rookie && p.mood?.includes('Position'))).toBe(true);
  });
});

describe('Konkurrenz in der Free Agency', () => {
  it('andere Klubs bieten mit und heben die Forderung', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 73 });
    enterOffseason(s); runDraft(s); processExpiring(s);
    const fas = freeAgents(s).sort((a, b) => b.ovr - a.ovr).slice(0, 30);
    const withR = fas.filter(p => rivalOffers(s, p).length > 0);
    expect(withR.length).toBeGreaterThan(0);
    for (const p of fas) expect(faAsk(s, p)).toBeGreaterThanOrEqual(askingSalary(s, p, 'NBA') * willingness(s, p, 'nba-bos') - 1);
    const lifted = withR.filter(p => faAsk(s, p) > askingSalary(s, p, 'NBA') * willingness(s, p, 'nba-bos') + 1);
    console.log('FAs mit Konkurrenz', withR.length, 'teurer', lifted.length);
    // während der Saison kein Wettbieten
    s.phase = 'season';
    expect(rivalOffers(s, withR[0])).toHaveLength(0);
  });
});

describe('Scouting-Reise', () => {
  it('Chefscout bereist eine Liga und bringt Wissen und Geheimtipps', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 75 });
    const acb = Object.values(s.players).filter(p => p.teamId && s.teams[p.teamId].leagueId === 'ACB');
    const k0 = knowledge(s, acb[0]);
    expect(startMission(s, 'ACB')).toContain('reist los');
    expect(startMission(s, 'LBA')).toContain('schon');
    const d = missionDays(s);
    for (let i = 0; i <= d; i++) advanceDay(s);
    expect(s.scouting.mission).toBeUndefined();
    expect(knowledge(s, acb[0])).toBeGreaterThan(k0);
    expect(s.inbox.some(m => m.subject === 'Scouting-Reise: Liga ACB' && m.body.includes('Geheimtipps'))).toBe(true);
  });
});

describe('Buyout-Markt', () => {
  it('nach der Deadline lösen schwache Teams Verträge auf, Topteams greifen zu', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 80 });
    const dl = deadlineDay(s, 'NBA');
    let g = 0; while (s.day < dl + 3 && g++ < 400) advanceDay(s);
    const bo = buyoutPlayers(s).filter(p => p.buyout!.league === 'NBA');
    expect(bo.length).toBeGreaterThan(0);
    expect(s.inbox.some(m => m.subject.startsWith('Buyout-Markt'))).toBe(true);
    const p = bo[0];
    expect(faAsk(s, p)).toBeLessThanOrEqual(Math.max(s.leagues.NBA.minSalary, askingSalary(s, p, 'NBA') * willingness(s, p, 'nba-bos') * buyoutFactor(s, p) + 1));
    expect(buyoutFactor(s, p)).toBeLessThan(1.5);
    while (s.day < dl + 9) advanceDay(s);
    expect(buyoutPlayers(s).filter(x => x.buyout!.league === 'NBA').length).toBeLessThan(bo.length);
  }, 120000);
});

describe('Reisestrapazen', () => {
  it('Westküsten-Trip kostet mehr als ein Kurzstreckenspiel', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 5 });
    const g = { id: 'x', day: 100, home: 'nba-por', away: 'nba-bos', league: 'NBA', played: false } as any;
    const far = travelInfo(s, g, 'nba-bos');
    const near = travelInfo(s, { ...g, home: 'nba-nye' }, 'nba-bos');
    expect(far.km).toBeGreaterThan(4000);
    expect(far.tz).toBeGreaterThanOrEqual(3);
    expect(far.pen).toBeGreaterThan(near.pen);
  });
});

describe('Pitch-Gespräch', () => {
  it('passende Argumente senken die Forderung, unpassende nicht', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 83 });
    const fas = freeAgents(s).sort((a, b) => b.ovr - a.ovr).slice(0, 20);
    let better = 0;
    const fs: number[] = [];
    for (const p of fas) {
      const pr = priorities(s, p), st = strengths(s, p);
      const order = (Object.keys(pr) as PitchKey[]).sort((a, b) => pr[b] * (st[b] * 2 - 0.4) - pr[a] * (st[a] * 2 - 0.4));
      const before = faAsk(s, p);
      doPitch(s, p, order.slice(0, 2)); const good = p.pitch!.f; const after = faAsk(s, p);
      p.pitch = undefined;
      doPitch(s, p, order.slice(2)); const bad = p.pitch!.f;
      p.pitch = undefined;
      fs.push(good, bad);
      if (good <= bad) better++;
      if (good < 1 && before > s.leagues.NBA.minSalary * 1.2) expect(after).toBeLessThan(before);
    }
    expect(better).toBe(fas.length);
    console.log('Pitch-Faktoren (beste, schlechteste Wahl):', fs.map(f => f.toFixed(2)).join(' '));
  });
});

describe('Ex-Spieler als Trainer', () => {
  it('kluge Führungsspieler werden nach der Karriere Trainer', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 85 });
    const p = teamPlayers(s, 'el-muc')[0];
    p.ratings.iq = 90; p.ratings.leadership = 90;
    p.stats.push({ season: s.season, teamId: 'el-muc', league: 'EL', playoffs: false, s: { ...p.stats[0]?.s ?? {} as any, gp: 400, pts: 4000, min: 9000, gs: 300, fgm: 1500, fga: 3200, tpm: 300, tpa: 800, ftm: 700, fta: 900, orb: 300, drb: 900, ast: 900, stl: 200, blk: 100, tov: 400, pf: 600, pm: 100 } });
    let c = null;
    for (let i = 0; i < 20 && !c; i++) c = maybeBecomeCoach(s, p, 'el-muc', new Rng(i + 1));
    expect(c).not.toBeNull();
    expect(c!.ex!.team).toBe('el-muc');
    expect(c!.rating).toBeGreaterThan(50);
    expect(s.inbox.some(m => m.subject.includes('will Trainer werden'))).toBe(true);
  });
});

describe('Transaktions-Chronik', () => {
  it('Verpflichtung, Entlassung und Draft landen in der Chronik', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 87 });
    const x = teamPlayers(s, 'nba-bos').sort((a, b) => a.ovr - b.ovr)[0];
    releasePlayer(s, x);
    const fa = freeAgents(s).sort((a, b) => a.ovr - b.ovr)[0];
    signFreeAgent(s, fa, s.leagues.NBA.minSalary * 2, 1);
    enterOffseason(s); runDraft(s);
    const log = s.txlog ?? [];
    expect(log.some(t => t.icon === '✂️' && t.pid === x.id)).toBe(true);
    expect(log.some(t => t.icon === '✍️' && t.pid === fa.id)).toBe(true);
    expect(log.some(t => t.icon === '🎓')).toBe(true);
  });
});

describe('No-Trade-Klausel', () => {
  it('senkt die Forderung, Veto blockt Trades, Klausel erlischt nach einem Trade', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 91 });
    const vet = teamPlayers(s, 'nba-bos').filter(p => s.season - p.born >= 28).sort((a, b) => b.ovr - a.ovr)[0];
    vet.morale = 70; vet.transferListed = false;
    // ohne Klausel knapp zu wenig, mit Klausel reicht es
    const ask = askingSalary(s, vet, 'NBA') * (1.05 - vet.hidden.loyalty / 400) * (vet.morale > 75 ? 0.95 : 1) * 0.95;
    let ok = false, okNtc = false;
    for (const f of [0.97]) { const c = structuredClone(s); const p = c.players[vet.id]; ok = extendContract(c, p, ask * f, 3, false).ok; const c2 = structuredClone(s); okNtc = extendContract(c2, c2.players[vet.id], ask * f, 3, false, undefined, 0, true).ok; }
    expect(okNtc).toBe(true);
    expect(ok).toBe(false);
    vet.contract!.noTrade = true;
    // schwaches Ziel-Team: Veto
    const weak = Object.values(s.teams).filter(t => t.leagueId === 'NBA' && t.id !== 'nba-bos').sort((a, b) => teamPlayers(s, a.id).reduce((x, p) => x + p.ovr, 0) - teamPlayers(s, b.id).reduce((x, p) => x + p.ovr, 0))[0];
    expect(ntcConsent(s, vet, weak.id).ok).toBe(false);
    const r = evaluateTrade(s, weak.id, { give: [vet.id], get: [], givePicks: [], getPicks: [], fee: 0 });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('No-Trade');
    // will er weg, stimmt er zu
    vet.morale = 30;
    expect(ntcConsent(s, vet, weak.id).ok).toBe(true);
    executeTrade(s, weak.id, { give: [vet.id], get: [], givePicks: [], getPicks: [], fee: 0 });
    expect(vet.contract!.noTrade).toBeUndefined();
  });
});

describe('Restricted Free Agency', () => {
  it('Qualifying Offer macht Rookies zu RFAs, Offer Sheet matchen, sonst QO zum Saisonstart', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 93 });
    const ps = teamPlayers(s, 'nba-bos').sort((a, b) => b.ovr - a.ovr);
    const star = ps[1], scrub = ps[ps.length - 1];
    for (const p of [star, scrub]) p.contract = { salary: 3_000_000, expires: s.season, rookie: true };
    enterOffseason(s); runDraft(s);
    processExpiring(s);
    expect(star.rfa?.team).toBe('nba-bos');
    expect(star.teamId).toBeNull();
    expect(scrub.rfa).toBeDefined();
    // KI darf ihn nicht einfach verpflichten, Konkurrenz nur per Offer Sheet
    expect(rivalOffers(s, star)).toEqual([]);
    star.rfa!.sheet ??= { teamId: Object.values(s.teams).find(t => t.leagueId === 'NBA' && t.id !== 'nba-bos')!.id, salary: 20_000_000, years: 4 };
    const sheet = { ...star.rfa!.sheet };
    expect(signFreeAgent(s, star, 25_000_000, 3).ok).toBe(false);
    expect(matchSheet(s, star)).toContain('bleibt');
    expect(star.teamId).toBe('nba-bos');
    expect(star.contract!.salary).toBe(sheet.salary);
    expect(star.contract!.expires).toBe(s.season + sheet.years);
    const sc = scrub.rfa!; delete sc.sheet;
    const n = teamPlayers(s, 'nba-bos').length;
    if (n >= 15) teamPlayers(s, 'nba-bos').filter(p => p.id !== star.id).slice(-1).forEach(p => { p.teamId = null; p.contract = null; });
    startNewSeason(s);
    expect(scrub.teamId).toBe('nba-bos');
    expect(scrub.contract!.salary).toBe(sc.qo);
    expect(scrub.rfa).toBeUndefined();
  }, 30000);
});

describe('Waivers', () => {
  it('günstige Spieler werden geholt und das tote Geld entfällt, teure werden Free Agents', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 95 });
    const ps = teamPlayers(s, 'nba-bos').sort((a, b) => b.ovr - a.ovr);
    const good = ps[4], bad = ps[ps.length - 1];
    good.contract = { salary: s.leagues.NBA.minSalary, expires: s.season + 1 };
    bad.contract = { salary: 40_000_000, expires: s.season + 2 };
    releasePlayer(s, good); releasePlayer(s, bad);
    expect(good.waiver).toBeDefined();
    expect(signFreeAgent(s, good, s.leagues.NBA.minSalary * 3, 1).ok).toBe(false);
    expect(s.teams['nba-bos'].dead!.length).toBe(2);
    s.day += 2; waiverTick(s);
    expect(good.teamId).not.toBeNull();
    expect(good.contract!.salary).toBe(s.leagues.NBA.minSalary);
    expect(bad.teamId).toBeNull();
    expect(bad.waiver).toBeUndefined();
    expect(s.teams['nba-bos'].dead!.map(d => d.pid)).toEqual([bad.id]);
  });
});

describe('Geschützte Picks', () => {
  it('Schutz senkt den Wert und hält den Pick nach der Lotterie beim Originalteam', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 97 });
    const pk = s.picks.find(k => k.owner === 'nba-bos' && k.round === 1 && k.season === s.season)!;
    // eigenen Kader schwächen: Schutz greift wahrscheinlich
    for (const p of teamPlayers(s, 'nba-bos')) p.ovr = 40;
    expect(protChance(s, pk, 14)).toBeGreaterThan(0.8);
    expect(protChance(s, pk, 0)).toBe(0);
    const other = Object.values(s.teams).find(t => t.leagueId === 'NBA' && t.id !== 'nba-bos')!.id;
    executeTrade(s, other, { give: [], get: [], givePicks: [pk.id], getPicks: [], fee: 0, prot: { [pk.id]: 10 } });
    expect(pk.owner).toBe(other); expect(pk.prot).toBe(10);
    applyProtections(s, ['nba-mia', 'nba-bos']);
    expect(pk.owner).toBe('nba-bos');
    expect(pk.prot).toBeUndefined();
    expect(s.inbox.some(m => m.subject.includes('Pick-Schutz'))).toBe(true);
  });
});

describe('Zehn-Tages-Verträge', () => {
  it('ab Januar, zwei Verträge, dann nur noch normal; fest übernehmen', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 99 });
    const fa = freeAgents(s).sort((a, b) => b.ovr - a.ovr)[0];
    const mine = teamPlayers(s, 'nba-bos').sort((a, b) => a.ovr - b.ovr);
    while (teamPlayers(s, 'nba-bos').length >= 15) { const x = mine.shift()!; x.teamId = null; x.contract = null; }
    expect(tenDayBlock(s, fa)).not.toBeNull(); // Vorbereitung: noch nicht
    s.phase = 'season'; s.leagues.NBA.phase = 'regular'; s.day = dayOfDate(s, s.season, 1, 6);
    expect(signTenDay(s, fa)).toBeNull();
    expect(fa.teamId).toBe('nba-bos');
    s.day += 10; tenDayTick(s);
    expect(fa.teamId).toBeNull();
    expect(signTenDay(s, fa)).toBeNull();
    s.day += 10; tenDayTick(s);
    expect(tenDayBlock(s, fa)).toContain('normaler Vertrag');
    const fb = freeAgents(s).filter(p => p.id !== fa.id && !p.draftYear)[0];
    signTenDay(s, fb); convertTenDay(s, fb, true);
    s.day += 20; tenDayTick(s);
    expect(fb.teamId).toBe('nba-bos');
    expect(fb.contract!.expires).toBe(s.season + 1);
  });
});

describe('6+6-Regel', () => {
  it('BBL: höchstens 6 Ausländer im Spieltagskader, EuroLeague ohne Grenze', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 101 });
    const bbl = Object.values(s.teams).find(t => t.leagueId === 'BBL')!;
    const ps = teamPlayers(s, bbl.id).filter(p => !p.youth);
    ps.forEach((p, i) => { p.nat = i < 3 ? 'GER' : 'USA'; p.injury = null; });
    const r = activeRoster(s, bbl.id);
    expect(r.filter(p => p.nat !== 'GER').length).toBe(6);
    expect(r.length).toBe(Math.min(9, ps.length));
    const el = teamPlayers(s, 'el-muc').filter(p => !p.youth); el.forEach(p => { p.nat = 'USA'; p.injury = null; });
    expect(activeRoster(s, 'el-muc').length).toBe(Math.min(12, el.length));
  });
});

describe('Härtefall-Ausnahme', () => {
  it('bei 4 Langzeitverletzten geht ein 16. Spieler schon vor Januar', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 103 });
    s.phase = 'season'; s.leagues.NBA.phase = 'regular'; s.day = dayOfDate(s, s.season - 1, 11, 20);
    const ps = teamPlayers(s, 'nba-bos');
    expect(ps.length).toBe(15);
    const fa = freeAgents(s).sort((a, b) => b.ovr - a.ovr)[0];
    expect(tenDayBlock(s, fa)).not.toBeNull();
    for (const p of ps.slice(0, 4)) p.injury = { name: 'Bänderriss', gamesOut: 10, daysOut: 20, severity: 2 };
    expect(hardship(s)).toBe(true);
    expect(signTenDay(s, fa)).toBeNull();
    expect(teamPlayers(s, 'nba-bos').length).toBe(16);
    const fb = freeAgents(s).filter(p => p.id !== fa.id)[0];
    expect(tenDayBlock(s, fb)).toContain('max. 16');
  });
});

describe('Staff-Verträge', () => {
  it('auslaufende Verträge enden in der Offseason, verlängerte bleiben', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 105 });
    const mine = Object.values(s.coaches).filter(c => c.teamId === 'el-muc');
    const [a, b] = mine;
    a.expires = s.season; b.expires = s.season;
    expect(staffExpiring(s, a)).toBe(true);
    extendStaff(s, b);
    expect(staffExpiring(s, b)).toBe(false);
    for (const c of mine.slice(2)) c.expires = s.season + 2;
    enterOffseason(s); processExpiring(s);
    expect(a.teamId).toBeNull();
    expect(b.teamId).toBe('el-muc');
    expect(s.inbox.some(m => m.subject === `${a.name} verlässt den Klub`)).toBe(true);
  });
});

describe('Farmteam', () => {
  it('G League fehlt im NBA-Kader, Doppellizenz bleibt im BBL-Kader', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 107 });
    const young = teamPlayers(s, 'nba-bos').find(p => !farmBlock(s, p))!;
    expect(young).toBeDefined();
    toggleFarm(s, young);
    expect(young.farm).toBe(true);
    expect(activeRoster(s, 'nba-bos').some(p => p.id === young.id)).toBe(false);
    const vet = teamPlayers(s, 'nba-bos').find(p => farmBlock(s, p))!;
    expect(toggleFarm(s, vet)).toContain('höchstens 3');
    const b = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 108 });
    const y = teamPlayers(b, 'bbl-bam').filter(p => !p.youth).sort((p, q) => q.ovr - p.ovr)[3]; y.born = b.season - 21;
    toggleFarm(b, y); y.fitness = 100; y.injury = null;
    expect(activeRoster(b, 'bbl-bam').some(p => p.id === y.id)).toBe(true);
    weeklyFarm(b);
    expect(y.fitness).toBe(96);
  });
});

describe('Abwerbeversuche', () => {
  it('Klub fragt nach gutem Trainer; halten, verkaufen, ablehnen', () => {
    for (const pick of [0, 1, 2]) {
      const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 109 });
      s.phase = 'season';
      const c = Object.values(s.coaches).find(x => x.teamId === 'bbl-bam' && x.role === 'head')!;
      c.rating = 95;
      for (let i = 0; i < 400 && !s.inbox.some(m => m.event?.kind === 'poach'); i++) weeklyPoach(s, new Rng(i));
      const m = s.inbox.find(m => m.event?.kind === 'poach')!;
      expect(m).toBeDefined();
      const cash = s.teams['bbl-bam'].finances.cash, sal = c.salary;
      resolveEvent(s, m, pick);
      if (pick === 0) { expect(c.salary).toBeGreaterThan(sal); expect(c.teamId).toBe('bbl-bam'); }
      if (pick === 1) { expect(c.teamId).not.toBe('bbl-bam'); expect(s.teams['bbl-bam'].finances.cash).toBeGreaterThan(cash); }
      if (pick === 2) { expect(c.noExt).toBe(s.season); expect(extendStaff(s, c)).toContain('nicht verlängern'); }
    }
  });
});

describe('Europapokal', () => {
  it('16 Klubs ohne EuroLeague-Teams, Achtelfinale ausgelost', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 111 });
    expect(s.euro!.teams.length).toBe(16);
    expect(s.euro!.teams.some(id => s.teams[id].leagueId === 'EL')).toBe(false);
    expect(s.euro!.teams.filter(id => s.teams[id].leagueId === 'BBL').length).toBeGreaterThanOrEqual(3);
    expect(s.games.filter(g => g.cup?.startsWith('Europapokal')).length).toBe(8);
  });
});

describe('Namensrechte', () => {
  it('Deal benennt die Halle um, bringt Geld und läuft aus', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 113 });
    const t = s.teams['bbl-bam']; const orig = t.arena, mood = t.fanMood;
    const offers = namingOffers(s);
    expect(offers.length).toBe(3);
    expect(offers[0].perYear).toBeGreaterThan(offers[2].perYear);
    acceptNaming(s, offers[0]);
    expect(t.arena).toBe(`${offers[0].sponsor} Arena`);
    expect(t.fanMood).toBe(mood - 6);
    expect(namingOffers(s).length).toBe(0);
    s.season = t.naming!.until; namingExpiry(s);
    expect(t.arena).toBe(orig);
  });
});

describe('Maximalgehalt', () => {
  it('Stufen nach Dienstjahren, Supermax nach Auszeichnung, Angebot darüber verboten', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 115 });
    const cap = s.leagues.NBA.salaryCap;
    const p = teamPlayers(s, 'nba-bos').sort((a, b) => b.ovr - a.ovr)[0];
    p.born = s.season - 24;
    expect(maxSalary(s, p).pct).toBe(0.25);
    p.born = s.season - 29;
    expect(maxSalary(s, p).pct).toBe(0.3);
    expect(supermaxEligible(s, p)).toBe(false);
    (s.awards ??= []).push({ season: s.season - 1, league: 'NBA', award: 'MVP', playerId: p.id, name: '', teamId: 'nba-bos', line: '' });
    expect(maxSalary(s, p, true).pct).toBe(0.35);
    expect(maxSalary(s, p, false).pct).toBe(0.3);
    expect(askingSalary(s, p, 'NBA')).toBeLessThanOrEqual(Math.round(cap * 0.35 / 10000) * 10000);
    p.morale = 80;
    expect(extendContract(s, p, cap * 0.4, 3).reason).toContain('Maximalgehalt');
  });
});

describe('Big Board', () => {
  it('eigene Picks ohne Wunsch ziehen den höchsten verfügbaren Spieler des Boards', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 67 });
    enterOffseason(s);
    const pros = draftProspects(s).sort((a, b) => a.hidden.potential - b.hidden.potential);
    const weak = pros[0], weak2 = pros[1];
    toggleBoard(s, weak2.id); toggleBoard(s, weak.id);
    moveBoard(s, weak.id, -1);
    expect(boardIds(s)).toEqual([weak.id, weak2.id]);
    expect(autoPick(s)!.id).toBe(weak.id);
    const own = draftOrder(s).filter(o => o.owner === 'nba-bos');
    runDraft(s);
    expect(weak.teamId).toBe(own.length ? 'nba-bos' : weak.teamId);
    if (own.length > 1) expect(weak2.teamId).toBe('nba-bos');
  });
});

describe('GM-Karriere', () => {
  it('Ruf steigt mit Erfolgen, Bewerbung führt zum Angebot, Wechsel landet in der Karriere', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 5 });
    const r0 = gmReputation(s);
    s.history.push({ season: s.season, league: 'NBA', wins: 62, losses: 20, result: 'Meister' });
    expect(gmReputation(s)).toBeGreaterThan(r0 + 15);
    s.phase = 'offseason';
    const target = Object.values(s.teams).find(t => t.leagueId === 'BBL')!;
    s.vacancies = [{ teamId: target.id, need: 10 }];
    expect(vacancies(s).length).toBe(1);
    const r = applyForJob(s, target.id);
    expect(r.ok).toBe(true);
    expect(applyForJob(s, target.id).ok).toBe(false); // nur einmal
    acceptJob(s, target.id);
    expect(s.userTeamId).toBe(target.id);
    const log = careerLog(s);
    expect(log.length).toBe(2);
    expect(log[0].teamId).toBe('nba-bos');
    expect(log[0].to).toBe(s.season);
    expect(log[1].from).toBe(s.season + 1);
  });
});

describe('Schwierigkeit', () => {
  it('Normal bleibt beim alten Verhalten, Schwer verlangt mehr', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 3 });
    expect(tradeBar(s)).toBe(1.08); expect(askFactor(s)).toBe(1);
    const p = freeAgents(s).sort((a, b) => b.ovr - a.ovr)[0];
    const n = faAsk(s, p);
    s.settings.difficulty = 'hard';
    expect(faAsk(s, p)).toBeGreaterThan(n);
    expect(tradeBar(s)).toBeGreaterThan(1.08);
    s.settings.difficulty = 'easy';
    expect(faAsk(s, p)).toBeLessThan(n);
  });
});

describe('Saison-Rückblick', () => {
  it('wird zum Saisonende gespeichert', async () => {
    const { saveRecap } = await import('../src/world/recap');
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 4 });
    for (let i = 0; i < 100; i++) advanceDay(s);
    s.history.push({ season: s.season, league: 'BBL', wins: 5, losses: 3, result: 'Keine Playoffs' });
    saveRecap(s);
    const r = s.recaps![0];
    expect(r.wins).toBe(5);
    expect(r.leaders.length).toBeGreaterThan(0);
    expect(r.bestWin || r.worstLoss).toBeTruthy();
  }, 60000);
});

describe('Taktik-Vorlagen', () => {
  it('speichern, laden, löschen', async () => {
    const { savePreset, presets, presetPatch, deletePreset } = await import('../src/world/presets');
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 2 });
    const t = s.teams['nba-bos'].tactics;
    t.defense = 'zone'; t.pace = 2;
    expect(savePreset(s, 'Zone schnell', t)).toBe('');
    t.defense = 'man'; t.pace = 0;
    Object.assign(t, presetPatch(presets(s)[0]));
    expect(t.defense).toBe('zone'); expect(t.pace).toBe(2);
    expect(savePreset(s, '  ', t)).not.toBe('');
    deletePreset(s, 'Zone schnell');
    expect(presets(s).length).toBe(0);
  });
});

describe('Szenarien', () => {
  it('wählt passende Teams und wertet Ziel und Frist aus', async () => {
    const { scenarioTeam, startScenario, scenarioTick } = await import('../src/world/scenario');
    const { rankInLeague } = await import('../src/world/create');
    const base = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 11 });
    const weak = scenarioTeam(base, 'rebuild'), strong = scenarioTeam(base, 'defend');
    expect(rankInLeague(base, weak)).toBeGreaterThan(rankInLeague(base, strong));
    const s = newGame({ teamId: weak, gmName: 'T', seed: 11 });
    expect(scenarioTeam(s, 'rebuild')).toBe(weak); // gleiche Welt bei gleichem Seed
    startScenario(s, 'rebuild');
    expect(s.scenario).toMatchObject({ status: 'open', until: s.season + 2 });
    s.history.push({ season: s.season, league: 'NBA', wins: 30, losses: 52, result: 'Keine Playoffs' });
    scenarioTick(s); expect(s.scenario!.status).toBe('open');
    s.season++; s.history.push({ season: s.season, league: 'NBA', wins: 46, losses: 36, result: 'Aus in: 1. Runde' });
    scenarioTick(s); expect(s.scenario!.status).toBe('won');
    const d = newGame({ teamId: strong, gmName: 'T', seed: 11 });
    startScenario(d, 'defend');
    d.history.push({ season: d.season, league: 'NBA', wins: 60, losses: 22, result: 'Aus in: Finale' });
    scenarioTick(d); expect(d.scenario!.status).toBe('lost');
  }, 60000);
});

describe('Draft Combine', () => {
  it('misst Mitte Mai die wichtigsten Prospects, Athletik passt zu den Ratings', async () => {
    const { combineDay } = await import('../src/world/combine');
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', seed: 5 });
    const d = combineDay(s);
    while (s.day <= d) advanceDay(s);
    const ms = Object.values(s.players).filter(p => p.combine);
    expect(ms.length).toBeGreaterThan(30);
    const fast = ms.reduce((a, b) => a.ratings.speed > b.ratings.speed ? a : b), slow = ms.reduce((a, b) => a.ratings.speed < b.ratings.speed ? a : b);
    expect(fast.combine!.sprint).toBeLessThan(slow.combine!.sprint);
    expect(s.inbox.some(m => m.subject.includes('Draft Combine'))).toBe(true);
  }, 180000);
});

describe('Ansage in der Auszeit', () => {
  it('geht nur direkt nach der eigenen Auszeit und nur einmal', () => {
    const s = newGame({ teamId: 'el-muc', gmName: 'T', seed: 7 });
    const g = nextUserGame(s)!; while (s.day < g.day) advanceDay(s);
    const p = prepareGame(s, g, new Rng(1));
    const c = createSim(p.A, p.B, { ...p.opts, rng: new Rng(3), record: true });
    for (let i = 0; i < 10; i++) c.step();
    expect(c.huddle(0, 'play').ok).toBe(false);
    expect(c.timeout(0)).toBe(true);
    expect(c.huddle(0, 'defense').ok).toBe(true);
    expect(c.huddle(0, 'fire').ok).toBe(false);
    c.step(); c.step();
    expect(c.timeout(0)).toBe(true); c.step();
    expect(c.huddle(0, 'fire').ok).toBe(false); // nach dem nächsten Angriff verfallen
    while (!c.step()) { /* */ }
    expect(c.result().pbp.some(e => e.text.includes('Defense gefordert'))).toBe(true);
  });
});

describe('Auf- und Abstieg', () => {
  it('Die Letzten steigen ab, fiktive Aufsteiger übernehmen; steigt das eigene Team ab, wird der GM entlassen', async () => {
    const { relegationTick } = await import('../src/world/relegation');
    const s = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 21 });
    for (let i = 0; i < 30; i++) advanceDay(s);
    const st = standings(s, 'BBL').map(r => r.team).filter(t => t.leagueId === 'BBL');
    const last2 = st.slice(-2).map(t => t.id);
    const oldNames = last2.map(id => s.teams[id].city);
    const oldPlayers = Object.values(s.players).filter(p => p.teamId === last2[0]).map(p => p.id);
    s.leagues.BBL.phase = 'done';
    relegationTick(s);
    for (const [i, id] of last2.entries()) expect(s.teams[id].city).not.toBe(oldNames[i]);
    expect(oldPlayers.every(id => s.players[id].teamId === null)).toBe(true);
    expect(teamPlayers(s, last2[0]).length).toBeGreaterThanOrEqual(13);
    expect(s.lowerTier?.BBL?.length).toBe(2);
    expect(s.inbox.some(m => m.subject === 'Auf- und Abstieg in der easyCredit BBL' || m.subject.startsWith('Auf- und Abstieg'))).toBe(true);
    // Nutzer-Team auf dem letzten Platz: steigt ab, der GM wird entlassen und bekommt Angebote
    const { jobMarket } = await import('../src/world/career');
    const { Rng } = await import('../src/engine/rng');
    const s2 = newGame({ teamId: 'bbl-bam', gmName: 'T', seed: 22 });
    for (const g of s2.games.filter(g => g.league === 'BBL').slice(0, 120)) { g.played = true; g.score = g.home === 'bbl-bam' ? [50, 80] : [80, 70]; }
    s2.leagues.BBL.phase = 'done';
    const city = s2.teams['bbl-bam'].city;
    relegationTick(s2);
    expect(s2.teams['bbl-bam'].city).not.toBe(city);
    expect(s2.board.relegated).toBe(s2.season);
    jobMarket(s2, new Rng(5));
    expect(s2.fired).toBe(true);
    expect(s2.jobOffers!.length).toBeGreaterThan(0);
    expect(s2.inbox.some(m => m.subject === 'Abstieg: Du bist entlassen')).toBe(true);
  });
});
