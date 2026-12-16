import { standings } from './season';
import { teamName } from './state';
import { dec } from './format';
// KI-Spielerchat (Development/10). Das LLM schreibt nur Text; die Spiel-Logik entscheidet über Moral.
import type { Player } from '../engine/types';
import { clamp } from '../engine/rng';
import type { GameState } from './state';
import { dayRating } from '../engine/ratings';

export type Intent = 'praise' | 'criticism' | 'promiseMinutes' | 'promiseContract' | 'comfort' | 'joke' | 'question' | 'threat' | 'motivate' | 'neutral';
export const INTENT_NAMES: Record<Intent, string> = {
  praise: 'Lob', criticism: 'Kritik', promiseMinutes: 'Versprechen: mehr Spielzeit', promiseContract: 'Versprechen: neuer Vertrag', comfort: 'Trost', joke: 'Witz',
  question: 'Frage', threat: 'Drohung', motivate: 'Motivation', neutral: 'Gespräch',
};

const KEYWORDS: [Intent, RegExp][] = [
  ['promiseMinutes', /(mehr (spiel)?zeit|mehr minuten|starter|starting five|in die startformation|mehr einsatz)/i],
  ['promiseContract', /(vertrag|verlänger|gehalt|mehr geld|neuen deal)/i],
  ['threat', /(verkauf|abgeben|tauschen|rausschmei|bank setz|auf die tribüne|strafe|geldstrafe|letzte chance)/i],
  ['criticism', /(schlecht|enttäusch|faul|mies|nicht gut genug|reiß dich|unzufrieden|zu wenig|fehler|katastroph)/i],
  ['praise', /(super|klasse|stark|toll|großartig|gut gespielt|stolz|weltklasse|danke|respekt|mvp)/i],
  ['comfort', /(kopf hoch|wird schon|mach dir keine sorgen|verletz|gute besserung|ich glaube an dich|bin für dich da)/i],
  ['motivate', /(zeig|gib alles|wir schaffen|motivier|du kannst|playoffs|titel|gewinnen)/i],
  ['joke', /(haha|witz|lol|😂|😄)/i],
  ['question', /\?\s*$/],
];

export function classify(text: string): Intent {
  for (const [i, re] of KEYWORDS) if (re.test(text)) return i;
  return 'neutral';
}

/** Deterministische Moral-Wirkung (mit Persönlichkeit und Gewöhnung). */
export function moraleEffect(s: GameState, p: Player, intent: Intent): number {
  const h = p.hidden;
  const recent = (s.chat[p.id] ?? []).filter(m => m.role === 'gm' && s.day - m.day <= 7).length;
  const fatigue = 1 / (1 + recent * 0.5); // zu viele Gespräche nutzen sich ab
  const form = p.form;
  let d = 0;
  switch (intent) {
    case 'praise': d = form >= 0 ? 4 : 1.5; if (h.ego > 70) d += 1; break;
    case 'criticism': d = form < 0 ? (h.professionalism > 60 ? 2 : -4) : -6; if (h.temperament > 70) d -= 3; break;
    case 'promiseMinutes': d = 6; break;
    case 'promiseContract': d = 7; break;
    case 'comfort': d = p.injury || p.morale < 45 ? 5 : 1; break;
    case 'motivate': d = h.ambition > 55 ? 3 : 1; break;
    case 'threat': d = h.professionalism > 70 ? -2 : -8; break;
    case 'joke': d = h.temperament < 50 ? 1.5 : 0.5; break;
    default: d = 0.5;
  }
  return Math.round(d * fatigue * 10) / 10;
}

