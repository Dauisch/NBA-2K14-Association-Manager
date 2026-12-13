// Gemeinsame Spielfeld-Zeichnung (FIBA/NBA-Maße) für Live-Spiel und Spielbericht.
import type { Team } from '../engine/types';
type XY = [number, number];
/** Spielfeldmaße in Metern (FIBA-Regelbuch bzw. NBA-Regelbuch) */
export interface CourtSpec { L: number; Wd: number; rim: number; bb: number; bbW: number; three: number; cornerY: number; cornerLen: number; key: number; ft: number; ftR: number; center: number; nc: number; hashes: number[]; side: number }
export const COURT_FIBA: CourtSpec = { L: 28, Wd: 15, rim: 1.575, bb: 1.2, bbW: 1.8, three: 6.75, cornerY: 6.6, cornerLen: 2.99, key: 4.9, ft: 5.8, ftR: 1.8, center: 1.8, nc: 1.25, hashes: [1.75, 2.6, 3.45, 4.3], side: 8.325 };
export const COURT_NBA: CourtSpec = { L: 28.65, Wd: 15.24, rim: 1.6, bb: 1.22, bbW: 1.83, three: 7.24, cornerY: 6.71, cornerLen: 4.27, key: 4.88, ft: 5.79, ftR: 1.83, center: 1.83, nc: 1.22, hashes: [2.13, 2.44, 3.35, 4.27], side: 8.53 };

const rgb = (c: string) => { const x = c.replace('#', ''); const f = x.length === 3 ? x.split('').map(ch => ch + ch).join('') : x; return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) || 0); };
const cdist = (p: string, q: string) => { const [a1, b1, c1] = rgb(p), [a2, b2, c2] = rgb(q); return Math.hypot(a1 - a2, b1 - b2, c1 - c2); };
/** Trikotfarben: Gast spielt in Weiß bzw. Ausweichfarbe, wenn sich die Farben zu ähnlich sind */
export function kits(h: Team, a: Team): [string[], string[]] {
  return [h.colors, cdist(h.colors[0], a.colors[0]) > 120 ? a.colors : cdist(h.colors[0], a.colors[1]) > 160 ? [a.colors[1], a.colors[0]] : ['#f4f4f4', a.colors[0]]];
}

