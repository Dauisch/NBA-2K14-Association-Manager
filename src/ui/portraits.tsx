// Porträts aus dem freigegebenen 2K14-Mod-Ordner. Der Ordner-Zugriff (File System Access API) bleibt im Browser gespeichert;
// fertige Bilder liegen als kleine WebP im IndexedDB-Cache. Nichts davon verlässt den Rechner.
import { get, set, del, keys } from 'idb-keyval';
import { useEffect, useState } from 'preact/hooks';
import { parsePortraitIndex, portraitKey, readPortraitRgba, PORTRAIT_SIZE, CDF_STRIDE, CDF_HEADER, encodePortrait, blackToAlpha } from '../ros/portraits';
import type { Player } from '../engine/types';
import { decodeLogo, logoFileName } from '../ros/logos';

const contrast = (h: string) => { const n = parseInt(h.slice(1, 7), 16); return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#111' : '#fff'; };
import { Icon } from './icons';

const DIR_KEY = 'bm-mod-dir';
const CACHE = 'bm-pt-';
const THUMB = 192;
const LOGO_CACHE = 'bm-logo-';
const OWN = 'bm-own-';
const LOGO_COLORS = 'bm-logoc-';
const ownUrls = new Map<string, Promise<string | null>>();

export type PortraitStatus = 'unsupported' | 'none' | 'permission' | 'ready' | 'error';
let status: PortraitStatus = typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function' ? 'none' : 'unsupported';
let index: Map<number, number> | null = null;
let cdf: File | null = null;
let folderName = '';
let lastError = '';
const urls = new Map<number, Promise<string | null>>();
const logoUrls = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(f => f());

export const portraitInfo = () => ({ status, folderName, count: index?.size ?? 0, error: lastError });

/** Dateien des Ordners (Name klein geschrieben → Handle); Groß-/Kleinschreibung der Mod-Dateien ist uneinheitlich */
let files = new Map<string, any>();
async function fileIn(name: string): Promise<File | null> {
  const h = files.get(name.toLowerCase());
  return h ? h.getFile() : null;
}

async function load(dir: any) {
  files = new Map();
  for await (const [n, h] of dir.entries()) if (h.kind === 'file') files.set(n.toLowerCase(), h);
  const iff = await fileIn('portrait.iff'), c = await fileIn('portrait.cdf');
  if (!iff || !c) throw new Error('Im Ordner fehlen portrait.iff und portrait.cdf. Wähle den Mod-Ordner mit den Spieldateien.');
  index = parsePortraitIndex(new Uint8Array(await iff.arrayBuffer()));
  cdf = c; folderName = dir.name; status = 'ready'; lastError = '';
  urls.clear(); logoUrls.clear(); emit();
}

/** Beim Start: gemerkten Ordner wieder öffnen, falls der Browser die Erlaubnis noch hat. */
export async function restorePortraits() {
  if (status === 'unsupported') return;
  const dir = await get(DIR_KEY).catch(() => null);
  if (!dir) return;
  folderName = dir.name;
  try {
    if ((await dir.queryPermission({ mode: 'read' })) === 'granted') await load(dir);
    else { status = 'permission'; emit(); }
  } catch (e) { status = 'error'; lastError = (e as Error).message; emit(); }
}

/** Ordner wählen (oder gemerkten erneut freigeben). Muss aus einem Klick heraus aufgerufen werden. */
export async function connectModFolder(again = false) {
  try {
    let dir = again ? await get(DIR_KEY) : null;
    if (dir && (await dir.requestPermission({ mode: 'read' })) !== 'granted') dir = null;
    if (!dir) dir = await (window as any).showDirectoryPicker({ id: 'bm-mod', mode: 'read' });
    await load(dir);
    await set(DIR_KEY, dir);
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    files = new Map();
    status = 'error'; lastError = (e as Error).message; emit();
  }
}

export async function forgetModFolder() {
  await del(DIR_KEY);
  for (const k of await keys()) if (String(k).startsWith(CACHE) || String(k).startsWith(LOGO_CACHE) || String(k).startsWith(LOGO_COLORS)) await del(k);
  index = null; cdf = null; folderName = ''; urls.clear(); logoUrls.clear(); files = new Map();
  status = typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function' ? 'none' : 'unsupported'; emit();
}

async function makeUrl(id: number): Promise<string | null> {
  const cached = await get(CACHE + id).catch(() => null);
  if (cached instanceof Blob) return URL.createObjectURL(cached);
  if (!index || !cdf) return null;
  const i = index.get(portraitKey(id));
  if (i === undefined) return null;
  const rgba = await readPortraitRgba(cdf, i);
  const full = document.createElement('canvas'); full.width = full.height = PORTRAIT_SIZE;
  full.getContext('2d')!.putImageData(new ImageData(rgba as any, PORTRAIT_SIZE, PORTRAIT_SIZE), 0, 0);
  const c = document.createElement('canvas'); c.width = c.height = THUMB;
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, THUMB, THUMB);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/webp', 0.85));
  if (!blob) return null;
  set(CACHE + id, blob).catch(() => { /* Cache voll: egal */ });
  return URL.createObjectURL(blob);
}

