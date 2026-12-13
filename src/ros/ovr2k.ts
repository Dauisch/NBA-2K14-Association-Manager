// Gesamtwertung (OVR), wie NBA 2K14 sie anzeigt, aus den 42 Dateiwerten geschätzt.
// Gefittet am 13.12.2026 an 85 von Luis im Spiel abgelesenen Werten (KMTS 26v9 EX, Ridge-Regression mit Positionsversatz).
// Genauigkeit (Kreuzvalidierung): im Mittel ±2,7, einzelne Spieler bis ±7. Mehr Ablesewerte machen sie genauer.
const W = [0.0186, 0.0321, 0.0285, 0.0238, 0.0141, 0.009, 0.0203, -0.015, 0.0132, 0.0202, 0.0164, 0.0232, 0.0111, -0.0312, 0.0104, 0.0382, 0.0322, 0.0338, 0.0034, 0.0257, 0.0604, 0.0595, -0.0007, 0.0625, 0.0534, 0.0029, 0.0332, 0.0068, 0.0, 0.0179, 0.0051, 0.048, 0.0, 0.0576, 0.1064, 0.0622, 0.0503, 0.0412, 0.0, 0.0652, 0.0161, 0.005];
const POS = [-0.634, 1.685, 0.235, -1.35, 0.065];
const B0 = 5.472;

/** 2K-OVR aus 42 Werten (Reihenfolge RATING_KEYS, Skala 25–99) und 2K-Position 0–4 (PG..C) */
export function ovr2k(ratings: number[], pos: number): number {
  let v = B0 + (POS[pos] ?? 0);
  for (let i = 0; i < 42; i++) v += W[i] * (ratings[i] ?? 0);
  return Math.max(25, Math.min(99, Math.round(v)));
}