/** Zeichenfunktionen für ein Canvas: Feld mit allen Linien, Korb mit Netz */
export function courtPainter(ctx: CanvasRenderingContext2D, W: number, H: number, CS: CourtSpec, h: Team) {
  const sc = Math.min(W / (CS.L + 1.6), H / (CS.Wd + 1.6)), HL = CS.L / 2, HW = CS.Wd / 2;
  const P = (x: number, y: number): XY => [W / 2 + x * sc, H / 2 + y * sc];
  function court() {
    const hc = h.colors[0];
    // Umfeld (außerhalb der Linien) und Parkett
    ctx.fillStyle = '#7a4f2a'; ctx.fillRect(0, 0, W, H);
    const [x0, y0] = P(-HL, -HW), [x1, y1] = P(HL, HW);
    ctx.fillStyle = '#c98b4a'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = '#00000010'; for (let i = x0; i < x1; i += 14) ctx.fillRect(i, y0, 7, y1 - y0);
    ctx.save(); ctx.strokeStyle = '#fffffff0'; ctx.lineWidth = Math.max(2, 0.05 * sc);
    const line = (a: XY, b: XY) => { const [ax, ay] = P(a[0], a[1]), [bx, by] = P(b[0], b[1]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); };
    // Außenlinien, Mittellinie, Mittelkreis (in Heimfarbe gefüllt)
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    line([0, -HW], [0, HW]);
    const [cx, cy] = P(0, 0);
    ctx.beginPath(); ctx.arc(cx, cy, CS.center * sc, 0, 7); ctx.fillStyle = hc + '55'; ctx.fill(); ctx.stroke();
    for (const dir of [-1, 1]) {
      const X = (d: number) => dir * (HL - d); // Abstand d von der Grundlinie -> Feld-x
      const rimX = X(CS.rim);
      // Zone (Rechteck), leicht eingefärbt
      const [kx0, ky0] = P(Math.min(X(0), X(CS.ft)), -CS.key / 2), [kx1, ky1] = P(Math.max(X(0), X(CS.ft)), CS.key / 2);
      ctx.fillStyle = hc + '40'; ctx.fillRect(kx0, ky0, kx1 - kx0, ky1 - ky0); ctx.strokeRect(kx0, ky0, kx1 - kx0, ky1 - ky0);
      // Freiwurfkreis: außen durchgezogen, innen gestrichelt
      const [fx, fy] = P(X(CS.ft), 0); const outA = dir > 0 ? Math.PI : 0;
      ctx.beginPath(); ctx.arc(fx, fy, CS.ftR * sc, outA - Math.PI / 2, outA + Math.PI / 2); ctx.stroke();
      ctx.setLineDash([0.3 * sc, 0.25 * sc]); ctx.beginPath(); ctx.arc(fx, fy, CS.ftR * sc, outA + Math.PI / 2, outA + 3 * Math.PI / 2); ctx.stroke(); ctx.setLineDash([]);
      // Aufstellmarkierungen an der Zone
      for (const d of CS.hashes) for (const sy of [-1, 1]) line([X(d), sy * CS.key / 2], [X(d), sy * (CS.key / 2 + 0.2)]);
      // Dreierlinie: gerade Stücke in den Ecken + Bogen
      for (const sy of [-1, 1]) line([X(0), sy * CS.cornerY], [X(CS.cornerLen), sy * CS.cornerY]);
      const [rx, ry] = P(rimX, 0); const th = Math.asin(CS.cornerY / CS.three);
      ctx.beginPath(); if (dir > 0) ctx.arc(rx, ry, CS.three * sc, Math.PI - th, Math.PI + th); else ctx.arc(rx, ry, CS.three * sc, -th, th); ctx.stroke();
      // No-Charge-Halbkreis
      ctx.beginPath(); if (dir > 0) ctx.arc(rx, ry, CS.nc * sc, Math.PI / 2, 3 * Math.PI / 2); else ctx.arc(rx, ry, CS.nc * sc, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      // Einwurf-/Coaching-Markierungen an den Seitenlinien
      for (const sy of [-1, 1]) line([X(CS.side), sy * HW], [X(CS.side), sy * (HW + 0.25)]);
      hoop(dir, 0, 0);
    }
    ctx.restore();
  }
  /** Korb von oben: Brett, Ring, Netz (swish = Netz zieht sich, shake = Ring wackelt nach Dunk/Abpraller) */
  function hoop(dir: number, swish: number, shake: number) {
    ctx.save();
    const rx = W / 2 + dir * (HL - CS.rim) * sc + Math.sin(performance.now() / 25) * shake * 3, ry = H / 2;
    const bbx = W / 2 + dir * (HL - CS.bb) * sc;
    ctx.fillStyle = '#ffffffee'; ctx.fillRect(bbx - 2, ry - CS.bbW / 2 * sc, 4, CS.bbW * sc);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bbx, ry); ctx.lineTo(rx + dir * 0.23 * sc, ry); ctx.stroke();
    // Netz
    const nr = 0.3 * sc, drop = nr * (0.55 + swish * 0.9);
    ctx.strokeStyle = `rgba(255,255,255,${0.55 + swish * 0.45})`; ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) { const an = i / 10 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(rx + Math.cos(an) * nr, ry + Math.sin(an) * nr); ctx.lineTo(rx + Math.cos(an + 0.5) * nr * 0.45, ry + Math.sin(an + 0.5) * nr * 0.45 + drop * 0.25); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(rx, ry + drop * 0.25, nr * 0.45, 0, 7); ctx.stroke();
    ctx.strokeStyle = swish > 0.3 ? '#ffd36b' : '#ff6a00'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(rx, ry, nr, 0, 7); ctx.stroke();
    ctx.restore();
  }
  return { sc, HL, HW, P, court, hoop };
}
