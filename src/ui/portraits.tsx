// Porträts aus dem freigegebenen 2K14-Mod-Ordner. Der Ordner-Zugriff (File System Access API) bleibt im Browser gespeichert;
// fertige Bilder liegen als kleine WebP im IndexedDB-Cache. Nichts davon verlässt den Rechner.
import { get, set, del, keys } from 'idb-keyval';
import { useEffect, useState } from 'preact/hooks';
import { parsePortraitIndex, portraitKey, readPortraitRgba, PORTRAIT_SIZE } from '../ros/portraits';
import type { Player } from '../engine/types';
import { decodeLogo, logoFileName } from '../ros/logos';

const contrast = (h: string) => { const n = parseInt(h.slice(1, 7), 16); return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#111' : '#fff'; };
import { Icon } from './icons';

const DIR_KEY = 'bm-mod-dir';
const CACHE = 'bm-pt-';
const THUMB = 192;
const LOGO_CACHE = 'bm-logo-';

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
  for (const k of await keys()) if (String(k).startsWith(CACHE) || String(k).startsWith(LOGO_CACHE)) await del(k);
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

function usePortrait(id: number | undefined) {
  const st = usePortraitStatus().status;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true; setUrl(null);
    if (id !== undefined && id >= 0) portraitUrl(id).then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [id, st]);
  return url;
}

/** Gesicht des Spielers aus dem Mod-Ordner, sonst die Trikotnummer im Kreis. */
export function Face({ p, colors, size = 76 }: { p: Player; colors: [string, string] | string[]; size?: number }) {
  const url = usePortrait(p.ext2k?.pt);
  const base = { width: size, height: size, borderColor: colors[1], borderWidth: size < 40 ? 2 : 3 } as Record<string, any>;
  if (url) return <div class="avatar face" style={{ ...base, background: `linear-gradient(160deg, ${colors[0]}, var(--panel2))` }}><img src={url} alt="" /></div>;
  if (size < 40) return <div class="avatar" style={{ ...base, background: 'var(--panel3)', borderColor: 'var(--line)', color: 'var(--dim)' }}><Icon n="user" size={Math.round(size * 0.55)} /></div>;
  return <div class="avatar" style={{ ...base, background: colors[0], color: contrast(colors[0]), fontSize: Math.round(size * 0.45) }}>{p.jersey}</div>;
}

async function makeLogoUrl(abbr: string): Promise<string | null> {
  const cached = await get(LOGO_CACHE + abbr).catch(() => null);
  if (cached instanceof Blob) return URL.createObjectURL(cached);
  const name = logoFileName(abbr);
  const f = name && status === 'ready' ? await fileIn(name) : null;
  if (!f) return null;
  const img = await decodeLogo(new Uint8Array(await f.arrayBuffer()), 2);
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
