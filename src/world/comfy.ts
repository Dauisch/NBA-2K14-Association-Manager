// Spielerbilder mit dem eigenen ComfyUI (lokal, über BM-Sync als Durchreiche, weil ComfyUI Desktop kein CORS kennt).
// Die Seite füllt nur eine neutrale Stil-Vorlage (Brustbild, schwarzer Hintergrund, Trikotfarben, Teamname, Nummer)
// und das Referenzbild, das der Nutzer selbst wählt. Jeder weitere Text kommt vom Nutzer.
// Ohne BM-Sync oder ComfyUI bleibt alles wie bisher (eigenes Bild hochladen, Platzhalter).
import { SYNC_URL } from './sync2k';

export type Workflow = Record<string, { class_type: string; inputs: Record<string, any> }>;
export interface Preset { id: string; label: string; wf: Workflow }

/** Luis' Workflows (API-Format) ohne Prompt-Text und Bildnamen */
export const PRESETS: Preset[] = [
  { id: 'qwen-edit', label: 'Qwen Image 2.1 Edit (mit Referenzbild)', wf: {"13":{"inputs":{"aspect_ratio":"1:1 (Square)","megapixels":1,"multiple":32},"class_type":"ResolutionSelector"},"461":{"inputs":{"filename_prefix":"Qwen_image_2.1","format":"png","format.bit_depth":"8-bit","format.input_color_space":"sRGB","format.channels":"auto","images":["459:457",0]},"class_type":"SaveImageAdvanced"},"470":{"inputs":{"image":""},"class_type":"LoadImage"},"475":{"inputs":{"image":""},"class_type":"LoadImage"},"459:451":{"inputs":{"unet_name":"qwen_image_2.1_int8_convrot.safetensors","weight_dtype":"default"},"class_type":"UNETLoader"},"459:453":{"inputs":{"clip_name":"qwen3vl_8b_bf16.safetensors","type":"qwen_image","device":"default"},"class_type":"CLIPLoader"},"459:454":{"inputs":{"vae_name":"qwen_image_2.1_vae_bf16.safetensors"},"class_type":"VAELoader"},"459:456":{"inputs":{"width":["13",0],"height":["13",1],"batch_size":1},"class_type":"EmptyLatentImage"},"459:457":{"inputs":{"samples":["459:458",0],"vae":["459:454",0]},"class_type":"VAEDecode"},"459:458":{"inputs":{"seed":680169369031156,"steps":25,"cfg":1,"sampler_name":"euler","scheduler":"simple","denoise":1,"model":["459:469",0],"positive":["459:474",0],"negative":["459:474",1],"latent_image":["459:468",0]},"class_type":"KSampler"},"459:468":{"inputs":{"switch":false,"on_false":["459:474",2],"on_true":["459:456",0]},"class_type":"ComfySwitchNode"},"459:469":{"inputs":{"device":"auto","dtype":"default","model":["459:451",0]},"class_type":"QwenImage21Cache"},"459:474":{"inputs":{"prompt":"","negative_prompt":"","resolution":0,"clip":["459:453",0],"images.image_1":["470",0],"vae":["459:454",0],"images.image_2":["475",0]},"class_type":"TextEncodeQwenImage21"}} },
  { id: 'z-image', label: 'Z-Image Turbo (nur Text)', wf: {"9":{"inputs":{"filename_prefix":"z-image-turbo","images":["57:8",0]},"class_type":"SaveImage"},"57:30":{"inputs":{"clip_name":"qwen_3_4b.safetensors","type":"lumina2","device":"default"},"class_type":"CLIPLoader"},"57:29":{"inputs":{"vae_name":"ae.safetensors"},"class_type":"VAELoader"},"57:33":{"inputs":{"conditioning":["57:27",0]},"class_type":"ConditioningZeroOut"},"57:8":{"inputs":{"samples":["57:3",0],"vae":["57:29",0]},"class_type":"VAEDecode"},"57:28":{"inputs":{"unet_name":"z_image_turbo_bf16.safetensors","weight_dtype":"default"},"class_type":"UNETLoader"},"57:27":{"inputs":{"text":"","clip":["57:30",0]},"class_type":"CLIPTextEncode"},"57:13":{"inputs":{"width":1024,"height":1024,"batch_size":1},"class_type":"EmptySD3LatentImage"},"57:11":{"inputs":{"shift":3,"sampling":"flow","model":["57:28",0]},"class_type":"ModelSamplingAuraFlow"},"57:3":{"inputs":{"seed":1063708468753763,"steps":8,"cfg":1,"sampler_name":"res_multistep","scheduler":"simple","denoise":1,"model":["57:11",0],"positive":["57:27",0],"negative":["57:33",0],"latent_image":["57:13",0]},"class_type":"KSampler"}} },
];

