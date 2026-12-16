// Dialog „Spielerbild“: eigenes Bild hochladen, Links zur Bildersuche, optional mit dem eigenen ComfyUI erzeugen.
// Die Seite schreibt keine Beschreibung des Aussehens: nur die neutrale Vorlage (Bildaufbau, Trikot) + Referenzbild des Nutzers.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Player } from '../engine/types';
import type { GameState } from '../world/state';
import { teamName } from '../world/state';
import { Modal, toast } from './components';
import { Icon } from './icons';
import { Face, setOwnImage, ownKey, usePortraitStatus, slotOf, writePortrait2k, restorePortrait2k, readOwnHead, writeOwnHead } from './portraits';
import { readHeadFace, writeHeadFace, FACE_SIZE } from '../ros/heads';
import { warpFace, type Pt } from '../world/headface';
import { landmarks } from './landmarks';
import { localConfig, localModels, localVision, localCanSee, parseJsonLoose } from '../world/chat';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import { PRESETS, analyze, activeWorkflow, buildPrompt, comfyCfg, comfyPing, comfyRun, comfyUpload, saveComfyCfg, styleTemplate, traitsText, TRAIT_FIELDS, DESCRIBE_PROMPT, comparePrompt, type ComfyCfg, type Traits } from '../world/comfy';

const extraKey = (p: Player) => `bm-comfy-x-${ownKey(p)}`;

/** Bild verkleinert als Base64-JPEG (für die lokale KI) */
async function b64(blob: Blob, max = 768): Promise<string> {
  const bmp = await createImageBitmap(blob); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}

/** Bild direkt in 2K14 (portrait.cdf im Mod-Ordner) */
function InGame({ p }: { p: Player }) {
  const st = usePortraitStatus();
  const [busy, setBusy] = useState('');
  const [transparent, setTransparent] = useState(true);
  if (st.status !== 'ready') return <div class="small muted">Ins Spiel übernehmen: erst unter Einstellungen → Spielerbilder den Mod-Ordner freigeben.</div>;
  const slot = slotOf(p);
  if (slot === undefined) return <div class="small muted">Dieser Spieler hat in 2K14 keinen eigenen Porträtplatz, das Bild bleibt nur im Manager.</div>;
  const go = (f: () => Promise<void>, ok: string) => async () => { setBusy('…'); try { await f(); toast(ok); } catch (e: any) { toast(String(e?.message ?? e)); } setBusy(''); };
  return <div class="grid" style={{ gap: 6 }}>
    <div class="row wrap" style={{ gap: 8 }}>
      <button class="btn" disabled={!!busy} onClick={go(() => writePortrait2k(p, transparent, setBusy), 'Bild im Spiel gespeichert')}><Icon n="download" /> {busy || 'Ins Spiel übernehmen'}</button>
      <button class="btn ghost" disabled={!!busy} onClick={go(() => restorePortrait2k(p, setBusy), '2K-Originalbild wiederhergestellt')}>2K-Original zurück</button>
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={transparent} onChange={e => setTransparent((e.target as HTMLInputElement).checked)} /> Schwarzer Hintergrund transparent</label>
    </div>
    <div class="small muted">Schreibt direkt in die portrait.cdf deines Mod-Ordners (2K14 vorher schließen). Das Original wird beim ersten Mal als portrait_ORIGINAL.cdf gesichert.</div>
  </div>;
}


const toCanvas = (src: CanvasImageSource, w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(src, 0, 0, w, h); return c; };
const rgbaCanvas = (px: Uint8ClampedArray, size: number) => { const c = document.createElement('canvas'); c.width = c.height = size; const o = new Uint8ClampedArray(px); for (let i = 3; i < o.length; i += 4) o[i] = 255; c.getContext('2d')!.putImageData(new ImageData(o, size, size), 0, 0); return c; };
const texPts = new Map<number, Pt[]>();

