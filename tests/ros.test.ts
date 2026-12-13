import { describe, it, expect } from 'vitest';
import {
  ROS_SIZE, ROS_MAGIC, crc32, readBits, writeBits, parseRos, serializeRos, storedCrc, computeCrc,
  readPlayer, readTeams, swapPlayers, movePlayer, setRating, setSalary, validateRos, SEC, PF, TF,
  setContract, setInjury, releasePlayer, signFreeAgent, readFreeAgents,
} from '../src/ros/codec';

/** Kleine künstliche .ROS: 4 Spieler, 2 Teams, alle anderen Abschnitte leer, Namen im Text-Speicher. */
function synthetic(): Uint8Array {
  const b = new Uint8Array(ROS_SIZE);
  const dv = new DataView(b.buffer);
  dv.setUint32(4, ROS_MAGIC); dv.setUint32(8, 5); dv.setUint32(12, ROS_SIZE); dv.setUint32(0x20, 1);
  for (let i = 0; i < 46; i++) {
    const next = 0x101 + i + 1;
    dv.setUint32(0x24 + 12 * i, (0x101 + i) * 65536);
    dv.setUint32(0x24 + 12 * i + 8, next === SEC.players ? 4 : next === SEC.teams ? 2 : next === 0x108 ? 1 : 0);
  }
  const pStart = 4960, faStart = pStart + 4 * 3644, tStart = faStart + 32048, heap = tStart + 2 * 5764;
  writeBits(b, faStart, 16, 0x108);
  const names = ['Anna', 'Berg', 'Cem', 'Dorn', 'Eli', 'Fuchs', 'Gus', 'Hahn', 'Ost', 'West'];
  const handles: number[] = [];
  let v = 0;
  for (const n of names) {
    handles.push(SEC.heapA * 65536 + v);
    const bit = heap + 16 * (v + 2);
    [...n].forEach((c, k) => writeBits(b, bit + 16 * k, 16, c.charCodeAt(0)));
    v += n.length + 1;
  }
  for (let i = 0; i < 4; i++) {
    const r = pStart + 3644 * i;
    writeBits(b, r, 16, SEC.players); writeBits(b, r + 16, 16, i);
    writeBits(b, r + PF.firstName[0], 32, handles[2 * i]); writeBits(b, r + PF.lastName[0], 32, handles[2 * i + 1]);
    const team = SEC.teams * 65536 + (i < 2 ? 0 : 1);
    writeBits(b, r + PF.team[0], 32, team); writeBits(b, r + PF.team2[0], 32, team);
    writeBits(b, r + PF.face[0], 28, 0x11b0); writeBits(b, r + PF.asaId[0], 16, 100 + i);
    writeBits(b, r + PF.number[0], 7, 10 + i);
    for (let k = 0; k < 42; k++) writeBits(b, r + PF.ratings[0] + 8 * k, 8, 3 * (50 + i - 25));
  }
  for (let t = 0; t < 2; t++) {
    const r = tStart + 5764 * t;
    writeBits(b, r, 16, SEC.teams); writeBits(b, r + 16, 16, t);
    writeBits(b, r + TF.name[0], 32, handles[8 + t]);
    for (let k = 0; k < 2; k++) writeBits(b, r + 32 + 32 * k, 32, SEC.players * 65536 + 2 * t + k);
    writeBits(b, r + TF.plNum[0], 5, 2);
  }
  dv.setUint32(0, crc32(b, 4));
  return b;
}

