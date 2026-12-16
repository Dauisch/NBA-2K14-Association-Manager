import { describe, it, expect } from 'vitest';
import { newGame } from '../src/world/create';
import { advanceDay, allLeaguesDone } from '../src/world/season';
import { resolveEvent } from '../src/world/events';
import { teamPlayers } from '../src/world/state';
import { toggleFarm, farmBlock, glLine } from '../src/world/farm';
import { trainInjuryChance, staffEffects } from '../src/world/load';

describe('Backlog 16.12.: Tagesereignisse, Training, G League, Finals', () => {
  it('spielt eine NBA-Saison mit Entscheidungen, G League und Finals-MVP', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'Test', seed: 7 });
    s.teamTraining.intensity = 4;
    let guard = 0, farmed = '';
    const kinds: Record<string, number> = {};
    while (!allLeaguesDone(s) && guard++ < 400) {
      advanceDay(s);
      if (!farmed && s.leagues.NBA.phase === 'regular') {
        const p = teamPlayers(s, s.userTeamId).find(x => !farmBlock(s, x));
        if (p) { toggleFarm(s, p); farmed = p.id; }
      }
      // wie ein Nutzer: offene Tagesereignisse sofort beantworten (abwechselnd erste/zweite Option)
      for (const m of s.inbox) if (m.event && !m.event.done && m.event.kind.startsWith('d:')) {
        kinds[m.event.kind] = (kinds[m.event.kind] ?? 0) + 1;
        const r = resolveEvent(s, m, guard % Math.min(2, m.event.choices.length));
        expect(r.length).toBeGreaterThan(0);
      }
    }
    console.log('Tagesereignisse', kinds);
    expect(Object.values(kinds).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(6);
    expect(Object.keys(kinds).length).toBeGreaterThanOrEqual(3);
    expect(s.awards?.some(a => a.award === 'Finals MVP' && a.league === 'NBA')).toBe(true);
    expect((s.confTitles ?? []).length).toBe(2);
    if (farmed) { const l = glLine(s, s.players[farmed]); console.log('G League', l); expect(l?.gp ?? 0).toBeGreaterThan(10); }
    const p = teamPlayers(s, s.userTeamId)[0];
    expect(trainInjuryChance(s, p, 4)).toBeGreaterThan(trainInjuryChance(s, p, 2));
    expect(trainInjuryChance(s, p, 1)).toBe(0);
    console.log('Staff-Wirkung', staffEffects(s));
  }, 200000);
});