const PROMPT_KEYS: Record<string, string> = { TextEncodeQwenImage21: 'prompt', TextEncodeQwenImageEdit: 'prompt', TextEncodeQwenImageEditPlus: 'prompt', CLIPTextEncode: 'text' };
const SAVE = new Set(['SaveImage', 'SaveImageAdvanced']);
const VIEW_ONLY = new Set(['ImageCompare', 'PreviewImage']);
const isRef = (v: any) => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'number';
const byId = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export interface WfInfo { images: string[]; prompt: { id: string; key: string } | null; samplers: string[]; saves: string[] }

/** Eingänge eines Workflows erkennen: Bild-Eingänge (LoadImage), Prompt-Knoten (positiver Eingang des Samplers), Ausgabe */
export function analyze(wf: Workflow): WfInfo {
  const ids = Object.keys(wf).sort(byId);
  const images = ids.filter(id => wf[id].class_type === 'LoadImage');
  const samplers = ids.filter(id => 'seed' in (wf[id].inputs ?? {}) || 'noise_seed' in (wf[id].inputs ?? {}));
  const saves = ids.filter(id => SAVE.has(wf[id].class_type));
  let prompt: WfInfo['prompt'] = null;
  // positiver Eingang des ersten Samplers, wenn er direkt ein Text-Knoten ist
  for (const sid of samplers) {
    const pos = wf[sid].inputs.positive;
    if (isRef(pos) && wf[pos[0]] && PROMPT_KEYS[wf[pos[0]].class_type]) { prompt = { id: pos[0], key: PROMPT_KEYS[wf[pos[0]].class_type] }; break; }
  }
  if (!prompt) { const id = ids.find(i => PROMPT_KEYS[wf[i].class_type]); if (id) prompt = { id, key: PROMPT_KEYS[wf[id].class_type] }; }
  return { images, prompt, samplers, saves: saves.length ? saves : ids.filter(id => wf[id].class_type === 'PreviewImage') };
}

/** Fertigen Auftrag bauen: Prompt setzen, Bilder setzen, fehlende Bild-Eingänge entfernen, neuer Zufalls-Seed */
export function buildPrompt(wf: Workflow, prompt: string, images: string[], seed = Math.floor(Math.random() * 2 ** 48)): Workflow {
  const w: Workflow = JSON.parse(JSON.stringify(wf));
  const info = analyze(w);
  if (!info.prompt) throw new Error('Kein Prompt-Knoten im Workflow gefunden');
  w[info.prompt.id].inputs[info.prompt.key] = prompt;
  const drop = new Set<string>(Object.keys(w).filter(id => VIEW_ONLY.has(w[id].class_type) && !info.saves.includes(id)));
  info.images.forEach((id, i) => { if (images[i]) w[id].inputs.image = images[i]; else drop.add(id); });
  for (const id of drop) delete w[id];
  for (const n of Object.values(w)) for (const [k, v] of Object.entries(n.inputs ?? {})) if (isRef(v) && !w[v[0]]) delete n.inputs[k];
  for (const id of info.samplers) { const inp = w[id]?.inputs; if (!inp) continue; if ('seed' in inp && !isRef(inp.seed)) inp.seed = seed; if ('noise_seed' in inp && !isRef(inp.noise_seed)) inp.noise_seed = seed; }
  return w;
}

