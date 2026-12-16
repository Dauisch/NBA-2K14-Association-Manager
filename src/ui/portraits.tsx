// Porträts aus dem freigegebenen 2K14-Mod-Ordner. Der Ordner-Zugriff (File System Access API) bleibt im Browser gespeichert;
// fertige Bilder liegen als kleine WebP im IndexedDB-Cache. Nichts davon verlässt den Rechner.
import { get, set, del, keys } from 'idb-keyval';
import { useEffect, useState } from 'preact/hooks';
import { parsePortraitIndex, portraitKey, readPortraitRgba, PORTRAIT_SIZE, CDF_STRIDE, CDF_HEADER, CDF_PIXELS, encodePortrait, blackToAlpha } from '../ros/portraits';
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

// ---------- Direkt ins Spiel schreiben (portrait.cdf im Mod-Ordner, vorher Sicherung portrait_ORIGINAL.cdf) ----------
const BACKUP = 'portrait_ORIGINAL.cdf';

/** Schreibzugriff auf den Mod-Ordner (fragt einmal nach) und Sicherung des Originals anlegen */
async function modWrite(onStep?: (t: string) => void): Promise<{ dir: any; fh: any; backup: File }> {
  if (!index || !cdf) throw new Error('Erst den Mod-Ordner freigeben (Einstellungen → Spielerbilder)');
  const dir = await get(DIR_KEY);
  if (!dir || (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Schreibzugriff auf den Mod-Ordner wurde nicht erlaubt');
  const fh = files.get('portrait.cdf');
  let bh = files.get(BACKUP.toLowerCase());
  if (!bh) {
    onStep?.('Sichere Original (portrait_ORIGINAL.cdf) …');
    bh = await dir.getFileHandle(BACKUP, { create: true });
    const w = await bh.createWritable(); await w.write(await fh.getFile()); await w.close();
    files.set(BACKUP.toLowerCase(), bh);
  }
  return { dir, fh, backup: await bh.getFile() };
}

async function patchCdf(fh: any, parts: { slot: number; data: Uint8Array }[]) {
  let w: any;
  try { w = await fh.createWritable({ keepExistingData: true }); }
  catch { throw new Error('portrait.cdf ist gesperrt. Bitte 2K14 schließen und nochmal versuchen.'); }
  try { for (const x of parts) await w.write({ type: 'write', position: x.slot * CDF_STRIDE + CDF_HEADER, data: x.data }); await w.close(); }
  catch (e) { await w.abort?.().catch(() => {}); throw new Error('Schreiben fehlgeschlagen (läuft 2K14 noch?): ' + (e as Error).message); }
  cdf = await fh.getFile();
}

async function ownRgba(p: Player, transparent: boolean): Promise<Uint8ClampedArray> {
  const blob = await get(OWN + ownKey(p));
  if (!(blob instanceof Blob)) throw new Error('Kein eigenes Bild');
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = c.height = PORTRAIT_SIZE;
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
  const rgba: Uint8ClampedArray = g.getImageData(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE).data;
  return transparent ? blackToAlpha(rgba, PORTRAIT_SIZE, PORTRAIT_SIZE) : rgba;
}

/** Porträtplatz eines Spielers in portrait.cdf (undefined = kein 2K-Porträt) */
export function slotOf(p: Player): number | undefined {
  const pt = p.ext2k?.pt;
  return pt !== undefined && pt >= 0 && index ? index.get(portraitKey(pt)) : undefined;
}

/** Eigene Bilder direkt in die portrait.cdf des Mod-Ordners schreiben (Original wird beim ersten Mal gesichert). */
export async function exportPortraits(players: Player[], opts: { transparent: boolean }, onStep?: (t: string) => void): Promise<number> {
  const { ok } = await ownForExport(players);
  if (!ok.length) throw new Error('Keine eigenen Bilder mit passendem 2K-Porträt');
  const { fh } = await modWrite(onStep);
  const parts: { slot: number; data: Uint8Array }[] = [];
  let n = 0;
  for (const { p, slot } of ok) { onStep?.(`Bild ${++n} von ${ok.length}: ${p.firstName} ${p.lastName}`); parts.push({ slot, data: encodePortrait(await ownRgba(p, opts.transparent)) }); }
  onStep?.('Schreibe portrait.cdf …');
  await patchCdf(fh, parts);
  return ok.length;
}

/** Ein Spieler: eigenes Bild ins Spiel */
export async function writePortrait2k(p: Player, transparent: boolean, onStep?: (t: string) => void) {
  const slot = slotOf(p); if (slot === undefined) throw new Error('Dieser Spieler hat in 2K14 keinen Porträtplatz');
  const { fh } = await modWrite(onStep);
  onStep?.('Schreibe …');
  await patchCdf(fh, [{ slot, data: encodePortrait(await ownRgba(p, transparent)) }]);
}

/** Ein Spieler (oder alle ohne p): 2K-Originalbild aus portrait_ORIGINAL.cdf zurückschreiben */
export async function restorePortrait2k(p: Player | null, onStep?: (t: string) => void) {
  const { fh, backup } = await modWrite(onStep);
  if (!p) {
    onStep?.('Stelle alle Originalbilder wieder her …');
    let w: any; try { w = await fh.createWritable(); } catch { throw new Error('portrait.cdf ist gesperrt. Bitte 2K14 schließen.'); }
    await w.write(backup); await w.close(); cdf = await fh.getFile(); return;
  }
  const slot = slotOf(p); if (slot === undefined) throw new Error('Kein Porträtplatz');
  const from = slot * CDF_STRIDE + CDF_HEADER;
  await patchCdf(fh, [{ slot, data: new Uint8Array(await backup.slice(from, from + CDF_PIXELS).arrayBuffer()) }]);
}

/** png-Nummern der Kopfdateien (png<Nr>.iff) im freigegebenen Mod-Ordner; null = Ordner nicht freigegeben */
export function headFileNumbers(): Set<number> | null {
  if (status !== 'ready') return null;
  const out = new Set<number>();
  for (const n of files.keys()) { const m = /^png(\d+)\.iff$/.exec(n); if (m) out.add(+m[1]); }
  return out;
}

const headName = (n: number) => `png${String(n).padStart(4, '0')}.iff`;

/**
 * Eigene Köpfe anlegen: png<from>.iff als neue Datei png<num>.iff in den Mod-Ordner kopieren. Vorhandene Dateien werden
 * nie überschrieben. Braucht Schreibrecht auf den Ordner (fragt der Browser einmal nach, muss aus einem Klick kommen).
 */
export async function copyHeads(list: { num: number; from: number }[]): Promise<number> {
  const dir = await get(DIR_KEY).catch(() => null);
  if (!dir) throw new Error('Erst den Mod-Ordner freigeben (Einstellungen → Spielerbilder)');
  if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted')
    throw new Error('Ohne Schreibrecht auf den Mod-Ordner lassen sich keine Köpfe anlegen');
  let n = 0;
  for (const { num, from } of list) {
    const name = headName(num);
    if (files.has(name.toLowerCase())) continue;
    const src = await fileIn(headName(from)) ?? await fileIn(`png${from}.iff`);
    if (!src) throw new Error(`Vorlage ${headName(from)} fehlt im Mod-Ordner`);
    const h = await dir.getFileHandle(name, { create: true });
    const w = await h.createWritable();
    try { await w.write(src); await w.close(); } catch (e) { await w.abort?.(); throw e; }
    files.set(name.toLowerCase(), h); n++;
  }
  return n;
}

const HEAD_ORIG = 'bm-head-orig-';

/** Eigene Kopfdatei lesen (nur eigene Nummern ab 15000, KMTS-Köpfe werden nie geändert). orig = Stand vor der ersten Änderung */
export async function readOwnHead(num: number): Promise<{ now: Uint8Array; orig: Uint8Array }> {
  if (num < 15000) throw new Error('Nur eigene Köpfe (ab Nummer 15000) lassen sich ändern');
  const f = await fileIn(headName(num));
  if (!f) throw new Error(`${headName(num)} fehlt im Mod-Ordner. Erst nach 2K14 übertragen (mit freigegebenem Mod-Ordner).`);
  const now = new Uint8Array(await f.arrayBuffer());
  const orig = (await get(HEAD_ORIG + num).catch(() => null)) as Uint8Array | null;
  return { now, orig: orig ?? now };
}

/** Eigene Kopfdatei überschreiben; beim ersten Mal wird der Ausgangsstand im Browser gemerkt (zum Zurücksetzen) */
export async function writeOwnHead(num: number, bytes: Uint8Array | null) {
  if (num < 15000) throw new Error('Nur eigene Köpfe (ab Nummer 15000) lassen sich ändern');
  const dir = await get(DIR_KEY).catch(() => null);
  if (!dir || (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Schreibzugriff auf den Mod-Ordner wurde nicht erlaubt');
  const name = headName(num);
  const h = files.get(name.toLowerCase()) ?? await dir.getFileHandle(name, { create: true });
  const cur = new Uint8Array(await (await h.getFile()).arrayBuffer());
  if (!(await get(HEAD_ORIG + num).catch(() => null))) await set(HEAD_ORIG + num, cur);
  const data = bytes ?? (await get(HEAD_ORIG + num)) as Uint8Array;
  let w: any; try { w = await h.createWritable(); } catch { throw new Error(`${name} ist gesperrt. Bitte 2K14 schließen.`); }
  await w.write(data); await w.close();
  files.set(name.toLowerCase(), h);
}

/** 2K-Porträt eines Mitspielers als Vorlage für Ausschnitt, Größe, Licht und echtes Trikot (aus der Sicherung, falls vorhanden).
 *  Ergebnis: PNG 512² auf schwarzem Grund, oder null ohne Mod-Ordner. */
export async function teamStyleRef(p: Player, players: Player[]): Promise<Blob | null> {
  if (!index || !cdf) return null;
  const own = new Set((await keys()).map(String).filter(k => k.startsWith(OWN)).map(k => k.slice(OWN.length)));
  const mates = players.filter(q => q.id !== p.id && q.teamId && q.teamId === p.teamId && slotOf(q) !== undefined);
  const pick = mates.find(q => !own.has(ownKey(q)) && q.pos === p.pos) ?? mates.find(q => !own.has(ownKey(q))) ?? mates[0];
  if (!pick) return null;
  const bh = files.get(BACKUP.toLowerCase());
  const src: Blob = bh ? await bh.getFile() : cdf;
  const rgba = await readPortraitRgba(src, slotOf(pick)!);
  const c = document.createElement('canvas'); c.width = c.height = PORTRAIT_SIZE;
  const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
  const t = document.createElement('canvas'); t.width = t.height = PORTRAIT_SIZE;
  t.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), PORTRAIT_SIZE, PORTRAIT_SIZE), 0, 0);
  g.drawImage(t, 0, 0);
  return new Promise<Blob>((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Vorlage')), 'image/png'));
}

/** Erzeugtes Bild ins 2K-Format bringen: quadratisch 512², optional enger Kopf-Ausschnitt, schwarzer Hintergrund transparent */
export async function normalizePortrait(blob: Blob, tight: boolean): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  // tight: Kopf groß wie bei den 2K-Porträts (oberer, mittlerer Ausschnitt)
  const side = tight ? Math.min(bmp.width, bmp.height) * 0.66 : Math.min(bmp.width, bmp.height);
  const sx = (bmp.width - side) / 2, sy = tight ? bmp.height * 0.02 : 0;
  const c = document.createElement('canvas'); c.width = c.height = PORTRAIT_SIZE;
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, sx, sy, side, side, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
  const d = g.getImageData(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
  const a = blackToAlpha(d.data, PORTRAIT_SIZE, PORTRAIT_SIZE);
  g.putImageData(new ImageData(new Uint8ClampedArray(a), PORTRAIT_SIZE, PORTRAIT_SIZE), 0, 0);
  return new Promise<Blob>((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Bild')), 'image/png'));
}
