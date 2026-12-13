// Taktik-Vorlagen: Systeme speichern und mit einem Tipp laden (auch im Live-Spiel).
import type { Tactics } from '../engine/types';
import type { GameState } from './state';

export const PRESET_KEYS = ['offense', 'defense', 'pnrD', 'helpD', 'pace', 'pressure', 'threes', 'crash'] as const;
export type PresetTac = Pick<Tactics, typeof PRESET_KEYS[number]>;
export interface TacPreset { name: string; tac: PresetTac }

export const presets = (s: GameState): TacPreset[] => s.tacPresets ?? [];

export function savePreset(s: GameState, name: string, t: Tactics): string {
  const n = name.trim().slice(0, 30);
  if (!n) return 'Bitte einen Namen eingeben.';
  const tac = Object.fromEntries(PRESET_KEYS.map(k => [k, t[k]])) as PresetTac;
  const list = presets(s).filter(p => p.name !== n);
  if (list.length >= 8) return 'Höchstens 8 Vorlagen: lösche zuerst eine.';
  s.tacPresets = [...list, { name: n, tac }];
  return '';
}

export function deletePreset(s: GameState, name: string) { s.tacPresets = presets(s).filter(p => p.name !== name); }

/** Übernimmt die Vorlage in eine Taktik (Aufstellung, Minuten usw. bleiben). */
export function presetPatch(p: TacPreset): Partial<Tactics> {
  return Object.fromEntries(PRESET_KEYS.filter(k => p.tac[k] !== undefined).map(k => [k, p.tac[k]])) as Partial<Tactics>;
}
