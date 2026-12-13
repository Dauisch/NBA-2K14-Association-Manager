import { describe, it, expect } from 'vitest';
import { decodeDxt5, parsePortraitIndex, portraitKey } from '../src/ros/portraits';
import { crc32 } from '../src/ros/codec';

describe('Porträts', () => {
  it('Schlüssel = CRC32 der Nummer, mindestens 4 Stellen', () => {
    const enc = (s: string) => new Uint8Array([...s].map(c => c.charCodeAt(0)));
    expect(portraitKey(303)).toBe(crc32(enc('0303')) >>> 0);
    expect(portraitKey(19959)).toBe(crc32(enc('19959')) >>> 0);
  });

  it('Verzeichnis: Anzahl bei 0x18, Tabelle ab 0x68 + Wert − 1, 20 Byte je Eintrag', () => {
    const b = new Uint8Array(0x100), dv = new DataView(b.buffer);
    dv.setUint32(0x18, 2, true); dv.setUint32(0x68, 0x19, true); // Tabelle ab 0x80
    dv.setUint32(0x80, portraitKey(1), true); dv.setUint32(0x94, portraitKey(2), true);
    const m = parsePortraitIndex(b);
    expect(m.get(portraitKey(2))).toBe(1);
  });

  it('DXT5: Farben und Alpha eines Blocks', () => {
    const blk = new Uint8Array(16);
    blk[0] = 255; blk[1] = 0; // Alpha 255…0, Indizes 0 → 255
    blk[8] = 0x00; blk[9] = 0xf8; // c0 = reines Rot (565)
    blk[10] = 0x1f; blk[11] = 0x00; // c1 = reines Blau
    blk[12] = 0b01; // Pixel 0 → c1
    const px = decodeDxt5(blk, 4, 4);
    expect([...px.slice(0, 4)]).toEqual([0, 0, 255, 255]);
    expect([...px.slice(4, 8)]).toEqual([255, 0, 0, 255]);
  });
});