// ---------- neutrale Stil-Vorlage ----------
const NAMED: [string, number, number, number][] = [
  ['black', 20, 20, 20], ['white', 245, 245, 245], ['gray', 128, 128, 128], ['silver', 192, 192, 192], ['red', 200, 30, 40], ['maroon', 120, 20, 40],
  ['orange', 240, 120, 20], ['gold', 230, 180, 40], ['yellow', 250, 220, 40], ['green', 30, 140, 60], ['dark green', 10, 80, 40], ['teal', 0, 128, 128],
  ['light blue', 110, 170, 230], ['royal blue', 30, 70, 200], ['navy blue', 15, 30, 80], ['purple', 100, 40, 150], ['pink', 230, 120, 170], ['brown', 110, 70, 40],
];
/** Hex-Farbe → einfacher englischer Farbname (Modelle verstehen Hex schlecht) */
export function colorName(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return hex;
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  let best = NAMED[0], bd = Infinity;
  for (const c of NAMED) { const d = (c[1] - r) ** 2 * 0.3 + (c[2] - g) ** 2 * 0.59 + (c[3] - b) ** 2 * 0.11; if (d < bd) { bd = d; best = c; } }
  return best[0];
}

export interface StyleOpts { team?: string; colors?: string[]; jersey?: number | string; ref?: boolean; jerseyRef?: boolean; heightCm?: number; weightKg?: number; pos?: string }
const POS_EN: Record<string, string> = { PG: 'point guard', SG: 'shooting guard', SF: 'small forward', PF: 'power forward', C: 'center' };
/** Bildaufbau, Fotografie, Trikot und Körperbau aus Spieldaten. Nie Gesicht, Haut, Haare o. Ä. einer Person:
 *  das kommt nur aus den Feldern, die der Nutzer selbst ausfüllt (`traitsText`). */
export function styleTemplate(o: StyleOpts): string {
  const names = [...new Set((o.colors ?? []).slice(0, 2).map(colorName))];
  const ft = o.heightCm ? `${Math.floor(o.heightCm / 30.48)}'${Math.round((o.heightCm / 2.54) % 12)}"` : '';
  const build = [o.heightCm ? `${ft} (${Math.round(o.heightCm)} cm)` : '', o.weightKg ? `${Math.round(o.weightKg * 2.2046)} lb` : ''].filter(Boolean).join(', ');
  const role = POS_EN[o.pos ?? ''] ?? 'basketball player';
  const parts = [
    o.ref ? 'Official NBA-style media day headshot of the person shown in <image1>. Keep the identity, face and head of the person in <image1> exactly unchanged; only change clothing, framing, lighting and background.'
      : `Official NBA-style media day headshot of a professional ${role}.`,
    build ? `Athletic professional ${role} build, ${build}, broad shoulders and toned arms in proportion to that size.` : '',
    'Framing: head and shoulders down to mid-chest, head centered in the upper third with a little space above the hair, shoulders square to the camera, looking straight into the lens, relaxed confident expression, mouth closed or a slight smile.',
    o.jerseyRef ? 'Wearing exactly the basketball jersey shown in <image2>, sleeveless tank top.'
      : `Wearing a sleeveless basketball game jersey (tank top)${names.length ? ` in ${names[0]}` : ''}${names[1] ? ` with ${names[1]} trim on the collar and armholes` : ''}, breathable mesh fabric with fine perforation texture, natural fabric folds.`,
    o.team || (o.jersey !== undefined && o.jersey !== '') ? `${o.team ? `The wordmark "${o.team}" is printed across the chest` : 'Printed on the chest'}${o.jersey !== undefined && o.jersey !== '' ? `${o.team ? ' above' : ''} the large number ${o.jersey} in athletic block font${names[1] ? ` with ${names[1]} outline` : ''}` : ''}, crisp and legible.` : '',
    'Photography: shot on a full-frame DSLR with an 85 mm portrait lens at f/8, large softbox key light from the front left, soft fill light, subtle rim light separating the shoulders from the background, true-to-life colors, natural realistic skin texture with fine pores and a light natural sheen, no retouching look, tack-sharp focus on the eyes, high detail, 8k.',
    'Background: solid pure black (#000000), completely even, no gradient, no shadows, no studio equipment visible, nothing else in the frame.',
    'Photorealistic, not a drawing, not a 3D render, no text other than the jersey print, no watermark, no logos of real brands.',
  ];
  return parts.filter(Boolean).join(' ');
}

