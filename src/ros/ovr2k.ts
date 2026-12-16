// Gesamtwertung (OVR) genau wie NBA 2K14 sie anzeigt.
// Aus dem Spielcode ausgelesen (16.12.2026, nba2k14.exe im Speicher: Funktion 0xCBC980 → 0xCBC530 → 0xCBBAE0).
// Geprüft: 77 von 77 im Spiel abgelesenen Werten und 400 Zufallsspieler (per Emulation der Spielfunktion) exakt.
//   Wert je Rating  v = min(99, 25 + round(Rohwert / 3))      (Rohwert = Byte in der .ROS)
//   S = Σ Gewicht[i][Pos] · v_i   (Post Fadeaway/Hook nur in Stufen: ≤40 → 25, ≤60 → 50, ≤80 → 75, sonst 99)
//   X = (S + Größe in Zoll · H[Pos]) / 100
//   OVR = round(40 + 59 · (X − MIN[Pos]) / (MAX[Pos] − MIN[Pos])), begrenzt auf 25–99
// Reihenfolge der 42 Werte wie RATING_KEYS, Positionen 0–4 = PG, SG, SF, PF, C.

/** Gewichte je Rating und Position (PG, SG, SF, PF, C) */
const W: number[][] = [
  [1.5, 2.5, 3.5, 4, 4], // 0
  [5, 7, 7, 2.25, 1.5], // 1
  [5, 4, 2, 0.5, 0.5], // 2
  [5, 7, 4, 1.5, 1], // 3
  [2.5, 2.5, 2.5, 2.5, 2.5], // 4
  [0, 0, 0, 0, 0], // 5
  [0.05, 0.05, 0.05, 0.05, 0.05], // 6
  [1.5, 2, 4.5, 7.5, 7.5], // 7
  [1.75, 1.75, 1.75, 1, 1], // 8
  [0.05, 0.05, 0.05, 0.05, 0.05], // 9
  [0.05, 0.05, 0.05, 0.05, 0.05], // 10
  [0.05, 0.05, 0.05, 0.05, 0.05], // 11
  [0.05, 0.05, 0.05, 0.05, 0.05], // 12
  [0, 1, 1, 0.5, 0.25], // 13
  [0, 0, 0, 0.25, 0.25], // 14
  [1.5, 1.5, 1.5, 2.5, 2.5], // 15
  [1.5, 1.5, 1, 0.25, 0.25], // 16
  [1, 1, 1, 1, 1], // 17
  [3, 2.75, 2, 0.5, 0.5], // 18
  [3.5, 2.75, 2, 1, 1], // 19
  [7.5, 4.5, 3, 1.5, 1], // 20
  [0.5, 1, 3, 7, 7], // 21
  [0.5, 0.5, 1.5, 5, 5], // 22
  [0.5, 0.5, 1.5, 4, 5], // 23
  [0.5, 0.5, 0.5, 2, 2], // 24
  [3, 3, 2.5, 2, 2], // 25
  [7, 6, 4.5, 3.5, 3.5], // 26
  [3, 3, 2.5, 1.5, 1.5], // 27
  [0, 0, 0, 0, 0], // 28
  [2, 2, 2, 2, 2], // 29
  [0.5, 1.5, 4, 6.25, 7], // 30
  [2.5, 3, 5, 6.25, 7], // 31
  [0.5, 0.5, 0.5, 0.5, 0.5], // 32
  [8, 8, 8, 8, 8], // 33
  [8, 8, 8, 8, 8], // 34
  [3.5, 3.5, 3.5, 3.5, 3.5], // 35
  [7, 7, 6, 2.25, 2], // 36
  [7, 4, 3, 1.5, 0.5], // 37
  [0, 0, 0, 0, 0], // 38
  [2, 2.5, 3, 3.5, 4], // 39
  [0.25, 0.25, 0.5, 1, 1], // 40
  [0.25, 0.25, 0.5, 1, 1], // 41
];
const H = [3, 3, 3, 4.25, 4.5];
const MIN = [53.77, 49.22, 46.37, 46.54, 48.85].map(Math.fround); // float32 wie im Spiel
const MAX = [90.01, 86.85, 84.78, 86.51, 86.87].map(Math.fround);
const STEPPED = new Set([40, 41]); // SPstFdaway, SPstHook

/** Wert, mit dem 2K14 aus einem Rohwert der .ROS rechnet (gerundet, nicht abgeschnitten) */
export const gameRating = (raw: number) => Math.min(99, 25 + Math.round(raw / 3));

const step = (v: number) => (v <= 40 ? 25 : v <= 60 ? 50 : v <= 80 ? 75 : 99);

/** Unbegrenzter Formelwert (für Tests und Feinvergleiche) */
export function ovr2kRaw(values: number[], pos: number, heightCm: number): number {
  const p = pos >= 0 && pos <= 4 ? pos : 2;
  let s = 0;
  for (let i = 0; i < 42; i++) {
    const w = W[i][p];
    if (w <= 0) continue;
    const v = values[i] ?? 25;
    s += w * (STEPPED.has(i) ? step(v) : v);
  }
  const x = (s + heightCm * Math.fround(0.393701) * H[p]) * 0.01;
  return 40 + (59 * (x - MIN[p])) / (MAX[p] - MIN[p]);
}

/** 2K-OVR aus 42 Werten (Skala 25–99, wie 2K14 sie verwendet), 2K-Position 0–4 und Größe in cm */
export function ovr2k(values: number[], pos: number, heightCm = [188, 196, 201, 206, 211][pos] ?? 201): number {
  const v = ovr2kRaw(values, pos, heightCm);
  return Math.max(25, Math.min(99, Math.trunc(v >= 0 ? v + 0.5 : v - 0.5)));
}
