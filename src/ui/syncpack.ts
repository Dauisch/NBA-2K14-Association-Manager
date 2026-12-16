// Sync-Paket: dieselbe Karriere auf einem anderen Gerät (z. B. iPad ohne Mod-Ordner) weiterspielen – und zurück.
// Eine Datei mit Spielstand (inkl. Roster-Daten und Draft-Klassen), Original-.ROS, Spielerbildern und Logos als
// kleine WebP/PNG aus dem Browser-Speicher sowie den Geräte-Einstellungen. Nichts geht über einen Server.
import { get, set, keys } from 'idb-keyval';
import type { GameState } from '../world/state';
import { teamName } from '../world/state';
import { packState, unpackState, saveGame, setState } from './store';
import { portraitUrl, portraitInfo } from './portraits';
import { logoUrl } from './portraits';

const MAGIC = 'BMSYNC1\n';
/** Schlüssel im IndexedDB, die mitkommen (Bilder, Logos, Teamfarben aus den Logos) */
const IDB_PREFIX = ['bm-pt-', 'bm-own-', 'bm-logo-', 'bm-logoc-'];
/** Geräte-Einstellungen im localStorage, die mitkommen (Ordner-Freigaben und Ports bleiben je Gerät) */
const LS_KEYS = /^(bm-lang|bm-sound|bm-live-autopause|bm-live-focus|bm-comfy-x-.*|bm-2k-.*)$/;

interface Entry { k: string; t: 'blob' | 'bytes' | 'json'; m?: string; o: number; n: number }
export type PackKind = 'career' | 'kit';
export interface PackInfo { kind?: PackKind; team: string; season: number; images: number; bytes: number }
/** Grundausstattung ohne Karriere: liegt geräteweit im Browser und füllt auf der Startseite Roster und Draft-Klassen vor. */
export interface Kit { rosName: string; ros: Uint8Array; fdc: Record<number, string> }
export const KIT_KEY = 'bm-kit';

/** Erzeugt das Paket. Bilder aus dem Mod-Ordner werden vorher für alle Spieler erzeugt, falls der Ordner freigegeben ist. */
export async function buildPack(s: GameState, onProgress: (t: string) => void, kind: PackKind = 'career'): Promise<{ blob: Blob; info: PackInfo }> {
  await saveGame();
  // 1. Bilder: fehlende Vorschauen aus dem Mod-Ordner erzeugen (landen im Cache)
  if (portraitInfo().status === 'ready') {
    const ids = [...new Set(Object.values(s.players).map(p => p.ext2k?.pt).filter((x): x is number => x !== undefined && x >= 0))];
    let i = 0;
    for (const id of ids) { await portraitUrl(id); if (++i % 25 === 0) onProgress(`Spielerbilder ${i}/${ids.length}`); }
    for (const t of Object.values(s.teams)) await logoUrl(t.abbr);
  }
  onProgress('Packe …');
  const parts: BlobPart[] = [];
  const entries: Entry[] = [];
  let off = 0;
  const add = (k: string, t: Entry['t'], data: Blob | Uint8Array | ArrayBuffer, m?: string) => {
    const n = data instanceof Blob ? data.size : data.byteLength;
    entries.push({ k, t, m, o: off, n }); parts.push(data as BlobPart); off += n;
  };
  if (kind === 'career') {
    const packed = await packState(s);
    if ('gz' in packed) add('save', 'bytes', (packed as { gz: ArrayBuffer }).gz);
    else add('save', 'json', new TextEncoder().encode(JSON.stringify(packed)));
  }
  const ros = await get(`bm-ros-src-${s.saveId}`).catch(() => null);
  if (ros instanceof Uint8Array || ros instanceof ArrayBuffer) add('ros', 'bytes', ros);
  else if (kind === 'kit') throw new Error('Die Original-.ROS dieser Karriere ist nicht gespeichert. Starte eine Karriere aus der .ROS und versuch es dort.');
  if (kind === 'kit') add('kit', 'json', new TextEncoder().encode(JSON.stringify({ rosName: s.ext2k?.file ?? 'Roster.ROS', fdc: s.ext2k?.fdc ?? {} })));
  let images = 0;
  for (const k of await keys()) {
    const ks = String(k);
    if (!IDB_PREFIX.some(p => ks.startsWith(p))) continue;
    const v = await get(k);
    if (v instanceof Blob) { add(ks, 'blob', v, v.type); images++; }
    else if (v !== undefined) add(ks, 'json', new TextEncoder().encode(JSON.stringify(v)));
  }
  const ls: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (LS_KEYS.test(k)) ls[k] = localStorage.getItem(k)!; }
  add('ls', 'json', new TextEncoder().encode(JSON.stringify(ls)));
  const info: PackInfo = { kind, team: teamName(s.teams[s.userTeamId]), season: s.season, images, bytes: off };
  const head = new TextEncoder().encode(JSON.stringify({ info, saveId: s.saveId, entries }));
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length, true);
  return { blob: new Blob([MAGIC, len, head, ...parts], { type: 'application/octet-stream' }), info };
}

