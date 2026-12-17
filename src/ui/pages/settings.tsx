import { getLang, switchLang } from '../i18n';
import { PortraitCard } from '../portrait-setup';
import { DIFF_LABEL, DIFF_DESC, type Difficulty } from '../../world/difficulty';
import { useGame, commit, saveGame, exportSave, setState, go } from '../store';
import { Card, Seg, toast } from '../components';
import { STRICTNESS, type Strictness } from '../../world/board';
import { Icon } from '../icons';
import { useState } from 'preact/hooks';
import { localChat, localConfig, localModels, saveLocalConfig, type LocalAI } from '../../world/chat';
import type { GameState } from '../../world/state';
import { applyRealNbaPicks, NBA_PICKS_AS_OF } from '../../data/nba-picks';
import { applyAllPlayerFacts } from '../../world/ext2k';

export function SettingsPage() {
  const s = useGame();
  const st = s.settings;
  const set = (f: () => void) => { f(); commit(); };
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Einstellungen</h1></div>
    <Card title="Sprache"><Seg value={getLang()} onChange={v => switchLang(v)} options={[['de', 'Deutsch'], ['en', 'English']]} />
      <div class="small dim" style={{ marginTop: 6 }}>{getLang() === 'en' ? 'English (beta): menus, buttons, tables and page titles are translated; long help texts and messages are still in German.' : 'Englisch (Beta): Menüs, Knöpfe, Tabellen und Seitentitel sind übersetzt, lange Hilfetexte und Nachrichten noch deutsch. Die Seite lädt dabei neu.'}</div></Card>
    <Card title="Spielstand">
      <div class="row wrap">
        <button class="btn primary" onClick={async () => { await saveGame(); toast('Gespeichert'); }}><Icon e="💾" /> Jetzt speichern</button>
        <button class="btn" onClick={exportSave}><Icon e="⬇️" /> Als Datei exportieren</button>
        <a class="btn" href="#/new" onClick={async () => { await saveGame(); setState(null); }}><Icon e="🏠" /> Hauptmenü / neues Spiel</a>
        {s.leagues.NBA && <button class="btn" onClick={() => { if (!confirm(`NBA-Draft-Picks dieses Spielstands ab ${s.season} auf den realen Stand (${NBA_PICKS_AS_OF}) setzen?`)) return; const n = applyRealNbaPicks(s); commit(); toast(`Draft-Picks aktualisiert (${n} getradete Picks)`); }}><Icon e="📋" /> Draft-Picks aktualisieren ({NBA_PICKS_AS_OF})</button>}
        {(s.ext2k || s.leagues.NBA) && <button class="btn" onClick={() => { const n = applyAllPlayerFacts(s.players); commit(); toast(n ? `Spieler-Fakten aktualisiert (${n} Spieler)` : 'Alle Spieler-Fakten sind bereits aktuell'); }}><Icon e="🌍" /> Spieler-Fakten &amp; Historie aktualisieren</button>}
        <label class="row small"><input type="checkbox" checked={st.autoSave} onChange={e => set(() => { st.autoSave = (e.target as HTMLInputElement).checked; })} /> Automatisch speichern</label>
      </div>
      <div class="small dim" style={{ marginTop: 8 }}>Spielstände liegen lokal in deinem Browser (IndexedDB). Für ein anderes Gerät: exportieren und dort im Hauptmenü laden.</div>
    </Card>
    <PortraitCard />
    <Card title="Simulation">
      <div><div class="small muted" style={{ marginBottom: 4 }}>Schwierigkeit bei Verhandlungen</div><Seg value={st.difficulty ?? 'normal'} onChange={v => set(() => { st.difficulty = v; })} options={(['easy', 'normal', 'hard'] as const).map(d => [d, DIFF_LABEL[d]] as [Difficulty, string])} /><div class="small dim">{DIFF_DESC[st.difficulty ?? 'normal']}</div></div>
      <div style={{ marginTop: 12 }}><div class="small muted" style={{ marginBottom: 4 }}>Eigene Spiele simulieren</div><Seg value={st.simMode ?? 'ask'} onChange={v => set(() => { st.simMode = v; })} options={[['ask', 'Jedes Mal fragen'], ['quick', 'Schnell'], ['live', 'Taktik-2D'], ['quarter', 'Viertelweise']]} /></div>
      <label class="row small"><input type="checkbox" checked={st.stopOnEvents !== false} onChange={e => set(() => { st.stopOnEvents = (e.target as HTMLInputElement).checked; })} /> Bei wichtigen Ereignissen anhalten (Entscheidungen, Angebote, längere Verletzungen, Warnung des Vorstands)</label>
      <div class="small dim" style={{ marginTop: 6 }}>Gilt für „Eine Woche“, „Einen Monat“ und „Bis Saisonende“.</div>
    </Card>
    <Card title="Strenge des Vorstands">
      <Seg value={s.board.strict ?? 'normal'} onChange={v => set(() => { s.board.strict = v; })} options={(Object.keys(STRICTNESS) as Strictness[]).map(k => [k, STRICTNESS[k].label] as [Strictness, string])} />
      <div class="small muted" style={{ marginTop: 8 }}>{STRICTNESS[s.board.strict ?? 'normal'].desc}</div>
      <div class="small dim" style={{ marginTop: 4 }}>Beim Spielstart gewählt, hier jederzeit änderbar.</div>
    </Card>
    <Card title="KI-Spielerchat">
      <div class="small muted" style={{ marginBottom: 8 }}>Spieler antworten mit echter KI: lokal auf deinem PC (Ollama) oder mit einem kostenlosen API-Schlüssel. Ohne beides gibt es Textvorlagen. Schlüssel und Einstellungen bleiben nur in deinem Browser.</div>
      <Seg value={st.aiProvider} onChange={v => set(() => { st.aiProvider = v; try { localStorage.setItem('bm-ai-provider', v); } catch { /* privat */ } })} options={[['local', 'Lokal (Ollama)'], ['auto', 'Automatisch'], ['gemini', 'Google Gemini'], ['groq', 'Groq'], ['templates', 'Nur Vorlagen']]} />
      {st.aiProvider === 'local' ? <LocalAiSetup s={s} /> : <>
      <div class="row wrap" style={{ marginTop: 10 }}>
        <input type="password" placeholder="API-Schlüssel (Gemini: AIza…, Groq: gsk_…)" value={st.apiKey} style={{ flex: '1 1 300px' }} onInput={e => set(() => { st.apiKey = (e.target as HTMLInputElement).value; })} />
        <input type="text" placeholder="Modell (optional)" value={st.model ?? ''} style={{ width: 230 }} onInput={e => set(() => { st.model = (e.target as HTMLInputElement).value; })} />
      </div>
      <ul class="small muted">
        <li><b>Gemini:</b> auf <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a> kostenlos einen Schlüssel erstellen. Standardmodell: <code>gemini-flash-latest</code>.</li>
        <li><b>Groq:</b> auf <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">console.groq.com/keys</a> kostenlos einen Schlüssel erstellen. Standardmodell: <code>llama-3.3-70b-versatile</code>.</li>
        <li>Die KI schreibt nur den Text. Wie sich die Moral ändert, rechnet das Spiel selbst aus.</li>
      </ul></>}
    </Card>
    <Card title="Über">
      <div class="small muted">2K14 Association Manager · Version 0.1 · Namen und Werte stammen aus deiner eigenen .ROS-Datei. · Tastatur: Leertaste = Weiter.</div>
      <button class="btn sm danger" style={{ marginTop: 10 }} onClick={() => { if (confirm('Diesen Spielstand verlassen, ohne zu speichern?')) { setState(null); go('/new'); } }}>Spiel verlassen ohne Speichern</button>
    </Card>
  </div>;
}