/** Merkmale, die der Nutzer selbst einträgt (die Seite füllt hier nie etwas vor) */
export const TRAIT_FIELDS = [
  { key: 'hair', label: 'Haare', en: 'Hair' },
  { key: 'beard', label: 'Bart', en: 'Facial hair' },
  { key: 'face', label: 'Gesicht', en: 'Face' },
  { key: 'extra', label: 'Besonderheiten (Tattoos, Stirnband, Schmuck …)', en: 'Details' },
] as const;
export type Traits = Partial<Record<(typeof TRAIT_FIELDS)[number]['key'] | 'free', string>>;
export function traitsText(t: Traits): string {
  const parts = TRAIT_FIELDS.map(f => t[f.key]?.trim() ? `${f.en}: ${t[f.key]!.trim().replace(/\.$/, '')}.` : '').filter(Boolean);
  if (t.free?.trim()) parts.push(t.free.trim());
  return parts.join(' ');
}

// ---------- Verbindung (über BM-Sync) ----------
const KEY = 'bm-comfy';
export interface ComfyCfg { port: string; preset: string; custom?: Workflow; customName?: string }
export function comfyCfg(): ComfyCfg {
  try {
    const c: ComfyCfg = { port: 'auto', preset: 'qwen-edit', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    // 16.12.: Standard ist wieder Qwen Edit (Foto + 2K-Vorlage); eigener Workflow nur noch bewusst unter „Erweitert“
    if (!localStorage.getItem(KEY + '-v2')) { localStorage.setItem(KEY + '-v2', '1'); c.preset = 'qwen-edit'; localStorage.setItem(KEY, JSON.stringify(c)); }
    return c;
  } catch { return { port: 'auto', preset: 'qwen-edit' }; }
}
export const saveComfyCfg = (c: ComfyCfg) => localStorage.setItem(KEY, JSON.stringify(c));
export function activeWorkflow(c: ComfyCfg): Workflow { return c.preset === 'custom' && c.custom ? c.custom : (PRESETS.find(p => p.id === c.preset) ?? PRESETS[0]).wf; }

const base = (c: ComfyCfg) => `${SYNC_URL}/comfy/${/^\d+$/.test(c.port) ? c.port : 'auto'}`;
async function call<T>(c: ComfyCfg, path: string, init?: RequestInit, ms = 15000): Promise<T> {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  let r: Response;
  try { r = await fetch(base(c) + path, { ...init, signal: ac.signal, cache: 'no-store' }); }
  catch { throw new Error('BM-Sync nicht erreichbar. Bitte „2K14-Sync starten.cmd“ öffnen (neue Version).'); }
  finally { clearTimeout(t); }
  const txt = await r.text();
  let j: any = null; try { j = JSON.parse(txt); } catch { /* kein JSON */ }
  if (!r.ok) {
    const ne = j?.node_errors ? Object.values(j.node_errors as Record<string, any>).flatMap((n: any) => (n.errors ?? []).map((e: any) => `${n.class_type}: ${e.message} ${e.details ?? ''}`)).join('; ') : '';
    const msg = typeof j?.error === 'string' ? j.error : j?.error?.message ?? '';
    throw new Error((msg + (ne ? ` (${ne})` : '')) || `Fehler ${r.status}`);
  }
  return j as T;
}

/** ComfyUI erreichbar? Liefert Grafikkarte und Version */
export async function comfyPing(c: ComfyCfg): Promise<string> {
  const j = await call<any>(c, '/system_stats', undefined, 6000);
  return [j?.devices?.[0]?.name, j?.system?.comfyui_version && `ComfyUI ${j.system.comfyui_version}`].filter(Boolean).join(' · ') || 'verbunden';
}

export async function comfyUpload(c: ComfyCfg, file: Blob, name: string): Promise<string> {
  const fd = new FormData(); fd.append('image', file, name); fd.append('overwrite', 'true'); fd.append('subfolder', 'bm');
  const j = await call<{ name: string; subfolder?: string }>(c, '/upload/image', { method: 'POST', body: fd }, 60000);
  return j.subfolder ? `${j.subfolder}/${j.name}` : j.name;
}

export interface ComfyImage { filename: string; subfolder: string; type: string }
/** Auftrag senden und warten, bis ein Bild fertig ist (höchstens 10 Minuten) */
export async function comfyRun(c: ComfyCfg, wf: Workflow, onState?: (t: string) => void): Promise<Blob> {
  const { prompt_id } = await call<{ prompt_id: string }>(c, '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: wf, client_id: 'bm-2k14' }) });
  const saves = analyze(wf).saves;
  const t0 = Date.now();
  while (Date.now() - t0 < 600000) {
    await new Promise(r => setTimeout(r, 1500));
    const h = await call<Record<string, any>>(c, `/history/${prompt_id}`).catch(() => null);
    const e = h?.[prompt_id];
    onState?.(`Erzeuge … ${Math.round((Date.now() - t0) / 1000)} s`);
    if (!e) continue;
    if (e.status?.status_str === 'error') {
      const m = (e.status.messages ?? []).find((x: any) => x[0] === 'execution_error')?.[1];
      throw new Error(m ? `${m.node_type}: ${m.exception_message}` : 'ComfyUI meldet einen Fehler');
    }
    const outs = e.outputs ?? {};
    const img: ComfyImage | undefined = [...saves, ...Object.keys(outs)].map(id => outs[id]?.images?.[0]).find(Boolean);
    if (img) {
      const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder ?? '', type: img.type ?? 'output' });
      const r = await fetch(`${base(c)}/view?${q}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('Bild konnte nicht geladen werden');
      return await r.blob();
    }
    if (e.status?.completed) throw new Error('Fertig, aber kein Bild in der Ausgabe');
  }
  throw new Error('Zeitüberschreitung (10 Minuten)');
}

// ---------- Merkmale per lokaler Vision-KI (Luis' eigenes Modell beschreibt sein eigenes Referenzbild) ----------
const KEYS = '"hair", "beard", "face", "extra"';
export const DESCRIBE_PROMPT = `You help prepare prompts for an image generator that recreates the person in the attached reference photo as a studio headshot. Describe only what is visible about the person's head in the photo, in short precise English phrases for an image generator: hair (color, length, texture, style, hairline), facial hair (or "clean-shaven"), face (skin tone, face shape, eyebrows, eyes, nose, lips, notable expression lines) and extra (visible tattoos, accessories like headband or jewelry, glasses). Do not guess names or identities. Answer only with a JSON object with the keys ${KEYS}, each a string (empty string if not visible).`;
export function comparePrompt(current: Record<string, string>): string {
  return `Image 1 is the reference photo of a person. Image 2 is a generated headshot that should show the same person. The generator was given these traits: ${JSON.stringify(current)}. Compare the person's head in both images and find visible differences (hair, facial hair, skin tone, face shape, eyes, nose, lips, tattoos, accessories). Then write improved traits that would make the generator match image 1 more closely: keep what was right, fix what differs, be specific. Do not guess names or identities. Answer only with a JSON object with the keys ${KEYS}, "notes" (one short sentence in German about the main differences) and "score" (0-10, how well image 2 matches image 1).`;
}


/** Kopf-Tausch in ein vorhandenes 2K-Porträt eines Mitspielers: Ausschnitt, Größe, Licht und Trikot kommen aus <image1>,
 *  nur die Person aus dem Foto des Nutzers (<image2>). Keine Aussehensbeschreibung, nur Anweisungen zum Bildaufbau. */
export function swapPrompt(jersey?: number | string): string {
  // Im Test 16.12. (Luis' ComfyUI) bewährt: „Head swap“ mit Bild 1 = 2K-Vorlage, sonst übernimmt Qwen das Trikot aus dem Foto
  return [
    'Head swap. In <image1>, replace only the head and face with the head and face of the person in <image2> (face, hair, facial hair, skin tone from <image2>).',
    'Everything below the neck stays exactly as in <image1>: the same jersey with the same trim, logos, lettering and colors, the same shoulders and body, the same framing, head size and position, lighting and plain black background.',
    'Do not use any clothing from <image2>.',
    jersey !== undefined && jersey !== '' ? `If a jersey number is visible, it is ${jersey}.` : '',
    'Photorealistic.',
  ].filter(Boolean).join(' ');
}
