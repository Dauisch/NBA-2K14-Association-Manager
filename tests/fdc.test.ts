// @ts-nocheck: Node-APIs (fs, Buffer) ohne @types/node
// Draft-Klassen (.FDC): Lesen, Draft im Manager, Schreiben in die .ROS. Braucht echte Dateien (nicht im Repo).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { read2k, dbFrom2k } from '../src/world/ext2k';
import { newGame } from '../src/world/create';
import { exportTo2k } from '../src/world/write2k';
import { draftProspects } from '../src/world/manage';
import { parseFdc, toB64, fdcYear } from '../src/ros/fdc';
import { parseRos, readPlayer, readTeams, recordBit, readBits, PF, SEC } from '../src/ros/codec';

const ROS = process.env.ROS_TEST ?? 'C:\\Users\\heinr\\AppData\\Roaming\\2K Sports\\NBA 2K14\\Saves\\KMTS2K 26v9 ASSOC EX-Ratings.ROS';
const FDC = process.env.FDC_TEST ?? 'C:\\Users\\heinr\\Downloads\\2k14\\KMTS2K Draft Class 2027\\KMTS2K Draft 2027.FDC';
describe.skipIf(!existsSync(ROS) || !existsSync(FDC))('Draft-Klassen', () => {
  const fdc = new Uint8Array(readFileSync(FDC));
  const list = parseFdc(fdc);
  it('liest 80 Talente mit Namen, Position, Ratings', () => {
    expect(fdcYear('KMTS2K Draft 2027.FDC')).toBe(2027);
    expect(list.length).toBe(80);
    for (const p of list) {
      expect(p.lastName.length).toBeGreaterThan(1);
      expect(p.pos).toBeLessThanOrEqual(4);
      expect(p.heightCm).toBeGreaterThan(170); expect(p.heightCm).toBeLessThan(230);
      expect(p.age).toBeGreaterThanOrEqual(18); expect(p.age).toBeLessThanOrEqual(23);
      expect(p.ratings.every(v => v >= 25 && v <= 99)).toBe(true);
    }
  });
  const bytes = new Uint8Array(readFileSync(ROS));
  const imp = read2k(bytes, 'T.ROS');
  imp.fdc = { 2027: toB64(fdc) };
  const s = newGame({ teamId: Object.keys(imp.teamMap)[0], gmName: 'GM', db: dbFrom2k(imp), seed: 1 });
  it('Draft 2027 nutzt die Datei', () => {
    const pool = draftProspects(s);
    expect(pool.length).toBe(80);
    expect(new Set(pool.map(p => p.lastName))).toEqual(new Set(list.map(p => p.lastName)));
    expect(pool.every(p => p.ext2k?.fdc?.y === 2027 && p.ext2k.idx === -1)).toBe(true);
  });
  it('ohne Gedraftete bytegleich, mit zwei Gedrafteten gültig', () => {
    expect(Buffer.from(exportTo2k(s, bytes).bytes).equals(Buffer.from(bytes))).toBe(true);
    const pool = draftProspects(s).sort((a, b) => b.ovr - a.ovr);
    const [ta, tb] = Object.keys(imp.teamMap);
    const A = pool[0], B = pool[1];
    A.teamId = ta; A.contract = { salary: 10_000_000, expires: s.season + 3, rookie: true }; A.draftYear = undefined;
    B.teamId = tb; B.contract = { salary: 8_000_000, expires: s.season + 3, rookie: true }; B.draftYear = undefined;
    const e = exportTo2k(s, bytes);
    expect(e.errors).toEqual([]);
    expect(e.counts.drafted).toBe(2);
    const r = parseRos(e.bytes), T = readTeams(r);
    for (const [P, t] of [[A, ta], [B, tb]] as const) {
      const slot = T[imp.teamMap[t]].roster.find(i => readPlayer(r, i).lastName === P.lastName);
      expect(slot).toBeDefined();
      const rp = readPlayer(r, slot);
      expect(rp.firstName).toBe(P.firstName);
      expect(rp.teamRef).toBe(imp.teamMap[t]);
      expect(rp.contract.length).toBe(4);
      expect(rp.birth.year).toBe(P.born);
      const rec = recordBit(r, SEC.players, slot);
      expect(readBits(r.buf, rec + PF.face[0], 28) >>> 16).toBe(0x11b);
    }
    // Zweiter Export aus demselben Original vergibt dieselben Plätze
    expect(Buffer.from(exportTo2k(s, bytes).bytes).equals(Buffer.from(e.bytes))).toBe(true);
  });
  it('nutzt zuerst den Platz eines Spielers, der aufgehört hat', () => {
    const old = Object.values(s.players).filter(p => p.ext2k && p.ext2k.idx >= 0 && p.teamId).sort((a, b) => a.born - b.born)[0];
    const freed = old.ext2k!.idx;
    old.retired = true; old.teamId = null;
    const e = exportTo2k(s, bytes);
    expect(e.errors).toEqual([]);
    expect(e.counts.drafted).toBe(2);
    const r = parseRos(e.bytes);
    const rp = readPlayer(r, freed);
    expect(draftProspects(s).length + 2).toBe(80);
    expect(`${rp.firstName} ${rp.lastName}`).not.toBe(`${old.firstName} ${old.lastName}`);
    expect(e.moves.join(' ')).toContain(`Platz ${freed}`);
    expect(readTeams(r).slice(0, 30).some(t => t.roster.includes(freed))).toBe(true);
  });
  it('eigene Köpfe: neue png-Nummer je Gedraftetem, nur mit Mod-Ordner, beim zweiten Export dieselbe', () => {
    // Mod-Ordner mit allen Köpfen der Datei, die Gedrafteten haben noch keinen eigenen
    const base = parseRos(bytes), files = new Set<number>();
    for (let k = 0; k < base.sections.get(SEC.players)!.count; k++) files.add(readBits(base.buf, recordBit(base, SEC.players, k) + PF.face2[0], 16));
    files.add(15000);
    const e = exportTo2k(s, bytes, false, undefined, files);
    expect(e.errors).toEqual([]);
    expect(e.heads.length).toBe(2);
    expect(e.heads.map(h => h.num)).toEqual([15001, 15002]);
    expect(e.heads.every(h => h.copy && files.has(h.from))).toBe(true);
    const r = parseRos(e.bytes);
    const faces = new Set<number>();
    for (let k = 0; k < r.sections.get(SEC.players)!.count; k++) faces.add(readBits(r.buf, recordBit(r, SEC.players, k) + PF.face2[0], 16));
    expect(faces.has(15001) && faces.has(15002)).toBe(true);
    // Dialog merkt die Nummern; danach liegen die Dateien im Ordner
    for (const h of e.heads) { s.players[h.id].ext2k!.head = h.num; files.add(h.num); }
    const e2 = exportTo2k(s, bytes, false, undefined, files);
    expect(e2.heads.map(h => [h.num, h.copy])).toEqual([[15001, false], [15002, false]]);
    expect(Buffer.from(e2.bytes).equals(Buffer.from(e.bytes))).toBe(true);
    // Ohne Mod-Ordner: Kopf des Platzes wie bisher
    expect(exportTo2k(s, bytes).heads).toEqual([]);
  });
});