/** Einrichtung der lokalen KI: Verbindung, Modellwahl, Test und Anleitung für Windows */
function LocalAiSetup({ s }: { s: GameState }) {
  const [c, setC] = useState<LocalAI>(() => localConfig(s));
  const [models, setModels] = useState<string[] | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const upd = (patch: Partial<LocalAI>) => { const n = { ...c, ...patch }; setC(n); saveLocalConfig(s, n); commit(); };
  const origin = typeof location !== 'undefined' ? location.origin : '';
  async function load() {
    setBusy(true); setStatus(null);
    try { const m = await localModels(c); setModels(m); if (!m.length) setStatus({ ok: false, text: 'Verbunden, aber kein Modell installiert. In der Eingabeaufforderung z. B. „ollama pull gemma3:4b“ ausführen.' }); else { setStatus({ ok: true, text: `Verbunden: ${m.length} Modell${m.length === 1 ? '' : 'e'} gefunden.` }); if (!m.includes(c.model)) upd({ model: m[0] }); } }
    catch (e) { setModels(null); setStatus({ ok: false, text: e instanceof TypeError ? 'Keine Verbindung. Läuft das Programm, und ist die Freigabe für diese Seite eingetragen (Schritt 1 unten)?' : `Fehler: ${(e as Error).message}` }); }
    setBusy(false);
  }
  async function test() {
    setBusy(true); setStatus({ ok: true, text: 'Frage das Modell… (der erste Aufruf kann bis zu einer Minute dauern)' });
    try { const r = await localChat(c, [{ role: 'system', content: 'Du bist ein Basketballprofi. Antworte auf Deutsch in einem kurzen Satz.' }, { role: 'user', content: 'Wie fühlst du dich vor dem Spiel heute?' }]); setStatus({ ok: !!r, text: r ? `Antwort: „${r.slice(0, 200)}“` : 'Leere Antwort vom Modell.' }); }
    catch (e) { setStatus({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }
  return <div style={{ marginTop: 10 }}>
    <div class="row wrap" style={{ gap: 8 }}>
      <Seg value={c.kind} onChange={v => { upd({ kind: v, url: v === 'ollama' ? 'http://localhost:11434' : 'http://localhost:3000', model: '' }); setModels(null); setStatus(null); }} options={[['ollama', 'Ollama direkt'], ['openwebui', 'Über Open WebUI']]} />
      <input type="text" value={c.url} style={{ flex: '1 1 220px' }} onInput={e => upd({ url: (e.target as HTMLInputElement).value })} title="Adresse des Programms auf deinem PC" />
      {c.kind === 'openwebui' && <input type="password" placeholder="API-Schlüssel aus Open WebUI (sk-…)" value={c.key ?? ''} style={{ flex: '1 1 220px' }} onInput={e => upd({ key: (e.target as HTMLInputElement).value })} />}
    </div>
    <div class="row wrap" style={{ gap: 8, marginTop: 8 }}>
      <button class="btn" disabled={busy} onClick={load}><Icon n="bot" /> Verbinden und Modelle laden</button>
      {models && models.length > 0 ? <select value={c.model} onChange={e => upd({ model: (e.target as HTMLSelectElement).value })}>{models.map(m => <option value={m}>{m}</option>)}</select>
        : <input type="text" placeholder="Modell, z. B. gemma3:4b" value={c.model} style={{ width: 200 }} onInput={e => upd({ model: (e.target as HTMLInputElement).value })} />}
      <button class="btn primary" disabled={busy || !c.model} onClick={test}>Testen</button>
    </div>
    {status && <div class={`small ${status.ok ? 'good' : 'bad'}`} style={{ marginTop: 8 }}>{status.text}</div>}
    <details style={{ marginTop: 10 }} open={!c.model}>
      <summary class="small" style={{ cursor: 'pointer' }}><b>Einrichtung auf Windows (einmalig)</b></summary>
      {c.kind === 'ollama' ? <ol class="small muted" style={{ lineHeight: 1.6 }}>
        <li>Diese Seite für Ollama freigeben: Windows-Taste drücken, „Umgebungsvariablen für dieses Konto bearbeiten“ öffnen, auf <b>Neu</b> klicken. Name: <code>OLLAMA_ORIGINS</code>, Wert: <code>{origin}</code>. Mit OK speichern.</li>
        <li>Ollama neu starten: unten rechts in der Taskleiste auf das Ollama-Symbol rechtsklicken, „Quit Ollama“, dann Ollama aus dem Startmenü wieder öffnen.</li>
        <li>Hier auf „Verbinden und Modelle laden“ klicken. Fragt der Browser nach Zugriff auf Geräte im lokalen Netzwerk, auf <b>Zulassen</b> klicken.</li>
        <li>Modell wählen und „Testen“. Gut für Deutsch und schnell genug: <code>gemma3:4b</code> (ab 8 GB Grafikspeicher auch <code>gemma3:12b</code> oder <code>qwen3:8b</code>). Installieren in der Eingabeaufforderung mit <code>ollama pull gemma3:4b</code>.</li>
        <li>Open WebUI kann daneben weiterlaufen; das Spiel spricht direkt mit Ollama (Port 11434).</li>
      </ol> : <ol class="small muted" style={{ lineHeight: 1.6 }}>
        <li>In Open WebUI: unten links auf deinen Namen, <b>Einstellungen → Konto → API-Schlüssel</b>, Schlüssel erstellen und oben eintragen (bei Bedarf schaltet ein Admin unter Admin-Einstellungen → Allgemein „API-Schlüssel aktivieren“ frei).</li>
        <li>Adresse oben so eintragen, wie du Open WebUI im Browser öffnest (meist <code>http://localhost:3000</code> oder <code>http://localhost:8080</code>).</li>
        <li>„Verbinden und Modelle laden“, Modell wählen, „Testen“. Fragt der Browser nach Zugriff auf Geräte im lokalen Netzwerk, auf <b>Zulassen</b> klicken.</li>
        <li>Klappt es nicht, ist „Ollama direkt“ meist einfacher (ohne Schlüssel).</li>
      </ol>}
      <div class="small dim">Die Anfragen gehen nur von deinem Browser an deinen PC, nicht über das Internet. Der PC mit Ollama muss laufen, während du spielst.</div>
    </details>
  </div>;
}
