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
import { PRESETS, analyze, activeWorkflow, comfyCfg, comfyPing, saveComfyCfg, TRAIT_FIELDS, DESCRIBE_PROMPT, comparePrompt, type ComfyCfg, type Traits } from '../world/comfy';
import { generatePortrait, loadTraits, traitsKey } from './portrait-gen';


/** Bild verkleinert als Base64-JPEG (für die lokale KI) */
async function b64(blob: Blob, max = 768): Promise<string> {
  const bmp = await createImageBitmap(blob); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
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
  const st = usePortraitStatus();
  const slot = st.status === 'ready' ? slotOf(p) : undefined;
  const [cfg, setCfg] = useState<ComfyCfg>(comfyCfg);
  const [conn, setConn] = useState<string | null>(null);
  const [connErr, setConnErr] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [photo, setPhotoRaw] = useState<Blob | null>(null);
  const refKey = `bm-ref-${ownKey(p)}`;
  /** Foto je Spieler merken (für Dialog und Stapel) */
  const setPhoto = (f: Blob | null) => { setPhotoRaw(f); (f ? idbSet(refKey, f) : idbDel(refKey)).catch(() => { /* egal */ }); };
  useEffect(() => { idbGet(refKey).then(f => { if (f instanceof Blob) setPhotoRaw(f); }).catch(() => { /* keins */ }); }, [refKey]);
  const photoUrl = useMemo(() => photo ? URL.createObjectURL(photo) : '', [photo]);
  const [out, setOut] = useState<{ blob: Blob; url: string; mode: 'team' | 'text' } | null>(null);
  const [traits, setTraits] = useState<Traits>(() => loadTraits(p));
  const setTrait = (k: keyof Traits, v: string) => setTraits(t => { const n = { ...t, [k]: v }; localStorage.setItem(traitsKey(p), JSON.stringify(n)); return n; });

  const upd = (c: Partial<ComfyCfg>) => { const n = { ...cfg, ...c }; setCfg(n); saveComfyCfg(n); };
  const ping = () => { setConnErr(''); setConn(null); comfyPing(cfg).then(setConn, e => setConnErr(String(e.message ?? e))); };
  useEffect(ping, [cfg.port]);
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url); }, [out]);

  const wf = activeWorkflow(cfg);
  const needsPhoto = analyze(wf).images.length > 0;
  const why = !conn ? '' : needsPhoto && !photo ? 'Erst ein Foto des Spielers wählen.' : '';

  async function generate() {
    setErr(''); setBusy('Starte …');
    try { const r = await generatePortrait(s, p, photo, { cfg, wf, traits, onStep: setBusy }); setOut({ ...r, url: URL.createObjectURL(r.blob) }); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
    setBusy('');
  }
  async function accept(blob: Blob) {
    setBusy('Speichere …');
    try {
      await setOwnImage(p, blob);
      if (slot !== undefined) { await writePortrait2k(p, true, setBusy); toast('Gespeichert und ins Spiel übernommen'); }
      else toast(st.status === 'ready' ? 'Gespeichert (dieser Spieler hat in 2K14 keinen Porträtplatz)' : 'Gespeichert. Für 2K14 unter Einstellungen → Spielerbilder den Mod-Ordner freigeben.');
      setOut(null);
    } catch (e: any) { toast(String(e?.message ?? e)); }
    setBusy('');
  }

  // ---------- lokale KI (nur unter Erweitert) ----------
  const lc = localConfig(s);
  const [adv, setAdv] = useState(false);
  const [vModel, setVModel] = useState(() => localStorage.getItem('bm-vision-model') ?? '');
  const [models, setModels] = useState<string[]>([]);
  const [canSee, setCanSee] = useState<boolean | null>(null);
  const [aiNote, setAiNote] = useState('');
  const [aiBusy, setAiBusy] = useState('');
  useEffect(() => { if (adv) localModels(lc).then(setModels, () => setModels([])); }, [adv]);
  useEffect(() => { setCanSee(null); if (vModel) localCanSee(lc, vModel).then(setCanSee); }, [vModel]);
  const aiWhy = !models.length ? 'Lokale KI nicht erreichbar (Einstellungen → KI-Spielerchat).' : !vModel ? 'Vision-Modell wählen.' : !photo ? 'Erst ein Foto wählen.' : canSee === false ? `${vModel} kann keine Bilder lesen (z. B. qwen2.5vl, gemma3, llava nehmen).` : '';
  async function askAi(compare: boolean) {
    localStorage.setItem('bm-vision-model', vModel);
    setAiBusy(compare ? 'Vergleiche …' : 'Erkenne …'); setAiNote('');
    try {
      const imgs = [await b64(photo!)]; if (compare && out) imgs.push(await b64(out.blob));
      const { free, ...cur } = traits; void free;
      const j = parseJsonLoose(await localVision(lc, vModel, compare ? comparePrompt(cur as Record<string, string>) : DESCRIBE_PROMPT, imgs));
      if (!j) throw new Error('Antwort war kein JSON');
      for (const f of TRAIT_FIELDS) if (typeof j[f.key] === 'string') setTrait(f.key, j[f.key]);
      setAiNote([j.score !== undefined ? `Ähnlichkeit ${j.score}/10` : '', typeof j.notes === 'string' ? j.notes : ''].filter(Boolean).join(' · ') || 'Merkmale eingetragen.');
    } catch (e: any) { setAiNote('Fehler: ' + (e?.message ?? e)); }
    setAiBusy('');
  }
  async function importWf(f: File) {
    try {
      const j = JSON.parse(await f.text());
      if (j.nodes && !Object.values(j).some((n: any) => n?.class_type)) throw new Error('Bitte in ComfyUI „Exportieren (API)“ wählen.');
      if (!analyze(j).prompt) throw new Error('Kein Text-Knoten (Prompt) gefunden');
      upd({ preset: 'custom', custom: j, customName: f.name }); toast('Workflow geladen');
    } catch (e: any) { toast('Workflow nicht lesbar: ' + (e?.message ?? e)); }
  }

  const q = encodeURIComponent(`${name} basketball`);
  const fileBtn = (label: string, on: (f: File) => void, cls = 'btn') => <label class={cls}><Icon n="image" /> {label}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) on(f); (e.target as HTMLInputElement).value = ''; }} /></label>;
  const big = 170;

  return <Modal onClose={onClose} wide>
    <h2 style={{ marginTop: 0 }}>Spielerbild: {name}</h2>
    <div class="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
      <div class="grid" style={{ gap: 6, justifyItems: 'center' }}><Face p={p} colors={colors} size={big} /><span class="small muted">Aktuell</span></div>
      {out && <div class="grid" style={{ gap: 6, justifyItems: 'center' }}>
        <div class="avatar face" style={{ width: big, height: big, borderColor: colors[1], borderWidth: 3, background: `linear-gradient(160deg, ${colors[0]}, var(--panel2))` }}><img src={out.url} alt="" /></div>
        <span class="small muted">Neu</span>
      </div>}
      <div class="grid" style={{ gap: 12, flex: 1, minWidth: 260 }}>
        <div class="row wrap" style={{ gap: 10, alignItems: 'center' }}>
          <b>1.</b>
          {photoUrl && <img src={photoUrl} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} />}
          {fileBtn(photo ? 'Anderes Foto' : 'Foto des Spielers wählen', f => { setPhoto(f); setOut(null); }, photo ? 'btn' : 'btn primary')}
          <a class="small" href={`https://www.google.com/search?tbm=isch&q=${q}`} target="_blank" rel="noopener noreferrer">Bildersuche</a>
          <a class="small" href={`https://de.wikipedia.org/w/index.php?search=${q}`} target="_blank" rel="noopener noreferrer">Wikipedia</a>
        </div>
        <div class="row wrap" style={{ gap: 10, alignItems: 'center' }}>
          <b>2.</b>
          <button class={photo && !out ? 'btn primary' : 'btn'} disabled={!!busy || !conn || !!why} onClick={generate}><Icon n="play" /> {busy && !out ? busy : out ? 'Nochmal erzeugen' : 'Bild erzeugen'}</button>
          {!conn && <span class="small" style={{ color: connErr ? 'var(--bad)' : undefined }}>{connErr ? 'ComfyUI nicht erreichbar: „2K14-Sync starten“ öffnen und ComfyUI starten.' : 'Prüfe ComfyUI …'} {connErr && <button class="btn sm ghost" onClick={ping}>Neu prüfen</button>}</span>}
          {why && <span class="small muted">{why}</span>}
        </div>
        {out && <div class="row wrap" style={{ gap: 10, alignItems: 'center' }}>
          <b>3.</b>
          <button class="btn primary" disabled={!!busy} onClick={() => accept(out.blob)}><Icon n="ok" /> {busy && out ? busy : 'Übernehmen'}</button>
          <span class="small muted">{slot !== undefined ? 'Speichert das Bild und schreibt es direkt ins Spiel.' : 'Speichert das Bild im Manager.'}</span>
        </div>}
        {out && <div class="small muted">{out.mode === 'team' ? `Ausschnitt, Licht und Trikot stammen vom 2K-Porträt eines Mitspielers (${team ? teamName(team) : 'Team'}).` : 'Ohne freigegebenen Mod-Ordner: allgemeine Vorlage, Trikot nur in Teamfarben.'}</div>}
        {err && <div class="small" style={{ color: 'var(--bad)' }}>{err}</div>}
        <div class="row wrap small" style={{ gap: 14, marginTop: 4 }}>
          {photo && <a href="#" onClick={e => { e.preventDefault(); accept(photo); }}>Foto direkt als Bild verwenden</a>}
          <a href="#" onClick={async e => { e.preventDefault(); await setOwnImage(p, null); toast('Eigenes Bild entfernt'); }}>Eigenes Bild entfernen</a>
          {slot !== undefined && <a href="#" onClick={async e => { e.preventDefault(); try { await restorePortrait2k(p); toast('2K-Originalbild im Spiel wiederhergestellt'); } catch (x: any) { toast(String(x?.message ?? x)); } }}>2K-Original im Spiel zurück</a>}
        </div>
      </div>
    </div>

    <details style={{ marginTop: 16 }} onToggle={e => setAdv((e.target as HTMLDetailsElement).open)}>
      <summary class="small muted" style={{ cursor: 'pointer' }}>Erweitert</summary>
      <div class="grid" style={{ gap: 12, marginTop: 10 }}>
        <div class="row wrap" style={{ gap: 10 }}>
          <label class="small">Workflow <select value={cfg.preset} onChange={e => upd({ preset: (e.target as HTMLSelectElement).value })}>
            {PRESETS.map(x => <option value={x.id}>{x.label}</option>)}
            {cfg.custom && <option value="custom">Eigener: {cfg.customName ?? 'importiert'}</option>}
          </select></label>
          <label class="btn sm"><Icon n="upload" size={14} /> Workflow laden (API-JSON)<input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importWf(f); }} /></label>
          <label class="small">Port <input style={{ width: 70 }} value={cfg.port} placeholder="auto" onChange={e => upd({ port: (e.target as HTMLInputElement).value.trim() || 'auto' })} /></label>
          {conn && <span class="small muted">{conn}</span>}
        </div>
        <div class="grid" style={{ gap: 6 }}>
          <div class="small"><b>Merkmale</b> <span class="muted">(optional, werden an den Auftrag angehängt; selbst eintragen oder von deiner lokalen KI aus dem Foto erkennen lassen)</span></div>
          <div class="row wrap" style={{ gap: 8 }}>
            <label class="small">Vision-Modell <select value={vModel} onChange={e => setVModel((e.target as HTMLSelectElement).value)}>
              <option value="">wählen …</option>{models.map(m => <option value={m}>{m}</option>)}{vModel && !models.includes(vModel) && <option value={vModel}>{vModel}</option>}
            </select></label>
            <button class="btn sm" disabled={!!aiBusy || !!aiWhy} onClick={() => askAi(false)}><Icon n="eye" size={14} /> {aiBusy || 'Merkmale erkennen'}</button>
            {out && <button class="btn sm" disabled={!!aiBusy || !!aiWhy} onClick={() => askAi(true)}>Mit Foto vergleichen</button>}
            {aiWhy && <span class="small muted">{aiWhy}</span>}
          </div>
          {aiNote && <div class="small">{aiNote}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
            {TRAIT_FIELDS.map(f => <label class="small">{f.label}<input style={{ width: '100%' }} value={traits[f.key] ?? ''} onInput={e => setTrait(f.key, (e.target as HTMLInputElement).value)} /></label>)}
            <label class="small">Freier Text<input style={{ width: '100%' }} value={traits.free ?? ''} onInput={e => setTrait('free', (e.target as HTMLInputElement).value)} /></label>
          </div>
        </div>
        {p.ext2k?.head !== undefined && <HeadFromImage p={p} />}
      </div>
    </details>
  </Modal>;
}