/** Gesicht aus Bild: Bild auf die Gesichtstextur des eigenen Kopfes (png<Nr>.iff) legen */
function HeadFromImage({ p }: { p: Player }) {
  const st = usePortraitStatus();
  const num = p.ext2k?.head;
  const [photo, setPhoto] = useState<{ c: HTMLCanvasElement; pts: Pt[] } | null>(null);
  const [tone, setTone] = useState(1);
  const [edge, setEdge] = useState(12);
  const [prev, setPrev] = useState<{ before: string; after: string; px: Uint8ClampedArray; orig: Uint8Array } | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  if (num === undefined) return <div class="small muted">Eigener Kopf im Spiel: Dieser Spieler hat noch keine eigene Kopfdatei. Die bekommen Rookies beim Übertragen nach 2K14, wenn der Mod-Ordner freigegeben ist.</div>;
  if (st.status !== 'ready') return <div class="small muted">Eigener Kopf im Spiel: erst unter Einstellungen → Spielerbilder den Mod-Ordner freigeben.</div>;
  const run = async (f: () => Promise<void>) => { setErr(''); try { await f(); } catch (e: any) { setErr(String(e?.message ?? e)); } setBusy(''); };
  async function pickPhoto(file: File) {
    setBusy('Suche Gesicht im Bild …');
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const c = toCanvas(bmp, Math.round(bmp.width * k), Math.round(bmp.height * k));
    const pts = await landmarks(c);
    if (!pts) throw new Error('Im Bild wurde kein Gesicht gefunden. Am besten ein Bild von vorn, neutraler Ausdruck, gut ausgeleuchtet.');
    setPhoto({ c, pts }); await build({ c, pts }, tone, edge);
  }
  async function build(ph: { c: HTMLCanvasElement; pts: Pt[] }, t: number, e: number) {
    setBusy('Lege das Gesicht auf den Kopf …');
    const { orig } = await readOwnHead(num!);
    const tex = await readHeadFace(orig);
    let tp = texPts.get(num!);
    if (!tp) { const found = await landmarks(rgbaCanvas(tex, FACE_SIZE)); if (!found) throw new Error('In der Kopftextur wurde kein Gesicht gefunden'); tp = found; texPts.set(num!, tp); }
    const g = ph.c.getContext('2d')!.getImageData(0, 0, ph.c.width, ph.c.height);
    const px = warpFace({ data: tex, w: FACE_SIZE, h: FACE_SIZE }, tp, { data: g.data, w: ph.c.width, h: ph.c.height }, ph.pts, { tone: t, edge: e });
    setPrev({ before: rgbaCanvas(tex, FACE_SIZE).toDataURL(), after: rgbaCanvas(px, FACE_SIZE).toDataURL(), px, orig });
  }
  return <div class="grid" style={{ gap: 8 }}>
    <h3 style={{ margin: 0 }}>Eigener Kopf im Spiel</h3>
    <div class="small muted">Legt ein Bild, das du auswählst, auf die Gesichtstextur von png{num}.iff. Die Kopfform bleibt, nur das Gesicht ändert sich. Am besten ein Bild von vorn mit neutralem Ausdruck.</div>
    <div class="row wrap" style={{ gap: 8 }}>
      <label class="btn"><Icon n="upload" /> Bild wählen<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) run(() => pickPhoto(f)); }} /></label>
      <button class="btn ghost" disabled={!!busy} onClick={() => run(async () => { setBusy('Setze zurück …'); await writeOwnHead(num, null); setPrev(null); toast('Kopf zurückgesetzt'); })}>Kopf zurücksetzen</button>
    </div>
    {photo && <div class="row wrap small" style={{ gap: 16 }}>
      <label class="row" style={{ gap: 6 }}>Hautton angleichen <input type="range" min={0} max={1} step={0.1} value={tone} onChange={e => { const v = +(e.target as HTMLInputElement).value; setTone(v); run(() => build(photo, v, edge)); }} /></label>
      <label class="row" style={{ gap: 6 }}>Weicher Rand <input type="range" min={4} max={32} step={2} value={edge} onChange={e => { const v = +(e.target as HTMLInputElement).value; setEdge(v); run(() => build(photo, tone, v)); }} /></label>
    </div>}
    {busy && <div class="small">{busy}</div>}
    {err && <div class="small" style={{ color: 'var(--bad)' }}>{err}</div>}
    {prev && <div class="grid" style={{ gap: 8 }}>
      <div class="row wrap" style={{ gap: 12 }}>
        <div class="small muted" style={{ textAlign: 'center' }}><img src={prev.before} width={200} height={200} style={{ borderRadius: 8, display: 'block' }} />Vorher</div>
        <div class="small muted" style={{ textAlign: 'center' }}><img src={prev.after} width={200} height={200} style={{ borderRadius: 8, display: 'block' }} />Nachher</div>
      </div>
      <div class="row wrap" style={{ gap: 8 }}>
        <button class="btn primary" disabled={!!busy} onClick={() => run(async () => { setBusy('Schreibe Kopfdatei …'); await writeOwnHead(num, await writeHeadFace(prev.orig, prev.px)); toast('Kopf im Spiel gespeichert'); })}><Icon n="download" /> In den Kopf übernehmen</button>
      </div>
      <div class="small muted">Schreibt direkt in png{num}.iff im Mod-Ordner (2K14 vorher schließen). Der Ausgangsstand bleibt im Browser gemerkt, „Kopf zurücksetzen“ holt ihn zurück.</div>
    </div>}
  </div>;
}

