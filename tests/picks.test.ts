import { describe, it, expect } from 'vitest';
import { buildNbaPicks, applyRealNbaPicks, formatPick, NBA_PICK_YEARS } from '../src/data/nba-picks';
import { nbaOnlyDb } from '../src/world/ext2k';
import { newGame } from '../src/world/create';

describe('NBA Draft-Picks (2027–2033)', () => {
  it('erzeugt 420 eindeutige Picks inkl. aktueller Trades (Stand 17.12.2026) und Schutz', () => {
    const db = nbaOnlyDb();
    const s = newGame({ teamId: 'nba-law', gmName: 'GM', seed: 7, db });
    const traded = applyRealNbaPicks(s);
    expect(s.picks.length).toBe(30 * NBA_PICK_YEARS * 2);
    expect(traded).toBeGreaterThan(150);

    // Eindeutigkeit: jeder (season, round, originalTeam) genau einmal
    const keys = new Set(s.picks.map(p => `${p.season}-${p.round}-${p.originalTeam}`));
    expect(keys.size).toBe(s.picks.length);

    // Aaron Gordon Trade (17.12.2026): CLE 2031 R1 -> LAC, SAC 2032 R2 -> LAC
    const cle31 = s.picks.find(p => p.season === 2031 && p.round === 1 && p.originalTeam === 'nba-cle')!;
    expect(cle31.owner).toBe('nba-law');
    expect(formatPick(s, cle31)).toBe('2031 R1 (von CLE)');

    const sac32 = s.picks.find(p => p.season === 2032 && p.round === 2 && p.originalTeam === 'nba-sac')!;
    expect(sac32.owner).toBe('nba-law');
    expect(formatPick(s, sac32)).toBe('2032 R2 (von SAC)');

    // Geschützter Pick: DAL 2027 R1 (Top-2) -> CHA
    const dal27 = s.picks.find(p => p.season === 2027 && p.round === 1 && p.originalTeam === 'nba-dal')!;
    expect(dal27.owner).toBe('nba-cha');
    expect(dal27.prot).toBe(2);
    expect(formatPick(s, dal27)).toBe('2027 R1 (von DAL, Top-2)');

    // Eigener Pick ohne Zusatz
    const own = buildNbaPicks(Object.values(s.teams), 2027, 1, false).find(p => p.originalTeam === 'nba-bos' && p.round === 1)!;
    expect(formatPick(s, own)).toBe('2027 R1');
  });
});
