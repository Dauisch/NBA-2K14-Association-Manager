import { describe, it, expect } from 'vitest';
import { mapSyncBox, nameScore, type Sync2kPlayer, type Sync2kBox } from '../src/world/sync2k';
import { buildResult, scaleFor } from '../src/world/play2k';

const P = (id: string, first: string, last: string, cm = 200): any => ({ id, firstName: first, lastName: last, pos: 'PG', heightCm: cm });
const M = (slot: number, first: string, last: string, o: Partial<Sync2kPlayer> = {}): Sync2kPlayer =>
  ({ slot, first, last, cm: 0, sec: 300, on: false, pts: 2, fgm: 1, fga: 2, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 1, dreb: 2, ast: 1, stl: 0, blk: 0, tov: 0, pf: 1, ...o });

describe('sync2k', () => {
  const home = [P('h1', 'LaMelo', 'Ball'), P('h2', 'Rudy', 'Gobert'), P('h3', 'Jaden', 'McDaniels')];
  const away = [P('a1', 'Kyrie', 'Irving'), P('a2', 'Cooper', 'Flagg'), P('a3', 'Luka', 'Dončić')];
  it('Namen vergleichen (Akzente, vertauscht)', () => {
    expect(nameScore({ first: 'Luka', last: 'Doncic', cm: 0 }, away[2])).toBeGreaterThan(4);
    expect(nameScore({ first: 'Gobert', last: 'Rudy', cm: 0 }, home[1])).toBeGreaterThan(0);
    expect(nameScore({ first: 'Kyrie', last: 'Ball', cm: 0 }, away[0])).toBe(0);
  });
  it('ordnet Teams über die Namen zu (2K-Team A = Gast)', () => {
    const box: Sync2kBox = { fp: 'X', at: '', score: [9, 6], teams: [
      { pts: 9, q: [2, 3, 4, 0], team: 1, players: [M(0, 'Kyrie', 'Irving', { pts: 5, fgm: 1, tpm: 1, ftm: 2, fta: 2 }), M(1, 'Cooper', 'Flagg', { blk: 1 }), M(2, 'Luka', 'Doncic')] },
      { pts: 6, q: [6, 0, 0, 0], team: 2, players: [M(0, 'Jaden', 'McDaniels'), M(1, 'LaMelo', 'Ball'), M(2, 'Rudy', 'Gobert', { sec: 0, pts: 0, fgm: 0, fga: 0 })] },
    ] };
    const m = mapSyncBox(box, [home, away]);
    expect(m.flipped).toBe(true);
    expect(m.unmatched).toEqual([]);
    expect(m.lines[0].map(l => l.id)).toEqual(['h1', 'h2', 'h3']);
    expect(m.lines[0][2]).toMatchObject({ id: 'h3', min: 5, reb: 3, oreb: 1 });
    expect(m.lines[1][0]).toMatchObject({ id: 'a1', pts: 5, ftm: 2 });
    expect(m.lines[1][1].blk).toBe(1);
    expect(m.quarters).toEqual([[6, 0, 0, 0], [2, 3, 4, 0]]);
    const res = buildResult(m.lines, {}, scaleFor(4), 48, m.quarters);
    expect(res.quarters[0].reduce((a, b) => a + b, 0)).toBe(res.score[0]);
    expect(res.quarters[1].reduce((a, b) => a + b, 0)).toBe(res.score[1]);
    expect(res.quarters[0][1]).toBe(0);
  });
  it('ohne lesbare Namen nach Reihenfolge', () => {
    const box: Sync2kBox = { fp: 'Y', at: '', score: [2, 2], teams: [
      { pts: 2, q: [2, 0, 0, 0], team: 1, players: [M(0, '', '')] }, { pts: 2, q: [0, 2, 0, 0], team: 2, players: [M(0, '', '')] }] };
    const m = mapSyncBox(box, [home, away]);
    expect(m.byOrder).toBe(true);
    expect(m.lines[1][0]).toMatchObject({ id: 'a1', pts: 2 });
  });
});
describe('sync2k Zusatzspieler', () => {
  it('reicht Verletzungsdaten aus der 2K-Box durch', () => {
    const box: Sync2kBox = { fp: 'INJ', at: '', score: [4, 2], teams: [
      { pts: 4, q: [4, 0, 0, 0], team: 1, players: [M(0, 'Tatum', 'Jayson', { injured: true, injuryName: 'Sprunggelenk', injuryDays: 18 })] },
      { pts: 2, q: [2, 0, 0, 0], team: 2, players: [M(0, 'Gobert', 'Rudy')] }] };
    const m = mapSyncBox(box, [[P('h1', 'Jayson', 'Tatum')], [P('a1', 'Rudy', 'Gobert')]]);
    expect(m.injuries).toEqual([{ pid: 'h1', side: 0, name: 'Sprunggelenk', daysOut: 18 }]);
    expect(buildResult(m.lines, {}, 1, 48, m.quarters, m.injuries).injuries).toEqual(m.injuries);
  });
  it('übernimmt Spieler außerhalb des Spielkaders', () => {
    const home = [P('h1', 'Jayson', 'Tatum')], away = [P('a1', 'Rudy', 'Gobert')], extra = P('x', 'Sam', 'Hauser');
    const box: Sync2kBox = { fp: 'Z', at: '', score: [4, 2], teams: [
      { pts: 4, q: [4, 0, 0, 0], team: 1, players: [M(0, 'Tatum', 'Jayson', { pm: 3 }), M(1, 'Hauser', 'Sam')] },
      { pts: 2, q: [2, 0, 0, 0], team: 2, players: [M(0, 'Gobert', 'Rudy')] }] };
    const m = mapSyncBox(box, [home, away], [[extra]]);
    expect(m.added).toEqual(['Sam Hauser']);
    expect(m.unmatched).toEqual([]);
    expect(m.lines[0].map(l => l.id)).toEqual(['h1', 'x']);
    expect(m.lines[0][0].pm).toBe(3);
  });
});
