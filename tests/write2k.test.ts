// @ts-nocheck: Node-APIs (fs, Buffer) ohne @types/node
// Rückschreiben in die .ROS. Braucht eine echte Testdatei (nicht im Repo); ohne sie wird übersprungen.
import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read2k, dbFrom2k } from '../src/world/ext2k';
import { newGame } from '../src/world/create';
import { exportTo2k } from '../src/world/write2k';
import { parseRos, readPlayer, readTeams } from '../src/ros/codec';

const FILE = process.env.ROS_TEST ?? (process.env.APPDATA
  ? join(process.env.APPDATA, '2K Sports', 'NBA 2K14', 'Saves', 'BMTEST4.ROS')
  : '/mnt/project-files/2k14/BMTEST4.ROS');
describe.skipIf(!existsSync(FILE))('exportTo2k', () => {
  let bytes: Uint8Array;
  let imp: ReturnType<typeof read2k>;
  let s: ReturnType<typeof newGame>;
  beforeAll(() => {
    bytes = new Uint8Array(readFileSync(FILE));
    imp = read2k(bytes, 'T.ROS');
    s = newGame({ teamId: Object.keys(imp.teamMap)[0], gmName: 'GM', db: dbFrom2k(imp), seed: 1 });
  });
  it('ohne Änderungen bytegleich', () => {
    const e = exportTo2k(s, bytes);
    expect(e.errors).toEqual([]);
    expect(Buffer.from(e.bytes).equals(Buffer.from(bytes))).toBe(true);
  });
  it('Trade, Entlassung, Verletzung', () => {
    const [ta, tb] = Object.keys(imp.teamMap);
    const pick = (t: string) => Object.values(s.players).filter(p => p.teamId === t && p.ext2k).sort((a, b) => b.ovr - a.ovr)[0];
    const A = pick(ta), B = pick(tb);
    A.teamId = tb; B.teamId = ta;
    B.injury = { name: 'X', daysOut: 20, gamesOut: 9, severity: 2 } as any;
    const e = exportTo2k(s, bytes);
    expect(e.errors).toEqual([]);
    expect(e.counts.moves).toBe(2);
    const r = parseRos(e.bytes), T = readTeams(r);
    expect(T[imp.teamMap[tb]].roster).toContain(A.ext2k!.idx);
    expect(T[imp.teamMap[ta]].roster).toContain(B.ext2k!.idx);
    expect(readPlayer(r, B.ext2k!.idx).injury.days).toBe(20);
  });
});
