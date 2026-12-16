import { render } from 'preact';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './style.css';
import { App } from './ui/app';
import { initLang } from './ui/i18n';

initLang();
render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Neue Version online? Dann oben einen Hinweis zum Neuladen zeigen (iPad-App bleibt sonst auf dem alten Stand).
if (import.meta.env.PROD) {
  const mine = () => document.querySelector<HTMLScriptElement>('script[type="module"][src*="assets/index-"]')?.src.match(/assets\/index-[\w-]+\.js/)?.[0];
  let shown = false;
  const check = async () => {
    if (shown) return;
    try {
      const html = await (await fetch('./', { cache: 'no-store' })).text();
      const live = html.match(/assets\/index-[\w-]+\.js/)?.[0];
      const cur = mine();
      if (live && cur && live !== cur) {
        shown = true;
        const b = document.createElement('button');
        b.className = 'update-banner'; b.textContent = document.documentElement.lang === 'en' ? 'New version available – tap to reload' : 'Neue Version verfügbar – tippen zum Neuladen';
        b.onclick = () => location.reload();
        document.body.appendChild(b);
      }
    } catch { /* offline */ }
  };
  setTimeout(check, 3000);
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}