export function portraitUrl(id: number): Promise<string | null> {
  let u = urls.get(id);
  if (!u) { u = makeUrl(id).catch(() => null); urls.set(id, u); }
  return u;
}

export function usePortraitStatus() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(x => x + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return portraitInfo();
}

/** Schlüssel für eigene Bilder: Porträt-Nummer aus der .ROS (bleibt über Spielstände gleich), sonst Spieler-ID */
export const ownKey = (p: Player) => p.ext2k && p.ext2k.idx >= 0 ? `r${p.ext2k.idx}` : `p${p.id}`;

function ownUrl(key: string): Promise<string | null> {
  let u = ownUrls.get(key);
  if (!u) { u = get(OWN + key).then(b => b instanceof Blob ? URL.createObjectURL(b) : null).catch(() => null); ownUrls.set(key, u); }
  return u;
}

/** Eigenes Bild speichern (quadratisch zugeschnitten, 512 px, nur lokal) */
export async function setOwnImage(p: Player, file: Blob | null) {
  const key = ownKey(p);
  if (!file) await del(OWN + key);
  else {
    const img = await createImageBitmap(file);
    const n = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 512;
    c.getContext('2d')!.drawImage(img, (img.width - n) / 2, 0, n, n, 0, 0, 512, 512);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/webp', 0.88));
    if (blob) await set(OWN + key, blob);
  }
  ownUrls.delete(key); emit();
}

/** Viele Bilder auf einmal: Dateiname = „Vorname Nachname“ (auch mit _ oder -) oder Porträt-Nummer */
export async function importOwnImages(files: File[], players: Player[]): Promise<number> {
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const byName = new Map(players.map(p => [norm(`${p.firstName} ${p.lastName}`), p]));
  const byPt = new Map(players.filter(p => p.ext2k?.pt !== undefined).map(p => [String(p.ext2k!.pt), p]));
  let n = 0;
  for (const f of files) {
    const base = norm(f.name.replace(/\.[^.]+$/, ''));
    const p = byName.get(base) ?? byPt.get(base.replace(/^0+/, ''));
    if (p) { await setOwnImage(p, f); n++; }
  }
  return n;
}

function usePortrait(p: Player) {
  const st = usePortraitStatus().status;
  const [url, setUrl] = useState<string | null>(null);
  const id = p.ext2k?.pt, key = ownKey(p);
  useEffect(() => {
    let live = true; setUrl(null);
    ownUrl(key).then(own => own ?? (id !== undefined && id >= 0 ? portraitUrl(id) : null)).then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [id, key, st, ownUrls.has(key)]);
  return url;
}

/** Gesicht des Spielers aus dem Mod-Ordner, sonst die Trikotnummer im Kreis. */
export function Face({ p, colors, size = 76 }: { p: Player; colors: [string, string] | string[]; size?: number }) {
  const url = usePortrait(p);
  const base = { width: size, height: size, borderColor: colors[1], borderWidth: size < 40 ? 2 : 3 } as Record<string, any>;
  if (url) return <div class="avatar face" style={{ ...base, background: `linear-gradient(160deg, ${colors[0]}, var(--panel2))` }}><img src={url} alt="" draggable={false} /></div>;
  if (size < 40) return <div class="avatar" style={{ ...base, background: 'var(--panel3)', borderColor: 'var(--line)', color: 'var(--dim)' }}><Icon n="user" size={Math.round(size * 0.55)} /></div>;
  // Erzeugter Platzhalter: Silhouette in Teamfarben mit Trikotnummer
  const fg = contrast(colors[0]);
  return <div class="avatar face" style={{ ...base, background: `linear-gradient(160deg, ${colors[0]}, var(--panel2))`, position: 'relative' }}>
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true"><circle cx="50" cy="40" r="19" fill={fg} opacity="0.28" /><path d="M14 100C14 76 30 64 50 64S86 76 86 100Z" fill={fg} opacity="0.28" /></svg>
    <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: fg, fontFamily: 'var(--num)', fontWeight: 800, fontSize: Math.round(size * 0.36), textShadow: '0 2px 6px #0008' }}>{p.jersey}</span>
  </div>;
}

