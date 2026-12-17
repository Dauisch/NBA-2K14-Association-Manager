// @ts-nocheck: Node-APIs (fs, Buffer) ohne @types/node
// Kopfdateien: Gesichtstextur lesen und ersetzen. Braucht echte Dateien (nicht im Repo).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { readHeadFace, writeHeadFace, FACE_SIZE } from '../src/ros/heads';

const HEAD = process.env.HEAD_TEST ?? 'C:\\Users\\heinr\\Downloads\\2k14\\NB4 2KI4 - 2K27\\png15001.iff';
describe.skipIf(!existsSync(HEAD))('Kopfdateien', () => {
  const b = new Uint8Array(readFileSync(HEAD));
  it('liest die Gesichtstextur (512×512)', async () => {
    const f = await readHeadFace(b);
    expect(f.length).toBe(FACE_SIZE * FACE_SIZE * 4);
    let a = 0; for (let i = 3; i < f.length; i += 4) a += f[i];
    expect(a / (f.length / 4)).toBeGreaterThan(20);
  });
  it('ersetzt sie, Rest der Datei bleibt', async () => {
    const red = new Uint8ClampedArray(FACE_SIZE * FACE_SIZE * 4);
    for (let i = 0; i < red.length; i += 4) { red[i] = 200; red[i + 1] = 40; red[i + 2] = 40; red[i + 3] = 255; }
    const out = await writeHeadFace(b, red);
    const back = await readHeadFace(out);
    expect(Math.abs(back[0] - 200) + Math.abs(back[1] - 40) + Math.abs(back[2] - 40)).toBeLessThan(12);
    // Beschreibungsblock und Kopf unverändert, Anhang gleich
    expect(Buffer.from(out.subarray(out.length - 28012)).equals(Buffer.from(b.subarray(b.length - 28012)))).toBe(true);
    // Zweimal ersetzen = gleiche Größe
    const again = await writeHeadFace(out, red);
    expect(again.length).toBe(out.length);
  });
});
