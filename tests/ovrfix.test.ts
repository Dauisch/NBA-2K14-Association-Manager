// @ts-nocheck: Node-APIs ohne @types/node
// 2K-OVR im Manager gegen die im Spiel abgelesenen Werte (Projektdateien, nicht im Repo).
// ovr-ingame.txt hat Luis am 13.12. in 2K14 mit Kader1_BM.ROS abgelesen.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { read2k, dbFrom2k } from '../src/world/ext2k';
import { newGame } from '../src/world/create';
import { ovrIn2k } from '../src/world/write2k';

const FILE = '/mnt/project-files/2k14/Kader1_BM.ROS', LIST = '/mnt/project-files/2k14/ovr-ingame.txt';
describe.skipIf(!existsSync(FILE) || !existsSync(LIST))('OVR aus 2K14', () => {
  it('Manager zeigt genau die im Spiel abgelesenen Werte', () => {
    const imp = read2k(new Uint8Array(readFileSync(FILE)), 'T.ROS');
    const s = newGame({ teamId: Object.keys(imp.teamMap)[0], gmName: 'GM', db: dbFrom2k(imp), seed: 1 });
    const n = (x: string) => x.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
    let bad = 0, ok = 0; const off: string[] = [];
    for (const line of readFileSync(LIST, 'utf8').split('\n')) {
      const m = line.trim().match(/^(.+?)\s+(\d+)$/); if (!m) continue;
      const p = Object.values(s.players).find(p => n(p.firstName + p.lastName) === n(m[1]));
      if (!p) continue;
      if (ovrIn2k(s, p) === +m[2]) ok++; else { bad++; off.push(`${m[1]} ${m[2]} → ${ovrIn2k(s, p)}`); }
    }
    console.log('gleich', ok, 'abweichend', off);
    expect(ok).toBeGreaterThan(70);
    expect(bad).toBe(0);
  });
});