export function packName(s: GameState, kind: PackKind = 'career') {
  const d = new Date(), z = (n: number) => String(n).padStart(2, '0');
  if (kind === 'kit') return `Grundausstattung-${z(d.getDate())}${z(d.getMonth() + 1)}-${z(d.getHours())}${z(d.getMinutes())}.bmsync`;
  return `Karriere-${s.teams[s.userTeamId].abbr}-${s.season}-${z(d.getDate())}${z(d.getMonth() + 1)}-${z(d.getHours())}${z(d.getMinutes())}.bmsync`;
}

/** Teilen (iPad/Handy: AirDrop, Dateien, Mail) oder herunterladen (PC). */
export async function sharePack(blob: Blob, name: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], name, { type: 'application/octet-stream' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPad|iPhone|Android|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
    try { await nav.share({ files: [file], title: name }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'shared'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return 'downloaded';
}

/** Liest ein Paket ein: Bilder und Einstellungen in den Browser-Speicher (geräteweit, für jede Karriere),
 *  dann je nach Art den Spielstand als aktuelle Karriere oder die Grundausstattung für eine neue Karriere. */
export async function loadPack(file: Blob, onProgress: (t: string) => void = () => {}): Promise<PackInfo> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(buf.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('Das ist kein Sync-Paket (.bmsync).');
  const hl = new DataView(buf.buffer, buf.byteOffset + MAGIC.length, 4).getUint32(0, true);
  const base = MAGIC.length + 4 + hl;
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(MAGIC.length + 4, base))) as { info: PackInfo; saveId: string; entries: Entry[] };
  const bytes = (e: Entry) => buf.slice(base + e.o, base + e.o + e.n);
  const json = (e: Entry) => JSON.parse(new TextDecoder().decode(bytes(e)));
  let s: GameState | undefined;
  let i = 0;
  const kit = head.info.kind === 'kit';
  let kitRos: Uint8Array | undefined, kitMeta: { rosName: string; fdc: Record<number, string> } | undefined;
  for (const e of head.entries) {
    if (e.k === 'save') s = e.t === 'bytes' ? await unpackState({ v: 2, gz: bytes(e).buffer }) : json(e);
    else if (e.k === 'ros') { if (kit) kitRos = bytes(e); else await set(`bm-ros-src-${head.saveId}`, bytes(e)); }
    else if (e.k === 'kit') kitMeta = json(e);
    else if (e.k === 'ls') { const ls = json(e) as Record<string, string>; for (const [k, v] of Object.entries(ls)) { try { localStorage.setItem(k, v); } catch { /* voll */ } } }
    else if (e.t === 'blob') await set(e.k, new Blob([bytes(e)], { type: e.m || 'image/webp' }));
    else await set(e.k, json(e));
    if (++i % 50 === 0) onProgress(`${i}/${head.entries.length}`);
  }
  if (kit) {
    if (!kitRos || !kitMeta) throw new Error('Im Paket fehlt der Roster.');
    await set(KIT_KEY, { rosName: kitMeta.rosName, ros: kitRos, fdc: kitMeta.fdc } satisfies Kit);
    return head.info;
  }
  if (!s) throw new Error('Im Paket fehlt der Spielstand.');
  setState(s);
  await saveGame();
  return head.info;
}

export async function getKit(): Promise<Kit | null> { const k = await get(KIT_KEY).catch(() => null); return k && (k as Kit).ros ? k as Kit : null; }