async function makeLogoUrl(abbr: string): Promise<string | null> {
  const cached = await get(LOGO_CACHE + abbr).catch(() => null);
  if (cached instanceof Blob) return URL.createObjectURL(cached);
  const name = logoFileName(abbr);
  const f = name && status === 'ready' ? await fileIn(name) : null;
  if (!f) return null;
  const img = await decodeLogo(new Uint8Array(await f.arrayBuffer()), 2);
  if (img.colors) await set(LOGO_COLORS + abbr, img.colors).catch(() => { /* egal */ });
  const c = document.createElement('canvas'); c.width = img.w; c.height = img.h;
  c.getContext('2d')!.putImageData(new ImageData(img.rgba as any, img.w, img.h), 0, 0);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
  if (!blob) return null;
  set(LOGO_CACHE + abbr, blob).catch(() => { /* Cache voll: egal */ });
  return URL.createObjectURL(blob);
}

export function logoUrl(abbr: string): Promise<string | null> {
  let u = logoUrls.get(abbr);
  if (!u) { u = makeLogoUrl(abbr).catch(() => null); logoUrls.set(abbr, u); }
  return u;
}

/** Teamlogo aus dem Mod-Ordner (oder Cache), sonst null */
export function useLogo(abbr: string) {
  const st = usePortraitStatus().status;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true; setUrl(null);
    logoUrl(abbr).then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [abbr, st]);
  return url;
}

/** Echte Teamfarben aus den Logo-Dateien (Ecken-Pixel), soweit schon gelesen: Kürzel → [Primär, Sekundär] */
export async function logoColors(abbrs: string[]): Promise<Record<string, [string, string]>> {
  const out: Record<string, [string, string]> = {};
  for (const a of abbrs) {
    let c = await get(LOGO_COLORS + a).catch(() => null);
    if (!c && status === 'ready') { await logoUrl(a); c = await get(LOGO_COLORS + a).catch(() => null); }
    // Ältere Caches ohne Farben: Logo einmal neu lesen
    if (!c && status === 'ready') { await del(LOGO_CACHE + a); logoUrls.delete(a); await logoUrl(a); c = await get(LOGO_COLORS + a).catch(() => null); }
    if (Array.isArray(c) && c.length === 2) out[a] = c as [string, string];
  }
  return out;
}

/** Spieler mit eigenem Bild, deren Porträt-Nummer in portrait.iff steht (nur diese lassen sich in 2K14 ersetzen) */
export async function ownForExport(players: Player[]): Promise<{ ok: { p: Player; slot: number }[]; noSlot: Player[] }> {
  const ok: { p: Player; slot: number }[] = [], noSlot: Player[] = [];
  const own = new Set((await keys()).map(String).filter(k => k.startsWith(OWN)).map(k => k.slice(OWN.length)));
  for (const p of players) {
    if (!own.has(ownKey(p))) continue;
    const pt = p.ext2k?.pt, slot = pt !== undefined && pt >= 0 && index ? index.get(portraitKey(pt)) : undefined;
    if (slot === undefined) noSlot.push(p); else ok.push({ p, slot });
  }
  return { ok, noSlot };
}

/** Neue portrait.cdf schreiben: Kopie des Originals, eigene Bilder an den Plätzen der Spieler ersetzt. Original bleibt. */
export async function exportPortraits(players: Player[], opts: { transparent: boolean }, onStep?: (t: string) => void): Promise<number> {
  if (!index || !cdf) throw new Error('Erst den Mod-Ordner freigeben');
  const { ok } = await ownForExport(players);
  if (!ok.length) throw new Error('Keine eigenen Bilder mit passendem 2K-Porträt');
  const dir = await get(DIR_KEY).catch(() => null);
  const fh = await (window as any).showSaveFilePicker({ suggestedName: 'portrait_BM.cdf', startIn: dir ?? 'downloads', types: [{ description: '2K14-Porträts', accept: { 'application/octet-stream': ['.cdf'] } }] });
  if (fh.name.toLowerCase() === 'portrait.cdf') throw new Error('Bitte unter neuem Namen speichern (z. B. portrait_BM.cdf), das Original bleibt so unverändert');
  const w = await fh.createWritable();
  try {
    onStep?.('Kopiere Original …');
    await w.write(cdf);
    let n = 0;
    for (const { p, slot } of ok) {
      onStep?.(`Bild ${++n} von ${ok.length}: ${p.firstName} ${p.lastName}`);
      const blob = await get(OWN + ownKey(p));
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas'); c.width = c.height = PORTRAIT_SIZE;
      const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
      let rgba: Uint8ClampedArray = g.getImageData(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE).data;
      if (opts.transparent) rgba = blackToAlpha(rgba, PORTRAIT_SIZE, PORTRAIT_SIZE);
      await w.write({ type: 'write', position: slot * CDF_STRIDE + CDF_HEADER, data: encodePortrait(rgba) });
    }
    await w.close();
    return ok.length;
  } catch (e) { await w.abort?.(); throw e; }
}