export function FaceDialog({ s, p, onClose }: { s: GameState; p: Player; onClose: () => void }) {
  const team = p.teamId ? s.teams[p.teamId] : null;
  const colors = team ? team.colors : ['#444', '#888'];
  const name = `${p.firstName} ${p.lastName}`;
  const [cfg, setCfg] = useState<ComfyCfg>(comfyCfg);
  const [conn, setConn] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [ref1, setRef1Raw] = useState<File | null>(null);
  const refKey = `bm-ref-${ownKey(p)}`;
  /** Referenzfoto je Spieler merken: gilt für ComfyUI (Bild 1) und für die Merkmal-Erkennung */
  const setRef1 = (f: File | null) => { setRef1Raw(f); (f ? idbSet(refKey, f) : idbDel(refKey)).catch(() => { /* egal */ }); };
  useEffect(() => { idbGet(refKey).then(f => { if (f instanceof Blob) setRef1Raw(f as File); }).catch(() => { /* keins */ }); }, [refKey]);
  const [ref2, setRef2] = useState<File | null>(null);
  const [useTpl, setUseTpl] = useState(true);
  const [traits, setTraits] = useState<Traits>(() => { const v = localStorage.getItem(extraKey(p)) ?? ''; try { const j = JSON.parse(v); if (j && typeof j === 'object') return j; } catch { /* alter Freitext */ } return v ? { free: v } : {}; });
  const setTrait = (k: keyof Traits, v: string) => setTraits(t => ({ ...t, [k]: v }));
  const extra = traitsText(traits);
  const [out, setOut] = useState<{ blob: Blob; url: string } | null>(null);
  const [vModel, setVModel] = useState(() => localStorage.getItem('bm-vision-model') ?? '');
  const [models, setModels] = useState<string[]>([]);
  const [aiNote, setAiNote] = useState('');
  const [canSee, setCanSee] = useState<boolean | null>(null);
  const [aiBusy, setAiBusy] = useState('');
  const [comfyOpen, setComfyOpen] = useState(() => !!localStorage.getItem('bm-comfy'));

  const wf = activeWorkflow(cfg);
  const info = useMemo(() => analyze(wf), [wf]);
  const slots = info.images.length;
  const tpl = styleTemplate({ team: team ? teamName(team) : undefined, colors, jersey: p.jersey, ref: slots > 0 && !!ref1, jerseyRef: slots > 1 && !!ref2, heightCm: p.heightCm, weightKg: p.weightKg, pos: p.pos });
  const prompt = [useTpl ? tpl : '', extra].filter(Boolean).join(' ');

  const upd = (c: Partial<ComfyCfg>) => { const n = { ...cfg, ...c }; setCfg(n); saveComfyCfg(n); };
  const ping = () => { setErr(''); setConn(null); comfyPing(cfg).then(setConn, e => setErr(String(e.message ?? e))); };
  useEffect(() => { if (comfyOpen) ping(); }, [comfyOpen, cfg.port]);
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url); }, [out]);

  async function run() {
    setErr(''); setBusy('Lade Bilder hoch …');
    try {
      localStorage.setItem(extraKey(p), JSON.stringify(traits));
      const imgs: string[] = [];
      if (slots > 0 && ref1) imgs.push(await comfyUpload(cfg, ref1, `bm_${ownKey(p)}_1.${(ref1.name ?? '').split('.').pop() || 'png'}`));
      if (slots > 1 && ref2) imgs.push(await comfyUpload(cfg, ref2, `bm_${ownKey(p)}_2.${ref2.name.split('.').pop() || 'png'}`));
      setBusy('Warte auf ComfyUI …');
      const blob = await comfyRun(cfg, buildPrompt(wf, prompt, imgs), setBusy);
      setOut({ blob, url: URL.createObjectURL(blob) });
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    setBusy('');
  }

  const lc = localConfig(s);
  useEffect(() => { if (comfyOpen) localModels(lc).then(setModels, () => setModels([])); }, [comfyOpen]);
  useEffect(() => { setCanSee(null); if (vModel) localCanSee(lc, vModel).then(setCanSee); }, [vModel]);
  const refUrl = useMemo(() => ref1 ? URL.createObjectURL(ref1) : '', [ref1]);
  const aiWhy = !models.length ? 'Lokale KI nicht erreichbar (Einstellungen → KI-Spielerchat).' : !vModel ? 'Wähle ein Vision-Modell.' : !ref1 ? 'Lade zuerst ein Foto des Spielers hoch (oben „Bild hochladen“ oder hier „Referenzfoto wählen“).' : canSee === false ? `${vModel} kann laut Ollama keine Bilder lesen. Nimm ein Modell mit Bildverständnis, z. B. qwen2.5vl, gemma3 oder llava.` : '';
  async function askAi(compare: boolean) {
    if (!vModel) { toast('Bitte ein Vision-Modell wählen'); return; }
    if (!ref1) { toast('Erst ein Referenzbild (Bild 1) wählen'); return; }
    localStorage.setItem('bm-vision-model', vModel);
    setAiBusy(compare ? 'Vergleiche …' : 'Erkenne …'); setAiNote('');
    try {
      const imgs = [await b64(ref1)]; if (compare && out) imgs.push(await b64(out.blob));
      const { free, ...cur } = traits;
      const txt = await localVision(lc, vModel, compare ? comparePrompt(cur as Record<string, string>) : DESCRIBE_PROMPT, imgs);
      const j = parseJsonLoose(txt);
      if (!j) throw new Error('Antwort war kein JSON: ' + txt.slice(0, 120));
      setTraits(t => { const n: Traits = { ...t }; for (const f of TRAIT_FIELDS) if (typeof j[f.key] === 'string') n[f.key] = j[f.key]; return n; });
      setAiNote([j.score !== undefined ? `Ähnlichkeit ${j.score}/10` : '', typeof j.notes === 'string' ? j.notes : ''].filter(Boolean).join(' · ') || 'Merkmale eingetragen. Bitte prüfen und bei Bedarf anpassen.');
    } catch (e: any) { setAiNote('Fehler: ' + (e?.message ?? e)); }
    setAiBusy('');
  }

  async function importWf(f: File) {
    try {
      const j = JSON.parse(await f.text());
      if (j.nodes && !Object.values(j).some((n: any) => n?.class_type)) throw new Error('Das ist das normale Workflow-Format. Bitte in ComfyUI „Exportieren (API)“ wählen.');
      const a = analyze(j);
      if (!a.prompt) throw new Error('Kein Text-Knoten (Prompt) gefunden');
      upd({ preset: 'custom', custom: j, customName: f.name });
      toast(`Workflow geladen: ${a.images.length} Bild-Eingänge`);
    } catch (e: any) { toast('Workflow nicht lesbar: ' + (e?.message ?? e)); }
  }

  const q = encodeURIComponent(`${name} basketball`);
  const pick = (set: (f: File | null) => void) => (e: Event) => set((e.target as HTMLInputElement).files?.[0] ?? null);

  return <Modal onClose={onClose} wide>
    <h2 style={{ marginTop: 0 }}>Spielerbild: {name}</h2>
    <div class="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
      <Face p={p} colors={colors} size={150} />
      <div class="grid" style={{ gap: 8, flex: 1, minWidth: 240 }}>
        <div class="row wrap" style={{ gap: 8 }}>
          <label class="btn primary"><Icon n="upload" /> Bild hochladen<input type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) { await setOwnImage(p, f); setRef1(f); toast('Bild gespeichert, gilt auch als Referenzfoto'); } }} /></label>
          <button class="btn" onClick={async () => { await setOwnImage(p, null); toast('Eigenes Bild entfernt'); }}><Icon n="trash" /> Entfernen</button>
        </div>
        <div class="row wrap small" style={{ gap: 12 }}>
          <a href={`https://de.wikipedia.org/w/index.php?search=${q}`} target="_blank" rel="noopener noreferrer"><Icon n="search" size={14} /> Wikipedia</a>
          <a href={`https://www.google.com/search?tbm=isch&q=${q}`} target="_blank" rel="noopener noreferrer"><Icon n="search" size={14} /> Bildersuche</a>
        </div>
        <div class="small muted">Bilder bleiben nur in deinem Browser. Das Bild wird quadratisch von oben zugeschnitten (512 px).</div>
      </div>
    </div>

    <div style={{ marginTop: 12 }}><InGame p={p} /></div>
    <hr style={{ margin: '16px 0', borderColor: 'var(--line)' }} />
    <HeadFromImage p={p} />
    <hr style={{ margin: '16px 0', borderColor: 'var(--line)' }} />
    {!comfyOpen ? <button class="btn" onClick={() => setComfyOpen(true)}><Icon n="image" /> Mit ComfyUI erzeugen (lokal)</button> : <div class="grid" style={{ gap: 10 }}>
      <h3 style={{ margin: 0 }}>Mit ComfyUI erzeugen</h3>
      <div class="small muted">Läuft über BM-Sync auf deinem PC (Fenster „2K14-Sync starten“ offen lassen). Status: {err && !busy && !conn ? <span class="bad">{err}</span> : conn ? <span class="good">{conn}</span> : 'prüfe …'} <button class="btn small" onClick={ping}>Neu prüfen</button></div>
      <div class="row wrap" style={{ gap: 10 }}>
        <label class="small">Workflow <select value={cfg.preset} onChange={e => upd({ preset: (e.target as HTMLSelectElement).value })}>
          {PRESETS.map(x => <option value={x.id}>{x.label}</option>)}
          {cfg.custom && <option value="custom">Eigener: {cfg.customName ?? 'importiert'}</option>}
        </select></label>
        <label class="btn small"><Icon n="upload" size={14} /> Workflow laden (API-JSON)<input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importWf(f); }} /></label>
        <label class="small">Port <input style={{ width: 70 }} value={cfg.port} placeholder="auto" onChange={e => upd({ port: (e.target as HTMLInputElement).value.trim() || 'auto' })} /></label>
      </div>
      {slots === 0 && ref1 && <div class="small" style={{ color: 'var(--warn, #e0b341)' }}>Dieser Workflow nutzt dein Foto nicht. Für ein Bild aus deinem Foto oben „Qwen Image 2.1 Edit (mit Referenzbild)“ wählen. <button class="btn small" onClick={() => upd({ preset: 'qwen-edit' })}>Jetzt umstellen</button></div>}
      {slots > 0 && <div class="row wrap" style={{ gap: 10 }}>
        <label class="btn small"><Icon n="image" size={14} /> {ref1 ? `Bild 1: ${ref1.name ?? 'Referenzfoto'}` : 'Referenzbild (Bild 1) wählen'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(setRef1)} /></label>
        {slots > 1 && <label class="btn small"><Icon n="image" size={14} /> {ref2 ? `Bild 2: ${ref2.name}` : 'Bild 2 (optional, z. B. Trikot)'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(setRef2)} /></label>}
        {(ref1 || ref2) && <button class="btn small" onClick={() => { setRef1(null); setRef2(null); }}>Bilder zurücksetzen</button>}
      </div>}
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={useTpl} onChange={e => setUseTpl((e.target as HTMLInputElement).checked)} /> Neutrale Vorlage verwenden (Brustbild, schwarzer Hintergrund, Trikot)</label>
      {useTpl && <div class="small muted" style={{ background: 'var(--panel2)', padding: 8, borderRadius: 8 }}>{tpl}</div>}
      <div class="grid" style={{ gap: 6 }}>
        <div class="small"><b>Merkmale</b> <span class="muted">(von deiner lokalen KI aus dem Referenzbild erkannt oder selbst eingetragen; werden je Spieler gespeichert und an die Vorlage angehängt)</span></div>
        <div class="row wrap" style={{ gap: 8 }}>
          <label class="small">Vision-Modell <select value={vModel} onChange={e => setVModel((e.target as HTMLSelectElement).value)}>
            <option value="">wählen …</option>{models.map(m => <option value={m}>{m}</option>)}{vModel && !models.includes(vModel) && <option value={vModel}>{vModel}</option>}
          </select></label>
          <label class="btn small">{refUrl ? <img src={refUrl} alt="" style={{ width: 22, height: 22, objectFit: 'cover', borderRadius: 4 }} /> : <Icon n="image" size={14} />} {ref1 ? 'Referenzfoto ändern' : 'Referenzfoto wählen'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(setRef1)} /></label>
          <button class="btn small primary" disabled={!!aiBusy || !!aiWhy} onClick={() => askAi(false)}><Icon n="eye" size={14} /> {aiBusy && !out ? aiBusy : 'Merkmale erkennen'}</button>
          {out && <button class="btn small" disabled={!!aiBusy || !!aiWhy} onClick={() => askAi(true)}><Icon n="replay" size={14} /> {aiBusy || 'Ergebnis mit Referenz vergleichen'}</button>}
        </div>
        {aiWhy && <div class="small" style={{ color: 'var(--warn, #e0b341)' }}>{aiWhy}</div>}
        {aiNote && <div class="small">{aiNote}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
          {TRAIT_FIELDS.map(f => <label class="small">{f.label}<input style={{ width: '100%' }} value={traits[f.key] ?? ''} onInput={e => setTrait(f.key, (e.target as HTMLInputElement).value)} /></label>)}
        </div>
        <label class="small">Freier Text<textarea rows={3} style={{ width: '100%' }} value={traits.free ?? ''} onInput={e => setTrait('free', (e.target as HTMLTextAreaElement).value)} /></label>
      </div>
      {extra && <div class="small muted">Wird angehängt: {extra}</div>}
      <div class="row wrap" style={{ gap: 10 }}>
        <button class="btn primary" disabled={!!busy || !prompt || (slots > 0 && cfg.preset === 'qwen-edit' && !ref1)} onClick={run}><Icon n="play" /> {busy || 'Erzeugen'}</button>
        {slots > 0 && cfg.preset === 'qwen-edit' && !ref1 && <span class="small muted">Dieser Workflow braucht ein Referenzbild.</span>}
        {err && (busy || conn) && <span class="small bad">{err}</span>}
      </div>
      {out && <div class="row wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <img src={out.url} alt="Ergebnis" style={{ width: 220, height: 220, objectFit: 'cover', objectPosition: 'top', borderRadius: 12, border: '1px solid var(--line)' }} />
        <div class="grid" style={{ gap: 8 }}>
          <button class="btn primary" onClick={async () => { await setOwnImage(p, out.blob); toast('Als Spielerbild gespeichert'); }}><Icon n="ok" /> Als Spielerbild übernehmen</button>
          {slotOf(p) !== undefined && <button class="btn" onClick={async () => { try { await setOwnImage(p, out.blob); await writePortrait2k(p, true); toast('Gespeichert und ins Spiel übernommen'); } catch (e: any) { toast(String(e?.message ?? e)); } }}><Icon n="download" /> Übernehmen + ins Spiel</button>}
          <button class="btn" disabled={!!busy} onClick={run}><Icon n="replay" /> Neu erzeugen</button>
        </div>
      </div>}
    </div>}
  </Modal>;
}
