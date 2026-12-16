import { describe, it, expect } from 'vitest';
import { encodeDxt5, decodeDxt5, encodePortrait, blackToAlpha, CDF_PIXELS } from '../src/ros/portraits';

const psnr = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return 10 * Math.log10(255 ** 2 / (s / a.length)); };

describe('Porträt schreiben', () => {
  const W = 512, img = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const d = (y * W + x) * 4; img[d] = x / 2; img[d + 1] = y / 2; img[d + 2] = (x + y) / 4; img[d + 3] = (x - 256) ** 2 + (y - 256) ** 2 < 200 ** 2 ? 255 : 0; }
  it('DXT5 hin und zurück', () => {
    const back = decodeDxt5(encodeDxt5(img, W, W), W, W);
    expect(psnr(img, back)).toBeGreaterThan(35);
  });
  it('alle Mip-Stufen in genau einen Eintrag', () => {
    const e = encodePortrait(img);
    expect(e.length).toBe(CDF_PIXELS);
    const l1 = decodeDxt5(e.subarray(262144, 262144 + 65536), 256, 256);
    const d = (100 * 256 + 128) * 4; expect(Math.abs(l1[d] - 128)).toBeLessThan(8); expect(l1[d + 3]).toBe(255);
  });
  it('schwarzer Hintergrund wird transparent, Inneres bleibt', () => {
    const p = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < 64 * 64; i++) { const x = i % 64, y = i / 64 | 0, inside = x > 20 && x < 44 && y > 20; p[i * 4] = inside ? 200 : 5; p[i * 4 + 1] = inside ? 150 : 3; p[i * 4 + 2] = inside ? 120 : 2; p[i * 4 + 3] = 255; }
    p[(30 * 64 + 30) * 4] = 0; // dunkler Punkt innen bleibt deckend
    const o = blackToAlpha(p, 64, 64);
    expect(o[3]).toBe(0); expect(o[(30 * 64 + 30) * 4 + 3]).toBe(255); expect(o[(40 * 64 + 32) * 4 + 3]).toBe(255);
  });
});
