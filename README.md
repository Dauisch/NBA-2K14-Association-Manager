# 2K14 Association Manager

Ein Manager für die Association in NBA 2K14 (PC), angelehnt an die Master League aus eFootball:
Der Manager führt Liga, Cap, Trades, Draft und Free Agency, die eigenen Spiele spielt man in 2K14.

- Die Seite enthält **keine Spieler- oder Teamdaten**. Alles kommt zur Laufzeit aus der eigenen `.ROS`-Kaderdatei
  und bleibt im Browser (IndexedDB).
- Nicht mit 2K Sports oder der NBA verbunden. Keine Logos, keine Spieldateien im Repo.

## Entwickeln

```
npm ci
npm run dev        # lokal
npm test           # Vitest
npm run build      # nach dist/
```

Hosting: Cloudflare Pages, Build-Befehl `npm run build`, Ausgabeordner `dist`, Produktionsbranch `main`.
