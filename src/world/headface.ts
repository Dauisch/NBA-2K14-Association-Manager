// Gesicht aus Bild: ein vom Nutzer gewähltes Bild auf die Gesichtstextur eines 2K14-Kopfes legen.
// Beide Bilder bekommen dieselben 468 Gesichtspunkte (MediaPipe Face Mesh, im Browser). Die Textur eines 2K-Kopfes
// ist eine flach abgewickelte Vorderansicht, darum findet der Detektor das Gesicht auch dort (16.12. an zwei Köpfen geprüft).
// Das Bild wird je Dreieck (Delaunay über die Texturpunkte) in die Textur verzerrt, am Rand weich eingeblendet und
// der Rest des Kopfes im Hautton angeglichen. Modell und Alphakanal der Textur bleiben unverändert.

export type Pt = [number, number];
export interface Rgba { data: Uint8ClampedArray; w: number; h: number }

/** Gesichtspunkte ohne Iris (MediaPipe liefert 478, die letzten 10 sind Iris) */
export const MESH_POINTS = 468;
/** Gesichtsumriss (MediaPipe FACE_OVAL), im Uhrzeigersinn ab Stirnmitte */
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
/** Augenöffnungen: dort liegt im Spiel der Augapfel, im Foto sitzt die Iris; diese Fläche behält die Textur */
const EYE_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const EYE_R = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];

/** Delaunay-Triangulierung (Bowyer-Watson), liefert Indexdreiecke */
export function delaunay(pts: Pt[]): [number, number, number][] {
  const n = pts.length;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const d = Math.max(maxX - minX, maxY - minY) * 20, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P: Pt[] = [...pts, [mx - d, my - d], [mx + d, my - d], [mx, my + d]];
  type T = { a: number; b: number; c: number; x: number; y: number; r: number };
  const circ = (a: number, b: number, c: number): T => {
    const [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c];
    const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)) || 1e-12;
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / D;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / D;
    return { a, b, c, x: ux, y: uy, r: (ax - ux) ** 2 + (ay - uy) ** 2 };
  };
  let tris: T[] = [circ(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const [px, py] = P[i];
    const bad: T[] = [], keep: T[] = [];
    for (const t of tris) ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r ? bad : keep).push(t);
    const edges = new Map<string, [number, number]>();
    for (const t of bad) for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
      const k = u < v ? `${u},${v}` : `${v},${u}`;
      if (edges.has(k)) edges.delete(k); else edges.set(k, [u, v]);
    }
    for (const [u, v] of edges.values()) keep.push(circ(u, v, i));
    tris = keep;
  }
  return tris.filter(t => t.a < n && t.b < n && t.c < n).map(t => [t.a, t.b, t.c]);
}

function inside(poly: Pt[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Weiche Maske: 1 innen, zum Rand hin abfallend (mehrfacher Boxfilter) */
function feather(mask: Float32Array, w: number, h: number, r: number, passes = 3) {
  let a = mask, b = new Float32Array(mask.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { b[y * w + x] = s / (2 * r + 1); s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
  }
  return a;
}

function sample(img: Rgba, x: number, y: number, out: number[]) {
  x = Math.min(img.w - 1.001, Math.max(0, x)); y = Math.min(img.h - 1.001, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const i = (y0 * img.w + x0) * 4, j = i + img.w * 4, d = img.data;
  for (let c = 0; c < 3; c++) out[c] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy;
}

export interface WarpOptions {
  /** Hautton des übrigen Kopfes an das Bild angleichen (0 = Kopf bleibt, 1 = ganz wie das Bild) */
  tone?: number;
  /** Breite des weichen Übergangs am Gesichtsrand in Texturpixeln */
  edge?: number;
}

/**
 * tex: Gesichtstextur des Kopfes (RGBA), texPts: deren Gesichtspunkte in Pixeln; photo/photoPts ebenso für das Bild.
 * Ergebnis: neue Textur gleicher Größe, Alphakanal der Vorlage bleibt.
 */
export function warpFace(tex: Rgba, texPts: Pt[], photo: Rgba, photoPts: Pt[], opt: WarpOptions = {}): Uint8ClampedArray {
  const { w, h } = tex, N = Math.min(MESH_POINTS, texPts.length, photoPts.length);
  if (N < 100) throw new Error('Zu wenige Gesichtspunkte');
  const tp = texPts.slice(0, N), pp = photoPts.slice(0, N);
  const tris = delaunay(tp);
  const oval = FACE_OVAL.map(i => tp[i]), eyeL = EYE_L.map(i => tp[i]), eyeR = EYE_R.map(i => tp[i]);
  // 1. Bild in Texturkoordinaten verzerren
  const warped = new Float32Array(w * h * 3), mask = new Float32Array(w * h), px = [0, 0, 0];
  for (const [a, b, c] of tris) {
    const [ax, ay] = tp[a], [bx, by] = tp[b], [cx, cy] = tp[c];
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const l1 = ((by - cy) * (qx - cx) + (cx - bx) * (qy - cy)) / den, l2 = ((cy - ay) * (qx - cx) + (ax - cx) * (qy - cy)) / den, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const sx = l1 * pp[a][0] + l2 * pp[b][0] + l3 * pp[c][0], sy = l1 * pp[a][1] + l2 * pp[b][1] + l3 * pp[c][1];
      sample(photo, sx, sy, px);
      const k = y * w + x; warped[k * 3] = px[0]; warped[k * 3 + 1] = px[1]; warped[k * 3 + 2] = px[2];
      mask[k] = inside(oval, qx, qy) && !inside(eyeL, qx, qy) && !inside(eyeR, qx, qy) ? 1 : 0;
    }
  }
  // 2. Hautton: Mittelwert im inneren Gesicht (ohne Augen) von Bild und Vorlage vergleichen
  const sumT = [0, 0, 0], sumP = [0, 0, 0]; let n = 0;
  for (let k = 0; k < w * h; k++) if (mask[k]) { for (let c = 0; c < 3; c++) { sumT[c] += tex.data[k * 4 + c]; sumP[c] += warped[k * 3 + c]; } n++; }
  if (!n) throw new Error('Gesicht liegt außerhalb der Textur');
  const tone = opt.tone ?? 1;
  const gain = [0, 1, 2].map(c => Math.min(2.5, Math.max(0.4, (sumP[c] + 1) / (sumT[c] + 1))) ** tone);
  // 3. Weicher Rand (nach innen), dann mischen
  const edge = Math.max(2, Math.round(opt.edge ?? 10));
  const soft = feather(mask.slice(), w, h, Math.ceil(edge / 2));
  const out = new Uint8ClampedArray(tex.data.length);
  for (let k = 0; k < w * h; k++) {
    const m = mask[k] ? Math.min(1, Math.max(0, soft[k] * 2 - 1)) : 0;
    for (let c = 0; c < 3; c++) out[k * 4 + c] = tex.data[k * 4 + c] * gain[c] * (1 - m) + warped[k * 3 + c] * m;
    out[k * 4 + 3] = tex.data[k * 4 + 3];
  }
  return out;
}
