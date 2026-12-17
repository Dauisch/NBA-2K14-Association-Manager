import { describe, it, expect } from 'vitest';
import { newGame } from '../src/world/create';
import { nbaOnlyDb } from '../src/world/ext2k';
import { teamPlayers } from '../src/world/state';
import { evaluateMultiTrade, executeMultiTrade } from '../src/world/transfers';
import { lookupPlayerFact } from '../src/data/player-facts';

describe('Multi-Team-Trades (3 und 4 Teams)', () => {
  it('prüft und führt einen 3-Team-Ringtrade inkl. Draft-Pick aus', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'GM', db: nbaOnlyDb(), seed: 42 });
    const [tA, tB, tC] = [s.userTeamId, ...Object.keys(s.teams).filter(id => id !== s.userTeamId).slice(0, 2)];
    // Drei Spieler mit identischem OVR & Gehalt als fairer Ringtausch A -> B -> C -> A
    const pick = (tid: string) => teamPlayers(s, tid).filter(p => !p.youth && p.contract)[4];
    const pA = pick(tA), pB = pick(tB), pC = pick(tC);
    // Gleiche Verträge + Werte herstellen, damit alle 3 Teams cap- und wertseitig sicher zustimmen
    const refSal = 8_000_000;
    for (const p of [pA, pB, pC]) {
      p.ovr = 78; p.born = s.season - 25;
      p.contract = { salary: refSal, expires: s.season + 2 };
      p.hidden.potential = 80;
    }
    // Bonus-Picks + leicht höherer abgegebener OVR von A, damit B und C die KI-Schwelle (tradeBar) klar erfüllen
    const kA = s.picks.find(k => k.owner === tA && k.round === 1)!;
    const kA2 = s.picks.find(k => k.owner === tA && k.round === 2)!;
    pA.ovr = 82;
    pC.ovr = 75;

    const mt = {
      teams: [tA, tB, tC],
      players: [
        { id: pA.id, from: tA, to: tB },
        { id: pB.id, from: tB, to: tC },
        { id: pC.id, from: tC, to: tA },
      ],
      picks: [
        { id: kA.id, from: tA, to: tC },
        { id: kA2.id, from: tA, to: tB },
      ],
    };
    const ev = evaluateMultiTrade(s, mt);
    expect(ev.ok, ev.reason).toBe(true);
    expect(ev.perTeam[tB].ok).toBe(true);
    expect(ev.perTeam[tC].ok).toBe(true);

    executeMultiTrade(s, mt);
    expect(s.players[pA.id].teamId).toBe(tB);
    expect(s.players[pB.id].teamId).toBe(tC);
    expect(s.players[pC.id].teamId).toBe(tA);
    expect(s.picks.find(k => k.id === kA.id)!.owner).toBe(tC);
    expect(s.picks.find(k => k.id === kA2.id)!.owner).toBe(tB);
  });

  it('prüft und führt einen 4-Team-Trade aus', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'GM', db: nbaOnlyDb(), seed: 43 });
    const [tA, tB, tC, tD] = [s.userTeamId, ...Object.keys(s.teams).filter(id => id !== s.userTeamId).slice(0, 3)];
    const pA = teamPlayers(s, tA).filter(p => !p.youth && p.contract)[4];
    const pB = teamPlayers(s, tB).filter(p => !p.youth && p.contract)[4];
    const pC = teamPlayers(s, tC).filter(p => !p.youth && p.contract)[4];
    const pD = teamPlayers(s, tD).filter(p => !p.youth && p.contract)[4];
    for (const p of [pA, pB, pC, pD]) {
      p.ovr = 78; p.born = s.season - 25;
      p.contract = { salary: 9_000_000, expires: s.season + 2 };
      p.hidden.potential = 80;
    }
    pA.ovr = 83;
    pB.ovr = 80;
    pC.ovr = 77;
    pD.ovr = 74;
    const kA1 = s.picks.find(k => k.owner === tA && k.round === 1)!;
    const kA2 = s.picks.find(k => k.owner === tA && k.round === 2)!;

    const mt = {
      teams: [tA, tB, tC, tD],
      players: [
        { id: pA.id, from: tA, to: tB },
        { id: pB.id, from: tB, to: tC },
        { id: pC.id, from: tC, to: tD },
        { id: pD.id, from: tD, to: tA },
      ],
      picks: [
        { id: kA1.id, from: tA, to: tC },
        { id: kA2.id, from: tA, to: tD },
      ],
    };
    const ev = evaluateMultiTrade(s, mt);
    expect(ev.ok, ev.reason).toBe(true);
    executeMultiTrade(s, mt);
    expect(s.players[pA.id].teamId).toBe(tB);
    expect(s.players[pB.id].teamId).toBe(tC);
    expect(s.players[pC.id].teamId).toBe(tD);
    expect(s.players[pD.id].teamId).toBe(tA);
  });

  it('lehnt ab, wenn ein beteiligtes Team nichts abgibt oder nichts bekommt', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'GM', db: nbaOnlyDb(), seed: 44 });
    const [tA, tB, tC] = [s.userTeamId, ...Object.keys(s.teams).filter(id => id !== s.userTeamId).slice(0, 2)];
    const pA = teamPlayers(s, tA).filter(p => !p.youth)[3];
    const pB = teamPlayers(s, tB).filter(p => !p.youth)[3];
    const ev = evaluateMultiTrade(s, {
      teams: [tA, tB, tC],
      players: [
        { id: pA.id, from: tA, to: tB },
        { id: pB.id, from: tB, to: tA },
      ],
      picks: [],
    });
    expect(ev.ok).toBe(false);
    expect(ev.perTeam[tC].ok).toBe(false);
  });

  it('lehnt Cap-Verstöße über 125 % + 250k ab', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'GM', db: nbaOnlyDb(), seed: 45 });
    const [tA, tB, tC] = [s.userTeamId, ...Object.keys(s.teams).filter(id => id !== s.userTeamId).slice(0, 2)];
    const pA = teamPlayers(s, tA).filter(p => !p.youth && p.contract)[4];
    const pB = teamPlayers(s, tB).filter(p => !p.youth && p.contract)[4];
    const pC = teamPlayers(s, tC).filter(p => !p.youth && p.contract)[4];
    // Team A klar über dem Cap platzieren und viel zu hohes Gehalt aufnehmen lassen
    for (const p of teamPlayers(s, tA)) if (p.contract) p.contract.salary = 20_000_000;
    pA.contract = { salary: 2_000_000, expires: s.season + 2 };
    pC.contract = { salary: 35_000_000, expires: s.season + 2 };
    const ev = evaluateMultiTrade(s, {
      teams: [tA, tB, tC],
      players: [
        { id: pA.id, from: tA, to: tB },
        { id: pB.id, from: tB, to: tC },
        { id: pC.id, from: tC, to: tA },
      ],
      picks: [],
    });
    expect(ev.ok).toBe(false);
    expect(ev.perTeam[tA].ok).toBe(false);
  });

  it('Spieler-Fakten-Hash gibt für fiktive Spieler null zurück', () => {
    expect(lookupPlayerFact('Fiktiv', 'Testspieler', 2001)).toBeNull();
  });
});
