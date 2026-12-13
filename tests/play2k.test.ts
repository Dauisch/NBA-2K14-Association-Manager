import { describe, it, expect } from 'vitest';
import { parseBoxText, buildResult, scaleFor, emptyLine } from '../src/world/play2k';

const P = (id: string, first: string, last: string): any => ({ id, firstName: first, lastName: last, pos: 'PG' });
const roster = [P('a', 'Jalen', 'Brunson'), P('b', 'Giannis', 'Antetokounmpo'), P('c', 'Luka', 'Dončić')];

describe('play2k', () => {
  it('Faktor', () => { expect(scaleFor(5)).toBeCloseTo(2.4); expect(scaleFor(4)).toBe(3); });
  it('liest Box-Score-Text', () => {
    const txt = 'J. Brunson 18 12 3 4 1 0 2 5-9 1-3 1-2 0 2 +5\nG. Antetokoun 17 10 6 2 0 1 1 5-7 0-0 0-1 2 3 -4\nL. Doncic 20 15 5 6 2 0 3 6-12 2-5 1-1 1 1 +1\nTEAM 0 0';
    const { lines } = parseBoxText(txt, roster, 'MIN PTS REB AST STL BLK TO FG 3P FT OREB PF +/-');
    expect(lines.map(l => l.id)).toEqual(['a', 'b', 'c']);
    expect(lines[0]).toMatchObject({ min: 18, pts: 12, reb: 3, ast: 4, fgm: 5, fga: 9, tpm: 1, tpa: 3, ftm: 1, fta: 2, oreb: 0, pf: 2, pm: 5 });
    expect(lines[1]).toMatchObject({ pts: 10, fgm: 5, fga: 7, pm: -4 });
  });
  it('rechnet hoch und normiert Minuten', () => {
    const mk = (id: string, min: number, fgm: number, fga: number) => ({ ...emptyLine(id), min, fgm, fga, pts: 2 * fgm });
    const home = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((id, i) => i < 5 ? mk(id, 4, 2, 4) : mk(id, 0, 0, 0));
    const away = ['g1', 'g2', 'g3', 'g4', 'g5'].map(id => mk(id, 4, 1, 3));
    const res = buildResult([home, away], {}, scaleFor(4));
    expect(res.box[0][0].fgm).toBe(6);
    expect(res.box[0][0].sec).toBe(48 * 60);
    expect(res.score).toEqual([60, 30]);
    expect(res.box[0][5].sec).toBe(0);
  });
});

describe('2K14-Screenshots (deutsche Version)', () => {
  const R = [P('w', 'Jamal', 'Walter'), P('m', 'Collin', 'Murray-Boyles'), P('p', 'Jakob', 'Poeltl'), P('r', 'RJ', 'Barrett'), P('k', 'Kyle', 'Anderson'), P('s', 'Landry', 'Shamet')];
  it('liest Tesseract-Text mit typischen Fehlern', () => {
    const txt = 'SPIELER MIN "PKT REB AST STLS BLK TO KE 3ER\nJ.Walter 3 0 0 0 0 [¢] [¢] 0-1 0-1\nC.Murray-Boyles 2 0 1 0 0 0 0 0-0 0-0\nJ.Poeltl 4 0 2 0 0 1 0 0-0 0-0\nR.J.Barrett 4 0 0 0 0 [¢] 0 0-3 0-2\nK.Anderson NG 0 0 0 0 0 0 0-0 0-0\nL.Shamet 3] 3] 1 [¢] [¢] [¢] 2 1-3 1-2';
    const { lines } = parseBoxText(txt, R);
    const by = Object.fromEntries(lines.map(l => [l.id, l]));
    expect(by.w).toMatchObject({ min: 3, pts: 0, fga: 1, tpa: 1 });
    expect(by.p).toMatchObject({ min: 4, reb: 2, blk: 1 });
    expect(by.r).toMatchObject({ fgm: 0, fga: 3, tpa: 2 });
    expect(by.k).toMatchObject({ min: 0 });
    expect(by.s).toMatchObject({ min: 3, pts: 3, reb: 1, tov: 2, fgm: 1, fga: 3, tpm: 1, tpa: 2 });
  });
});
