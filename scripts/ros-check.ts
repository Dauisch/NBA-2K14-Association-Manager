// Lese-Test an einer echten .ROS (nicht im Repo).
// Bündeln: npx rolldown scripts/ros-check.ts --file /tmp/ros-check.mjs --format esm --platform node
// Aufruf:  node /tmp/ros-check.mjs <datei.ROS> [ausgabe.json]
import { readFileSync, writeFileSync } from 'node:fs';
import {
  parseRos, serializeRos, storedCrc, computeCrc, readPlayers, readTeams, validateRos, readFreeAgents, RATING_KEYS, POS_NAMES,
} from '../src/ros/codec';

const [file, out] = process.argv.slice(2);
const src = new Uint8Array(readFileSync(file));
const ros = parseRos(src);
const hex = (n: number) => n.toString(16).padStart(8, '0');
console.log(`Datei ${file}: ${src.length} Bytes, CRC gespeichert ${hex(storedCrc(ros))}, berechnet ${hex(computeCrc(ros))}`);
const back = serializeRos(parseRos(src));
let diff = 0;
for (let i = 0; i < src.length; i++) if (src[i] !== back[i]) diff++;
console.log(`Rundlauf unverändert: ${diff === 0 ? 'bytegleich' : diff + ' Bytes abweichend'}`);
for (const s of ros.sections.values()) if (s.count) console.log(`  ${s.stamp.toString(16)} ab Bit ${s.start}: ${s.count} × ${s.bits}`);
console.log(`Text-Speicher ab Bit ${ros.heapStart}`);

const players = readPlayers(ros);
const teams = readTeams(ros);
const nba = teams.slice(0, 30);
const owner = new Map<number, number>();
nba.forEach((t) => t.roster.forEach((p) => owner.set(p, t.index)));
const named = players.filter((p) => p.firstName || p.lastName);
console.log(`Spieler mit Namen: ${named.length} von ${players.length}; in NBA-Kadern: ${owner.size}`);
const mismatch = [...owner].filter(([p, t]) => players[p].teamRef !== t).length;
console.log(`Kaderplatz ≠ Spieler-Verweis: ${mismatch}`);
const nonAscii = named.filter((p) => /[^\x20-\x7e]/.test(p.firstName + p.lastName)).slice(0, 8);
console.log(`Namen mit Sonderzeichen (UTF-16 BE-Test): ${nonAscii.map((p) => p.firstName + ' ' + p.lastName).join(', ')}`);
for (const t of teams.slice(0, 35)) console.log(`  Team ${t.index} ${t.city} ${t.name} (${t.abbr}): ${t.plNum} Spieler`);
const fa = readFreeAgents(ros);
console.log(`Free Agents: ${fa.length}; verletzt in NBA-Kadern: ${[...owner.keys()].filter((i) => players[i].injury.type).length}`);
const errs = validateRos(ros);
console.log(`Prüfregeln: ${errs.length ? errs.length + ' Verstöße\n  ' + errs.slice(0, 15).join('\n  ') : 'alle erfüllt'}`);

if (out) {
  writeFileSync(out, JSON.stringify({
    teams: nba.map((t) => ({ index: t.index, city: t.city, name: t.name, abbr: t.abbr, roster: t.roster })),
    players: [...owner.keys()].sort((a, b) => a - b).map((i) => {
      const p = players[i];
      return { ...p, team: owner.get(i), posName: POS_NAMES[p.pos], ratings: Object.fromEntries(RATING_KEYS.map((k, j) => [k, p.ratings[j]])) };
    }),
  }, null, 1));
  console.log(`JSON → ${out}`);
}