export function playerContext(s: GameState, p: Player): string {
  const team = p.teamId ? s.teams[p.teamId] : null;
  const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
  const g = st?.s.gp ?? 0;
  const mpg = g ? st!.s.min / g : 0, ppg = g ? st!.s.pts / g : 0;
  const h = p.hidden, r = p.ratings;
  const traits: string[] = [];
  if (h.ego > 70) traits.push('selbstbewusst bis arrogant'); else if (h.ego < 30) traits.push('bescheiden');
  if (h.temperament > 70) traits.push('hitzköpfig'); else if (h.temperament < 30) traits.push('sehr ruhig');
  if (h.ambition > 70) traits.push('ehrgeizig');
  if (h.professionalism > 70) traits.push('professionell');
  if (r.leadership > 70) traits.push('Führungsspieler');
  if (h.loyalty > 70) traits.push('loyal zum Verein');
  if (!traits.length) traits.push('unkompliziert');
  const moral = p.morale >= 75 ? 'sehr gut' : p.morale >= 55 ? 'gut' : p.morale >= 40 ? 'durchwachsen' : 'schlecht';
  return [
    `Du bist ${p.firstName} ${p.lastName}, ${s.season - p.born} Jahre, ${p.pos} (Basketball) bei ${team ? `${teamName(team)}` : 'keinem Verein'}. Herkunft: ${p.nat}.`,
    `Persönlichkeit: ${traits.join(', ')}.`,
    `Zustand: Moral ${moral}, Fitness ${Math.round(p.fitness)} %, Form ${p.form > 0 ? 'gut' : p.form < 0 ? 'schlecht' : 'normal'}${p.injury && p.injury.daysOut > 0 ? `, verletzt (${p.injury.name})` : ''}.`,
    `Saison bisher: ${g} Spiele, ${dec(mpg, 1)} Minuten, ${dec(ppg, 1)} Punkte pro Spiel. Stärke heute: ${dayRating(p)} (Gesamt ${p.ovr}).`,
    p.contract ? `Vertrag bis ${p.contract.expires}.` : '',
    p.mood ? `Zuletzt: ${p.mood}.` : '',
    p.teamId === s.userTeamId
      ? `Du sprichst mit deinem General Manager. Antworte auf Deutsch in 1–3 kurzen Sätzen, im Ton deiner Persönlichkeit, ohne Emojis-Spam. Erfinde keine Zahlen oder Vertragsdetails.`
      : `Du sprichst mit dem General Manager eines anderen Teams (${teamName(s.teams[s.userTeamId])}). ${foreignMood(s, p)} Du bist höflich, machst aber keine Zusagen und verrätst nichts Internes deines Teams. Antworte auf Deutsch in 1–3 kurzen Sätzen, im Ton deiner Persönlichkeit. Erfinde keine Zahlen oder Vertragsdetails.`,
  ].filter(Boolean).join('\n');
}

