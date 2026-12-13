// Gesamtwertung (OVR), wie NBA 2K14 sie anzeigt, aus den 42 Dateiwerten geschätzt.
// Gefittet am 13.12.2026 an 84 von Luis im Spiel abgelesenen Werten (KMTS 26v9 EX, Ridge-Regression mit Positionsversatz).
// Genauigkeit (Kreuzvalidierung): im Mittel ±2,7, einzelne Spieler bis ±7. Mehr Ablesewerte machen sie genauer.
const W = [0.0201, 0.0342, 0.0294, 0.0249, 0.0151, 0.0065, 0.0186, -0.016, 0.0125, 0.0208, 0.0168, 0.0241, 0.0119, -0.0293, 0.0082, 0.0387, 0.0332, 0.0307, 0.0046, 0.0278, 0.06, 0.0614, -0.0016, 0.0639, 0.0551, 0.0021, 0.032, 0.0066, 0.0, 0.0194, 0.009, 0.0459, 0.0, 0.0538, 0.109, 0.0608, 0.0498, 0.0373, 0.0, 0.0655, 0.0158, 0.0042];
const POS = [-0.68, 1.605, 0.184, -1.173, 0.064];
const B0 = 5.424;

/** 2K-OVR aus 42 Werten (Reihenfolge RATING_KEYS, Skala 25–99) und 2K-Position 0–4 (PG..C) */
export function ovr2k(ratings: number[], pos: number): number {
  let v = B0 + (POS[pos] ?? 0);
  for (let i = 0; i < 42; i++) v += W[i] * (ratings[i] ?? 0);
  return Math.max(25, Math.min(99, Math.round(v)));
}
