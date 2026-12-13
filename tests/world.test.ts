import { describe, it, expect } from 'vitest';
import { newGame } from '../src/world/create';
import { advanceDay, allLeaguesDone, standings } from '../src/world/season';
import { enterOffseason, runDraft, processExpiring, startNewSeason } from '../src/world/manage';

describe('Welt', () => {
  it('spielt eine ganze Saison inkl. Playoffs und Saisonwechsel', () => {
    const s = newGame({ teamId: 'bbl-bam', gmName: 'Test', seed: 1 });
    const t0 = Date.now();
    let guard = 0;
    while (!allLeaguesDone(s) && guard++ < 400) advanceDay(s);
    const ms = Date.now() - t0;
    console.log('Tage', guard, 'ms', ms);
    for (const lg of ['NBA', 'EL', 'BBL'] as const) {
      const st = standings(s, lg);
      console.log(lg, st.slice(0, 3).map(r => `${r.team.name} ${r.w}-${r.l}`).join(', '), '…', st.slice(-2).map(r => `${r.team.name} ${r.w}-${r.l}`).join(', '), 'Meister:', s.leagues[lg].champions[0]?.name);
      const games = s.games.filter(g => g.league === lg && !g.playoff);
      expect(st.every(r => r.w + r.l === s.leagues[lg].games)).toBe(true);
      void games;
    }
    expect(allLeaguesDone(s)).toBe(true);
    // Spielerstatistik plausibel
    const top = Object.values(s.players).map(p => ({ p, st: p.stats.find(x => x.season === 2027 && !x.playoffs && x.league === 'NBA') })).filter(x => x.st && x.st.s.gp > 40)
      .sort((a, b) => b.st!.s.pts / b.st!.s.gp - a.st!.s.pts / a.st!.s.gp).slice(0, 5);
    console.log('Top-Scorer NBA:', top.map(x => `${x.p.lastName} (${x.p.ovr}) ${(x.st!.s.pts / x.st!.s.gp).toFixed(1)} ppg ${(x.st!.s.min / x.st!.s.gp).toFixed(1)} mpg`).join(' | '));
    enterOffseason(s); runDraft(s); processExpiring(s); startNewSeason(s);
    expect(s.season).toBe(2028);
    expect(s.games.length).toBeGreaterThan(1500);
    console.log('Spieler', Object.keys(s.players).length, 'JSON KB', Math.round(JSON.stringify(s).length / 1024));
  }, 120000);
});