// --------- Vorlagen (Fallback ohne KI) ---------
const T: Record<Intent, Record<'good' | 'mid' | 'bad', string[]>> = {
  praise: { good: ['Danke, Boss! Das gibt mir richtig Rückenwind.', 'Freut mich, dass Sie das sehen. Ich will noch mehr zeigen.'], mid: ['Danke. Ich arbeite weiter hart.', 'Nett von Ihnen. Mal sehen, ob es so weitergeht.'], bad: ['Schön gesagt. Aber Worte allein ändern nichts an meiner Situation.', 'Danke… ich bin trotzdem nicht happy gerade.'] },
  criticism: { good: ['Verstanden. Ich weiß selbst, dass da mehr geht.', 'Fair. Ich hänge mich rein.'], mid: ['Hm. Ich sehe das ein bisschen anders, aber okay.', 'Ich arbeite dran, aber Druck hilft mir gerade wenig.'], bad: ['Ernsthaft? Vielleicht liegt es nicht nur an mir.', 'Das nervt. Geben Sie mir erst mal eine faire Chance.'] },
  promiseMinutes: { good: ['Das ist alles, was ich will. Ich werde Sie nicht enttäuschen!', 'Super, ich bin bereit.'], mid: ['Okay, ich nehme Sie beim Wort.', 'Wenn das passiert, bin ich zufrieden.'], bad: ['Das habe ich schon öfter gehört. Wir werden sehen.', 'Taten statt Worte, Boss.'] },
  promiseContract: { good: ['Klingt gut! Ich fühle mich hier wohl.', 'Gerne, lassen Sie uns reden.'], mid: ['Mein Agent meldet sich. Ich höre zu.', 'Interessant. Das Angebot muss aber passen.'], bad: ['Erst mal müssen sich andere Dinge ändern.', 'Mal schauen. Ich halte mir alle Optionen offen.'] },
  comfort: { good: ['Danke, das bedeutet mir viel.', 'Ich komme stärker zurück, versprochen.'], mid: ['Danke. Ist gerade nicht leicht.', 'Ich versuche, positiv zu bleiben.'], bad: ['Danke… aber gerade ist echt alles zäh.', 'Ich weiß nicht, ob das hier noch passt.'] },
  motivate: { good: ['Genau so sehe ich das auch. Lass uns das Ding holen!', 'Ich bin heiß auf die nächsten Spiele.'], mid: ['Ich gebe mein Bestes.', 'Okay, ich bin dabei.'], bad: ['Motivation ist nicht das Problem.', 'Schöne Rede. Mal sehen.'] },
  threat: { good: ['Verstanden. Das wird nicht nötig sein.', 'Ich zeige Ihnen, dass Sie das nicht müssen.'], mid: ['Ist das Ihr Ernst? Okay…', 'Wenn Sie das so sehen, bitte.'], bad: ['Dann tun Sie es doch. Ich spiele gerne woanders.', 'Mit Drohungen erreichen Sie bei mir gar nichts.'] },
  joke: { good: ['Haha, der war gut!', 'Sie sollten Comedian werden, Boss.'], mid: ['Haha, ja.', 'Ganz witzig.'], bad: ['Mir ist gerade nicht nach Witzen.', 'Lustig. Für Sie vielleicht.'] },
  question: { good: ['Mir geht’s gut, ich fühle mich wohl im Team.', 'Alles bestens, ich will einfach gewinnen.'], mid: ['Geht so. Ich hätte gerne eine größere Rolle.', 'Ganz okay. Es könnte besser laufen.'], bad: ['Ehrlich? Nicht gut. Ich brauche Veränderungen.', 'Ich bin unzufrieden mit meiner Situation.'] },
  neutral: { good: ['Alles klar, Boss!', 'Okay, verstanden.'], mid: ['Okay.', 'Alles klar.'], bad: ['Mhm.', 'Wenn Sie meinen.'] },
};

export function templateReply(p: Player, intent: Intent): string {
  const bucket = p.morale >= 65 ? 'good' : p.morale >= 40 ? 'mid' : 'bad';
  const opts = T[intent][bucket];
  return opts[Math.floor(Math.random() * opts.length)];
}

/** Wie offen ist ein fremder Spieler für einen Wechsel zum eigenen Team? 0 = gar nicht, 2 = sehr. */
export function foreignOpenness(s: GameState, p: Player): number {
  const me = s.teams[s.userTeamId];
  const expiring = !p.contract || p.contract.expires <= s.season;
  let o = expiring ? 1 : 0.3;
  if (p.morale < 45) o += 0.6;
  if (p.hidden.loyalty > 70) o -= 0.5;
  const rows = standings(s, me.leagueId);
  const win = (t: { id: string }) => { const st = rows.find(r => r.team.id === t.id); return st && st.w + st.l ? st.w / (st.w + st.l) : 0.5; };
  if (p.teamId && win(me) > win(s.teams[p.teamId]) + 0.1) o += 0.4;
  if (p.hidden.ambition > 70 && p.teamId && win(me) < win(s.teams[p.teamId])) o -= 0.3;
  return Math.max(0, Math.min(2, o));
}

function foreignMood(s: GameState, p: Player): string {
  const o = foreignOpenness(s, p);
  const exp = !p.contract || p.contract.expires <= s.season;
  return `${exp ? 'Dein Vertrag läuft nach dieser Saison aus. ' : `Du stehst noch bis ${p.contract!.expires} unter Vertrag. `}${o >= 1.3 ? 'Ein Wechsel zu diesem Team reizt dich.' : o >= 0.7 ? 'Du bist offen, aber nicht entschieden.' : 'Du willst eigentlich nicht wechseln.'}`;
}

