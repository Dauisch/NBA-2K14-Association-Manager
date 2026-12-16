// Dialog „Spielerbild“: eigenes Bild hochladen, Links zur Bildersuche, optional mit dem eigenen ComfyUI erzeugen.
// Die Seite schreibt keine Beschreibung des Aussehens: nur die neutrale Vorlage (Bildaufbau, Trikot) + Referenzbild des Nutzers.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Player } from '../engine/types';
import type { GameState } from '../world/state';
import { teamName } from '../world/state';
import { Modal, toast } from './components';
import { Icon } from './icons';
import { Face, setOwnImage, ownKey } from './portraits';
import { PRESETS, analyze, activeWorkflow, buildPrompt, comfyCfg, comfyPing, comfyRun, comfyUpload, saveComfyCfg, styleTemplate, traitsText, TRAIT_FIELDS, type ComfyCfg, type Traits } from '../world/comfy';

const extraKey = (p: Player) => `bm-comfy-x-${ownKey(p)}`;

export function FaceDialog({ s, p, onClose }: { s: GameState; p: Player; onClose: () => void }) {
  const team = p.teamId ? s.teams[p.teamId] : null;
  const colors = team ? team.colors : ['#444', '#888'];
  const name = `${p.firstName} ${p.lastName}`;
  const [cfg, setCfg] = useState<ComfyCfg>(comfyCfg);
  const [conn, setConn] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [ref1, setRef1] = useState<File | null>(null);
  const [ref2, setRef2] = useState<File | null>(null);
  const [useTpl, setUseTpl] = useState(true);
  const [traits, setTraits] = useState<Traits>(() => { const v = localStorage.getItem(extraKey(p)) ?? ''; try { const j = JSON.parse(v); if (j && typeof j === 'object') return j; } catch { /* alter Freitext */ } return v ? { free: v } : {}; });
  const setTrait = (k: keyof Traits, v: string) => setTraits(t => ({ ...t, [k]: v }));
  const extra = traitsText(traits);
  const [out, setOut] = useState<{ blob: Blob; url: string } | null>(null);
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
      if (slots > 0 && ref1) imgs.push(await comfyUpload(cfg, ref1, `bm_${ownKey(p)}_1.${ref1.name.split('.').pop() || 'png'}`));
      if (slots > 1 && ref2) imgs.push(await comfyUpload(cfg, ref2, `bm_${ownKey(p)}_2.${ref2.name.split('.').pop() || 'png'}`));
      setBusy('Warte auf ComfyUI …');
      const blob = await comfyRun(cfg, buildPrompt(wf, prompt, imgs), setBusy);
      setOut({ blob, url: URL.createObjectURL(blob) });
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    setBusy('');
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
          <label class="btn primary"><Icon n="upload" /> Bild hochladen<input type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) { await setOwnImage(p, f); toast('Bild gespeichert'); } }} /></label>
          <button class="btn" onClick={async () => { await setOwnImage(p, null); toast('Eigenes Bild entfernt'); }}><Icon n="trash" /> Entfernen</button>
        </div>
        <div class="row wrap small" style={{ gap: 12 }}>
          <a href={`https://de.wikipedia.org/w/index.php?search=${q}`} target="_blank" rel="noopener noreferrer"><Icon n="search" size={14} /> Wikipedia</a>
          <a href={`https://www.google.com/search?tbm=isch&q=${q}`} target="_blank" rel="noopener noreferrer"><Icon n="search" size={14} /> Bildersuche</a>
        </div>
        <div class="small muted">Bilder bleiben nur in deinem Browser. Das Bild wird quadratisch von oben zugeschnitten (512 px).</div>
      </div>
    </div>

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
      {slots > 0 && <div class="row wrap" style={{ gap: 10 }}>
        <label class="btn small"><Icon n="image" size={14} /> {ref1 ? `Bild 1: ${ref1.name}` : 'Referenzbild (Bild 1) wählen'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(setRef1)} /></label>
        {slots > 1 && <label class="btn small"><Icon n="image" size={14} /> {ref2 ? `Bild 2: ${ref2.name}` : 'Bild 2 (optional, z. B. Trikot)'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(setRef2)} /></label>}
        {(ref1 || ref2) && <button class="btn small" onClick={() => { setRef1(null); setRef2(null); }}>Bilder zurücksetzen</button>}
      </div>}
      <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={useTpl} onChange={e => setUseTpl((e.target as HTMLInputElement).checked)} /> Neutrale Vorlage verwenden (Brustbild, schwarzer Hintergrund, Trikot)</label>
      {useTpl && <div class="small muted" style={{ background: 'var(--panel2)', padding: 8, borderRadius: 8 }}>{tpl}</div>}
      <div class="grid" style={{ gap: 6 }}>
        <div class="small"><b>Merkmale</b> <span class="muted">(trägst du selbst ein, am besten auf Englisch; werden je Spieler gespeichert und an die Vorlage angehängt)</span></div>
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
          <button class="btn" disabled={!!busy} onClick={run}><Icon n="replay" /> Neu erzeugen</button>
        </div>
      </div>}
    </div>}
  </Modal>;
}
