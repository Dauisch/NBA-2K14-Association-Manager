// Kleine Geräusche fürs Live-Spiel, komplett per Web Audio erzeugt (keine Dateien nötig).
let ctx: AudioContext | null = null;
export const soundOn = () => localStorage.getItem('bm-sound') === '1';
export function setSound(on: boolean) { localStorage.setItem('bm-sound', on ? '1' : '0'); if (on) ac(); }

function ac(): AudioContext | null {
  if (!ctx) { try { ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return null; } }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noise(a: AudioContext, dur: number, gain: number, filt: BiquadFilterType, freq: number, q = 1, delay = 0) {
  const n = Math.floor(a.sampleRate * dur); const b = a.createBuffer(1, n, a.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(); src.buffer = b;
  const f = a.createBiquadFilter(); f.type = filt; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); const t = a.currentTime + delay;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.08, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination); src.start(t); src.stop(t + dur + 0.05);
}
function tone(a: AudioContext, freq: number, dur: number, gain: number, type: OscillatorType = 'square', delay = 0) {
  const o = a.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = a.createGain(); const t = a.currentTime + delay;
  g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}

export type Sfx = 'swish' | 'three' | 'dunk' | 'block' | 'miss' | 'buzzer' | 'whistle';
export function sfx(kind: Sfx) {
  if (!soundOn()) return;
  const a = ac(); if (!a) return;
  switch (kind) {
    case 'swish': noise(a, 0.25, 0.25, 'highpass', 4000, 0.7); break;
    case 'three': noise(a, 0.25, 0.25, 'highpass', 4000, 0.7); noise(a, 1.6, 0.18, 'bandpass', 900, 0.5, 0.1); break; // Netz + Jubel
    case 'dunk': noise(a, 0.18, 0.5, 'lowpass', 300, 1); noise(a, 1.2, 0.16, 'bandpass', 900, 0.5, 0.05); break;
    case 'block': noise(a, 0.15, 0.4, 'lowpass', 500, 2); break;
    case 'miss': noise(a, 0.12, 0.25, 'bandpass', 1800, 6); break; // Ring
    case 'buzzer': tone(a, 220, 0.9, 0.08, 'sawtooth'); tone(a, 223, 0.9, 0.06, 'square'); break;
    case 'whistle': tone(a, 2800, 0.28, 0.05, 'sine'); tone(a, 2950, 0.28, 0.04, 'sine', 0.02); break;
  }
}