describe('ROS-Codec', () => {
  it('CRC32 entspricht zlib', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('liest und schreibt Bits über Bytegrenzen', () => {
    const b = new Uint8Array(16);
    for (const [bit, w, val] of [[3, 11, 1500], [14, 32, 0xdeadbeef], [50, 7, 99], [70, 26, 45_000_000]] as const) {
      writeBits(b, bit, w, val);
      expect(readBits(b, bit, w)).toBe(val);
    }
    expect(readBits(b, 3, 11)).toBe(1500); // Nachbarn unverändert
  });

  it('Rundlauf ohne Änderung ist bytegleich', () => {
    const src = synthetic();
    const ros = parseRos(src);
    expect(storedCrc(ros)).toBe(computeCrc(ros));
    expect(serializeRos(ros)).toEqual(src);
  });

  it('liest Spieler, Namen und Teams', () => {
    const ros = parseRos(synthetic());
    const p = readPlayer(ros, 1);
    expect([p.firstName, p.lastName, p.teamRef, p.number, p.asaId, p.ratings[3]]).toEqual(['Cem', 'Dorn', 0, 11, 101, 51]);
    expect(readTeams(ros).map((t) => [t.name, t.roster])).toEqual([['Ost', [0, 1]], ['West', [2, 3]]]);
    expect(validateRos(ros)).toEqual([]);
  });

  it('Trade, Rating und Gehalt landen richtig, Prüfungen bleiben grün', () => {
    const ros = parseRos(synthetic());
    swapPlayers(ros, 1, 2);
    setRating(ros, 0, 'SSht3PT', 90);
    setSalary(ros, 0, 1, 12_345_678);
    const out = parseRos(serializeRos(ros));
    expect(readTeams(out).map((t) => [...t.roster].sort())).toEqual([[0, 2], [1, 3]]);
    expect(readPlayer(out, 1).teamRef).toBe(1);
    expect(readPlayer(out, 2).teamRef).toBe(0);
    expect(readPlayer(out, 0).ratings[3]).toBe(90);
    expect(readPlayer(out, 0).ratings[2]).toBe(50);
    expect(readPlayer(out, 0).contract).toEqual([12_345_678]);
    expect(storedCrc(out)).toBe(computeCrc(out));
    expect(validateRos(out)).toEqual([]);
    movePlayer(out, 0, 1);
    expect(readTeams(out).map((t) => [[...t.roster].sort(), t.plNum])).toEqual([[[2], 1], [[0, 1, 3], 3]]);
    expect(validateRos(out)).toEqual([]);
  });

  it('Trade ordnet Rotation nach Position neu', () => {
    const ros = parseRos(synthetic());
    // Positionen: Team Ost 0 PG, 1 C; Team West 2 PG, 3 C; Rotation = Kaderplätze
    const pos = [0, 4, 0, 4];
    pos.forEach((p, i) => writeBits(ros.buf, 4960 + 3644 * i + PF.pos[0], 3, p));
    const tStart = 4960 + 4 * 3644 + 32048;
    for (let t = 0; t < 2; t++) for (let k = 0; k < 2; k++) writeBits(ros.buf, tStart + 5764 * t + TF.rotation[0] + 32 * k, 32, SEC.players * 65536 + 2 * t + k);
    swapPlayers(ros, 1, 2); // Center aus Ost gegen PG aus West
    const teams = readTeams(ros);
    expect(teams[0].roster).toEqual([2, 0]); // zwei PGs: der stärkere Neuzugang startet
    expect(teams[1].roster).toEqual([1, 3]);
    expect(validateRos(ros)).toEqual([]);
  });

  it('Vertrag über mehrere Jahre, Verletzung, Entlassen und Verpflichten', () => {
    const ros = parseRos(synthetic());
    setContract(ros, 3, [5e6, 5.5e6, 6e6, 6.5e6]);
    setInjury(ros, 3, 71, 40);
    expect(readPlayer(ros, 3).contract).toEqual([5e6, 5.5e6, 6e6, 6.5e6]);
    expect(readPlayer(ros, 3).injury).toEqual({ type: 71, days: 40 });
    setContract(ros, 3, [1e6]);
    setInjury(ros, 3, 0, 40);
    expect(readPlayer(ros, 3).contract).toEqual([1e6]);
    expect(readPlayer(ros, 3).injury).toEqual({ type: 0, days: 0 });
    releasePlayer(ros, 3);
    expect(readFreeAgents(ros)).toEqual([3]);
    expect(readTeams(ros)[1].roster).toEqual([2]);
    expect(readPlayer(ros, 3).teamRef).toBe(-1);
    expect(validateRos(ros)).toEqual([]);
    signFreeAgent(ros, 3, 0);
    expect(readFreeAgents(ros)).toEqual([]);
    expect([...readTeams(ros)[0].roster].sort()).toEqual([0, 1, 3]);
    expect(validateRos(ros)).toEqual([]);
  });

  it('Ratings sind ganze Zahlen bis 99', () => {
    const ros = parseRos(synthetic());
    setRating(ros, 0, 'SShtCls', 104.6);
    setRating(ros, 0, 'SSpeed', 80.4);
    setRating(ros, 0, 'SBlock', 10);
    const p = readPlayer(ros, 0);
    expect([p.ratings[0], p.ratings[26], p.ratings[23]]).toEqual([99, 80, 25]);
    expect(p.ratingsExact[0]).toBe(99);
    // KMTS-Werte mit Komma / über 99 werden beim Lesen abgeschnitten und begrenzt
    const r = 4960 + PF.ratings[0];
    writeBits(ros.buf, r + 8, 8, 224); // 99,67
    writeBits(ros.buf, r + 16, 8, 228); // 101
    expect(readPlayer(ros, 0).ratings.slice(1, 3)).toEqual([99, 99]);
  });

  it('lehnt falsche Dateien ab', () => {
    expect(() => parseRos(new Uint8Array(100))).toThrow();
    const b = synthetic(); b[5] = 0;
    expect(() => parseRos(b)).toThrow(/Magic/);
  });
});

import { newGame } from '../src/world/create';
import { nbaOnlyDb, buildMap, ratingsFrom2k } from '../src/world/ext2k';
import { advanceDay, allLeaguesDone } from '../src/world/season';
import { enterOffseason, runDraft, processExpiring, startNewSeason } from '../src/world/manage';

describe('2K14-Karriere', () => {
  it('reine NBA-Welt spielt eine Saison mit Saisonwechsel', () => {
    const s = newGame({ teamId: 'nba-bos', gmName: 'T', db: nbaOnlyDb(), seed: 3 });
    expect(Object.keys(s.leagues)).toEqual(['NBA']);
    let g = 0; while (!allLeaguesDone(s) && g++ < 400) advanceDay(s);
    expect(allLeaguesDone(s)).toBe(true);
    enterOffseason(s); runDraft(s); processExpiring(s); startNewSeason(s);
    expect(s.season).toBe(2028);
  }, 120000);

  it('2K-Werte werden auf die Manager-Skala umgerechnet', () => {
    const mk = (v: number) => ({ ratings: Array(42).fill(v) }) as any;
    const map = buildMap([mk(60), mk(70), mk(80)]);
    const base = newGame({ teamId: 'nba-bos', gmName: 'T', db: nbaOnlyDb(), seed: 4 });
    const r0 = Object.values(base.players)[0].ratings;
    const hi = ratingsFrom2k(Array(42).fill(80), map, r0), lo = ratingsFrom2k(Array(42).fill(60), map, r0);
    expect(hi.three).toBeGreaterThan(lo.three);
    expect(hi.leadership).toBe(r0.leadership); // kennt 2K nicht
  }, 60000);
});
