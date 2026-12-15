// @ts-nocheck: Node-APIs ohne @types/node
// Abgelesene 2K-OVR: Import der Liste von Luis (Projektdatei, nicht im Repo).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { read2k, dbFrom2k } from '../src/world/ext2k';
import { newGame } from '../src/world/create';
import { importIngameOvrs, ovrIn2k } from '../src/world/write2k';

const FILE = '/mnt/project-files/2k14/KMTS2K 26v9 ASSOC EX-Ratings.ROS', LIST = '/mnt/project-files/2k14/ovr-ingame.txt';
describe.skipIf(!existsSync(FILE) || !existsSync(LIST))('OVR aus 2K14', () => {
  it('Liste einlesen ergibt genau die 2K-Werte', () => {
    const imp = read2k(new Uint8Array(readFileSync(FILE)), 'T.ROS');
    const s = newGame({ teamId: Object.keys(imp.teamMap)[0], gmName: 'GM', db: dbFrom2k(imp), seed: 1 });
    const text = readFileSync(LIST, 'utf8');
    const r = importIngameOvrs(s, text);
    console.log('übernommen', r.ok, 'fehlt', r.missing);
    expect(r.ok).toBeGreaterThan(70);
    const n = (x: string) => x.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    let bad = 0;
    for (const line of text.split('\n')) {
      const m = line.trim().match(/^(.+?)\s+(\d+)$/); if (!m) continue;
      const p = Object.values(s.players).find(p => n(p.firstName + p.lastName) === n(m[1]));
      if (p && ovrIn2k(s, p) !== +m[2]) bad++;
    }
    expect(bad).toBe(0);
  });
});
