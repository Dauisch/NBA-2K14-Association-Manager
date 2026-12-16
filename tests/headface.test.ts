// Gesicht aus Bild: Triangulierung und Verzerrung an synthetischen Punkten
import { describe, it, expect } from 'vitest';
import { delaunay, warpFace, FACE_OVAL, type Pt } from '../src/world/headface';

describe('Gesicht aus Bild', () => {
  it('Delaunay auf einem Gitter ergibt 2 Dreiecke je Zelle', () => {
    const pts: Pt[] = []; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) pts.push([x * 10 + (y % 2) * 0.01, y * 10]);
    expect(delaunay(pts).length).toBe(32);
  });
  it('legt das Bild innerhalb des Gesichts auf die Textur, Alpha bleibt', () => {
    const S = 128;
    // 468 Punkte gleichmäßig in einem Kreis um die Mitte, Bildpunkte = Texturpunkte (Identität)
    const pts: Pt[] = []; for (let i = 0; i < 468; i++) { const r = 40 * Math.sqrt((i + 0.5) / 468), a = i * 2.399963; pts.push([S / 2 + r * Math.cos(a), S / 2 + r * Math.sin(a)]); }
    FACE_OVAL.forEach((k, j) => { const a = (j / FACE_OVAL.length) * 2 * Math.PI; pts[k] = [S / 2 + 50 * Math.sin(a), S / 2 - 50 * Math.cos(a)]; });
    // Augen (Fläche behält die Textur) klein und abseits der Mitte
    for (const [ids, cx] of [[[33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7], 44], [[263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249], 84]] as [number[], number][])
      ids.forEach((k, j) => { const a = (j / ids.length) * 2 * Math.PI; pts[k] = [cx + 3 * Math.cos(a), 50 + 3 * Math.sin(a)]; });
    const tex = new Uint8ClampedArray(S * S * 4).fill(100); for (let i = 3; i < tex.length; i += 4) tex[i] = 170;
    const ph = new Uint8ClampedArray(S * S * 4).fill(200);
    const out = warpFace({ data: tex, w: S, h: S }, pts, { data: ph, w: S, h: S }, pts, { tone: 0, edge: 4 });
    const at = (x: number, y: number, c = 0) => out[(y * S + x) * 4 + c];
    expect(at(S / 2, S / 2)).toBeGreaterThan(190);   // Gesichtsmitte kommt aus dem Bild
    expect(at(2, 2)).toBe(100);                      // Ecke bleibt die Vorlage (tone 0)
    expect(at(S / 2, S / 2, 3)).toBe(170);           // Alpha der Vorlage
  });
});
