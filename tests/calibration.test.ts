import { describe, it, expect } from 'vitest';
import { runCalibration } from '../src/engine/calibration';

describe('Kalibrierung', () => {
  for (const league of ['NBA', 'EL'] as const) {
    it(`${league}: Statistiken im Zielbereich`, () => {
      const r = runCalibration(league, 1500);
      console.table(r.rows);
      console.log(league, 'Minuten nach Rang:', r.minutes.join(' '), 'Close<=3:', r.values.close.toFixed(1), 'PF:', r.values.pf.toFixed(1));
      const bad = r.rows.filter(x => !x.ok);
      expect(bad).toEqual([]);
    }, 120000);
  }
});
