import { describe, it, expect } from 'vitest';
import { PRESETS, analyze, buildPrompt, styleTemplate, colorName, traitsText } from '../src/world/comfy';

describe('ComfyUI-Workflows', () => {
  it('erkennt Eingänge der mitgelieferten Workflows', () => {
    const q = analyze(PRESETS[0].wf), z = analyze(PRESETS[1].wf);
    expect(q.images).toEqual(['470', '475']);
    expect(q.prompt).toEqual({ id: '459:474', key: 'prompt' });
    expect(q.saves).toEqual(['461']);
    expect(z.images).toEqual([]);
    expect(z.prompt).toEqual({ id: '57:27', key: 'text' });
    expect(z.saves).toEqual(['9']);
  });
  it('setzt Prompt, Bild und Seed, entfernt fehlendes Bild 2', () => {
    const w = buildPrompt(PRESETS[0].wf, 'X', ['bm/a.png'], 42);
    expect(w['459:474'].inputs.prompt).toBe('X');
    expect(w['470'].inputs.image).toBe('bm/a.png');
    expect(w['475']).toBeUndefined();
    expect('images.image_2' in w['459:474'].inputs).toBe(false);
    expect(w['459:458'].inputs.seed).toBe(42);
    expect(PRESETS[0].wf['459:474'].inputs.prompt).toBe('');
  });
  it('Vorlage nur mit Bildaufbau und Trikot', () => {
    expect(colorName('#552583')).toBe('purple');
    const t = styleTemplate({ team: 'Testers', colors: ['#552583', '#FDB927'], jersey: 23, ref: true });
    expect(t).toContain('<image1>'); expect(t).toContain('"Testers"'); expect(t).toContain('number 23'); expect(t).toContain('solid pure black');
    expect(traitsText({ hair: 'short', free: 'x' })).toBe('Hair: short. x');
    expect(styleTemplate({ heightCm: 203, weightKg: 100, pos: 'SF' })).toContain(`6'8"`);
  });
});