const TF: Record<'hi' | 'mid' | 'lo', string[]> = {
  hi: ['Ehrlich gesagt: Ihr Team gefällt mir. Nach der Saison können wir gerne reden.', 'Ich verfolge, was bei Ihnen passiert. Mein Agent wäre für ein Gespräch offen.'],
  mid: ['Ich konzentriere mich auf die Saison. Danach schaue ich mir alles an.', 'Danke für das Interesse. Mal sehen, was im Sommer passiert.'],
  lo: ['Danke, aber ich fühle mich hier sehr wohl.', 'Ich will bei meinem Team etwas aufbauen. Ein Wechsel ist kein Thema.'],
};

export interface ChatResult { reply: string; intent: Intent; delta: number; source: 'gemini' | 'groq' | 'lokal' | 'vorlage'; error?: string }

export async function chatWithPlayer(s: GameState, p: Player, text: string): Promise<ChatResult> {
  const intent = classify(text);
  const foreign = p.teamId !== s.userTeamId;
  const delta = foreign ? 0 : moraleEffect(s, p, intent);
  const history = (s.chat[p.id] ?? []).slice(-8);
  const sys = playerContext(s, p);
  const prov = s.settings.aiProvider;
  const key = s.settings.apiKey.trim();
  let reply = '', source: ChatResult['source'] = 'vorlage', error: string | undefined;
  const loc = localConfig(s);
  if (prov === 'local' && loc.model) {
    try { reply = await localChat(loc, [{ role: 'system', content: sys }, ...history.map(m => ({ role: m.role === 'gm' ? 'user' : 'assistant', content: m.text })), { role: 'user', content: text }]); source = 'lokal'; }
    catch (e) { error = String((e as Error).message ?? e); }
  } else if (key && prov !== 'templates' && prov !== 'local') {
    const useGroq = prov === 'groq' || (prov === 'auto' && key.startsWith('gsk_'));
    try {
      if (useGroq) {
        const model = s.settings.model || 'llama-3.3-70b-versatile';
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, max_tokens: 160, temperature: 0.9, messages: [{ role: 'system', content: sys }, ...history.map(m => ({ role: m.role === 'gm' ? 'user' : 'assistant', content: m.text })), { role: 'user', content: text }] }),
        });
        if (!r.ok) throw new Error(`Groq ${r.status}: ${(await r.text()).slice(0, 160)}`);
        const j = await r.json();
        reply = j.choices?.[0]?.message?.content?.trim() ?? ''; source = 'groq';
      } else {
        const model = s.settings.model || 'gemini-flash-latest';
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sys }] },
            contents: [...history.map(m => ({ role: m.role === 'gm' ? 'user' : 'model', parts: [{ text: m.text }] })), { role: 'user', parts: [{ text }] }],
            generationConfig: { maxOutputTokens: 200, temperature: 0.9 },
          }),
        });
        if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 160)}`);
        const j = await r.json();
        reply = j.candidates?.[0]?.content?.parts?.map((x: { text?: string }) => x.text ?? '').join('').trim() ?? ''; source = 'gemini';
      }
    } catch (e) { error = String((e as Error).message ?? e); }
  }
  if (!reply) { if (foreign) { const o = foreignOpenness(s, p); const b = TF[o >= 1.3 ? 'hi' : o >= 0.7 ? 'mid' : 'lo']; reply = b[Math.floor(Math.random() * b.length)]; } else reply = templateReply(p, intent); source = 'vorlage'; }
  // Wirkung anwenden + Versprechen merken (nur eigene Spieler)
  p.morale = clamp(p.morale + delta, 0, 100);
  if (!foreign && intent === 'promiseMinutes') p.promises.push({ kind: 'minutes', due: s.day + 30, text: 'mehr Spielzeit', base: promiseBase(s, p) });
  if (!foreign && intent === 'promiseContract') p.promises.push({ kind: 'contract', due: s.day + 60, text: 'neuer Vertrag' });
  const log = (s.chat[p.id] ??= []);
  log.push({ role: 'gm', text, day: s.day }, { role: 'player', text: reply, day: s.day });
  if (log.length > 40) log.splice(0, log.length - 40);
  return { reply, intent, delta, source, error };
}

/** Versprechen prüfen (wöchentlich aufrufen). */
/** Aktueller Stand der Saison-Statistik (Basis für Versprechen: gezählt wird nur, was danach passiert). */
export function promiseBase(s: GameState, p: Player) {
  const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
  return { gp: st?.s.gp ?? 0, gs: st?.s.gs ?? 0, min: st?.s.min ?? 0 };
}

export function checkPromises(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.promises.length || p.teamId !== s.userTeamId) { if (p.teamId !== s.userTeamId) p.promises = []; continue; }
    p.promises = p.promises.filter(pr => {
      if (s.day < pr.due) return true;
      let kept = false;
      const now = promiseBase(s, p), b = pr.base ?? { gp: 0, gs: 0, min: 0 };
      const gp = now.gp - b.gp;
      if ((pr.kind === 'minutes' || pr.kind === 'starter') && gp < 3 && (p.injury || s.phase === 'offseason')) { pr.due = s.day + 14; return true; } // verletzt: Frist verlängern
      if (pr.kind === 'minutes') kept = gp > 0 && (now.min - b.min) / gp >= 22;
      if (pr.kind === 'starter') kept = gp > 0 && (now.gs - b.gs) / gp >= 0.6;
      if (pr.kind === 'contract') kept = !!p.contract && p.contract.expires > s.season;
      p.morale = clamp(p.morale + (kept ? 4 : -12), 0, 100);
      p.mood = kept ? `Versprechen (${pr.text}) gehalten` : `Versprechen (${pr.text}) gebrochen`;
      return false;
    });
  }
}

// ---------- Lokale KI: Ollama direkt oder Open WebUI auf dem eigenen PC ----------
export type LocalAI = NonNullable<GameState['settings']['local']>;
export const LOCAL_DEFAULT: LocalAI = { kind: 'ollama', url: 'http://localhost:11434', model: '' };
/** Einstellung gilt für alle Spielstände: im Spielstand und zusätzlich im Browser gemerkt */
export function localConfig(s: GameState): LocalAI {
  if (s.settings.local) return s.settings.local;
  try { const j = typeof localStorage !== 'undefined' && localStorage.getItem('bm-local-ai'); if (j) return { ...LOCAL_DEFAULT, ...JSON.parse(j) }; } catch { /* nichts gemerkt */ }
  return { ...LOCAL_DEFAULT };
}
export function saveLocalConfig(s: GameState, c: LocalAI) {
  s.settings.local = c;
  try { localStorage.setItem('bm-local-ai', JSON.stringify(c)); if (!s.settings.aiProvider || s.settings.aiProvider === 'local') localStorage.setItem('bm-ai-provider', 'local'); } catch { /* privat */ }
}
const base = (u: string) => u.trim().replace(/\/+$/, '');
const localHeaders = (c: LocalAI): Record<string, string> => ({ 'Content-Type': 'application/json', ...(c.kind === 'openwebui' && c.key ? { Authorization: `Bearer ${c.key.trim()}` } : {}) });
/** Denk-Abschnitte von Reasoning-Modellen (z. B. Qwen3, DeepSeek-R1) entfernen */
export const stripThink = (t: string) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();

/** Installierte Modelle abfragen (Ollama: /api/tags, Open WebUI: /api/models). */
export async function localModels(c: LocalAI): Promise<string[]> {
  const r = await fetch(`${base(c.url)}${c.kind === 'ollama' ? '/api/tags' : '/api/models'}`, { headers: localHeaders(c) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
  const j = await r.json();
  return c.kind === 'ollama' ? (j.models ?? []).map((m: { name: string }) => m.name) : (j.data ?? []).map((m: { id: string }) => m.id);
}

export async function localChat(c: LocalAI, messages: { role: string; content: string }[]): Promise<string> {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 90000);
  try {
    if (c.kind === 'ollama') {
      const r = await fetch(`${base(c.url)}/api/chat`, { method: 'POST', headers: localHeaders(c), signal: ctl.signal, body: JSON.stringify({ model: c.model, messages, stream: false, options: { temperature: 0.9, num_predict: 400 } }) });
      if (!r.ok) throw new Error(`Ollama ${r.status}: ${(await r.text()).slice(0, 160)}`);
      return stripThink((await r.json()).message?.content ?? '');
    }
    const r = await fetch(`${base(c.url)}/api/chat/completions`, { method: 'POST', headers: localHeaders(c), signal: ctl.signal, body: JSON.stringify({ model: c.model, messages, stream: false, temperature: 0.9, max_tokens: 400 }) });
    if (!r.ok) throw new Error(`Open WebUI ${r.status}: ${(await r.text()).slice(0, 160)}`);
    return stripThink((await r.json()).choices?.[0]?.message?.content ?? '');
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Zeitüberschreitung (90 s): Modell zu groß oder PC ausgelastet');
    if (e instanceof TypeError) throw new Error('Keine Verbindung. Läuft Ollama, und ist OLLAMA_ORIGINS gesetzt? (Einstellungen → KI-Spielerchat)');
    throw e;
  } finally { clearTimeout(to); }
}

/** Bildfrage an ein lokales Vision-Modell (z. B. qwen2.5vl, gemma3, llava). images = Base64 ohne data:-Präfix. */
export async function localVision(c: LocalAI, model: string, prompt: string, images: string[]): Promise<string> {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 180000);
  try {
    if (c.kind === 'ollama') {
      const r = await fetch(`${base(c.url)}/api/chat`, { method: 'POST', headers: localHeaders(c), signal: ctl.signal, body: JSON.stringify({ model, stream: false, format: 'json', messages: [{ role: 'user', content: prompt, images }], options: { temperature: 0.2, num_predict: 600 } }) });
      if (!r.ok) throw new Error(`Ollama ${r.status}: ${(await r.text()).slice(0, 160)}`);
      return stripThink((await r.json()).message?.content ?? '');
    }
    const content = [{ type: 'text', text: prompt }, ...images.map(b => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b}` } }))];
    const r = await fetch(`${base(c.url)}/api/chat/completions`, { method: 'POST', headers: localHeaders(c), signal: ctl.signal, body: JSON.stringify({ model, messages: [{ role: 'user', content }], stream: false, temperature: 0.2, max_tokens: 600 }) });
    if (!r.ok) throw new Error(`Open WebUI ${r.status}: ${(await r.text()).slice(0, 160)}`);
    return stripThink((await r.json()).choices?.[0]?.message?.content ?? '');
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Zeitüberschreitung (3 Minuten)');
    if (e instanceof TypeError) throw new Error('Keine Verbindung zur lokalen KI (Einstellungen → KI-Spielerchat, OLLAMA_ORIGINS gesetzt?)');
    throw e;
  } finally { clearTimeout(to); }
}

/** Kann das Modell Bilder lesen? Ollama meldet das unter capabilities ("vision"); sonst unbekannt (null). */
export async function localCanSee(c: LocalAI, model: string): Promise<boolean | null> {
  if (c.kind !== 'ollama') return null;
  try {
    const r = await fetch(`${base(c.url)}/api/show`, { method: 'POST', headers: localHeaders(c), body: JSON.stringify({ model }) });
    if (!r.ok) return null;
    const caps = (await r.json()).capabilities;
    return Array.isArray(caps) ? caps.includes('vision') : null;
  } catch { return null; }
}

/** Erstes JSON-Objekt aus einer Modellantwort */
export function parseJsonLoose(t: string): Record<string, any> | null {
  const m = /\{[\s\S]*\}/.exec(t.replace(/```(json)?/g, ''));
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
