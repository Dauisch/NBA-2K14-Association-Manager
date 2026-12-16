// Ein Spielerbild mit ComfyUI erzeugen, im Stil der 2K-Porträts. Gemeinsam für Bild-Dialog und Stapel.
// Weg A (Standard): Qwen Edit, Bild 1 = 2K-Porträt eines Mitspielers aus dem aktuellen Team (Ausschnitt, Trikot, Licht),
// Bild 2 = Foto des Nutzers (Person). Weg B (ohne Mod-Ordner oder eigener Workflow): neutrale Vorlage + enger Zuschnitt.
import type { Player } from '../engine/types';
import type { GameState } from '../world/state';
import { teamName } from '../world/state';
import { PRESETS, analyze, buildPrompt, comfyRun, comfyUpload, styleTemplate, swapPrompt, traitsText, type ComfyCfg, type Traits, type Workflow } from '../world/comfy';
import { ownKey, teamStyleRef, normalizePortrait } from './portraits';

export const traitsKey = (p: Player) => `bm-comfy-x-${ownKey(p)}`;
export function loadTraits(p: Player): Traits {
  const v = localStorage.getItem(traitsKey(p)) ?? '';
  try { const j = JSON.parse(v); if (j && typeof j === 'object') return j; } catch { /* alter Freitext */ }
  return v ? { free: v } : {};
}

export interface GenOpts { cfg: ComfyCfg; wf?: Workflow; traits?: Traits; promptOverride?: string; onStep?: (t: string) => void }

export async function generatePortrait(s: GameState, p: Player, photo: Blob | null, o: GenOpts): Promise<{ blob: Blob; mode: 'team' | 'text' }> {
  const wf = o.wf ?? PRESETS[0].wf;
  const slots = analyze(wf).images.length;
  const extra = traitsText(o.traits ?? loadTraits(p));
  const step = o.onStep ?? (() => {});
  const style = slots >= 2 && photo ? await teamStyleRef(p, Object.values(s.players)).catch(() => null) : null;
  let imgs: string[], prompt: string;
  step('Lade Bilder hoch …');
  if (style && photo) {
    imgs = [await comfyUpload(o.cfg, style, `bm_${ownKey(p)}_team.png`), await comfyUpload(o.cfg, photo, `bm_${ownKey(p)}_foto.png`)];
    prompt = o.promptOverride ?? [swapPrompt(p.jersey), extra].filter(Boolean).join(' ');
  } else {
    const team = p.teamId ? s.teams[p.teamId] : null;
    imgs = slots > 0 && photo ? [await comfyUpload(o.cfg, photo, `bm_${ownKey(p)}_foto.png`)] : [];
    prompt = o.promptOverride ?? [styleTemplate({ team: team ? teamName(team) : undefined, colors: team?.colors, jersey: p.jersey, ref: imgs.length > 0, heightCm: p.heightCm, weightKg: p.weightKg, pos: p.pos }), extra].filter(Boolean).join(' ');
  }
  step('Warte auf ComfyUI …');
  const raw = await comfyRun(o.cfg, buildPrompt(wf, prompt, imgs), step);
  return { blob: await normalizePortrait(raw, !style), mode: style ? 'team' : 'text' };
}
