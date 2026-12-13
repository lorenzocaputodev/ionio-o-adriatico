# 🌊 Ionio o Adriatico?

![TypeScript](https://img.shields.io/badge/linguaggio-TypeScript-3178C6) ![Vite](https://img.shields.io/badge/built%20with-Vite-646CFF) ![Cloudflare Pages](https://img.shields.io/badge/hosting-Cloudflare%20Pages-F38020) ![Licenza MIT](https://img.shields.io/badge/licenza-MIT-green)

🌐 **Live:** [ionioadriatico.pages.dev](https://ionioadriatico.pages.dev/)

> **Nel Salento il vento decide quale mare è migliore. L'app fa il ragionamento al posto tuo: un verdetto netto, il motivo in poche parole, le spiagge giuste vicino a te.**

- 🧭 Per ogni giorno dei prossimi 7 dice se andare sull'Ionio o sull'Adriatico, secondo quello che vuoi fare
- 📱 Una PWA leggera: si installa sul telefono, funziona anche senza rete, in italiano e in inglese

## 📸 Schermate

<p align="center">
  <img src="assets/screenshots/app_verdetto.webp" alt="Verdetto del giorno con la mappa dei due mari" width="32%">
  <img src="assets/screenshots/app_alba_tramonto.webp" alt="Alba sull'Adriatico e tramonto sull'Ionio" width="32%">
  <img src="assets/screenshots/app_spiagge.webp" alt="Ora per ora e spiagge consigliate" width="32%">
</p>

<p align="center"><sub>Verdetto · Alba e tramonto · Spiagge consigliate</sub></p>

---

## ✨ Funzionalità principali

- 🏖️ Otto attività: fare il bagno, mare piatto, vedere le onde, passeggiare, grotte in barca, alba e tramonto, surf, kite
- 🗺️ Mappa del Salento con i due mari a confronto: altezza dell'onda (o vento, o orario del sole) scritta sul mare
- 💬 Il motivo in una riga: da dove soffia il vento (coi nomi salentini, come lo scirocco) e se sulla costa scelta arriva dal mare o da terra
- ⏱️ Ora per ora nelle ore di luce, dalle 9 al tramonto (al massimo le 19), con il cambio di mare quando il vento gira
- ☀️ Per il bagno: aria, acqua e cielo, più l'avviso quando l'indice UV è alto
- 🏄 Per il surf: dove le onde sono più grandi, ogni quanto arrivano (anche l'onda lunga) e da dove soffia il vento
- 📍 Le 3 spiagge migliori, filtrabili per sabbia o scogli e per tempo in auto dalla località di partenza (calcolato in anticipo: la posizione non lascia mai il telefono)
- 🧪 Acqua ARPA Puglia fuori norma o alga tossica vicina, solo quando conta
- ⚠️ Avvisi di sicurezza: temporali, mareggiata, risacca, vento da terra
- 📏 Niente voti inventati: ogni regola usa una scala pubblicata (Douglas per il mare, Beaufort per il vento, classi NWS per il cielo) e la pagina «Come decidiamo» le spiega con le fonti
- 📊 Affidabilità misurata: quante volte previsioni come quella di oggi sono state confermate il giorno stesso
- 🖼️ «Condividi» apre un foglio con l'anteprima della card verticale per le storie: condividila, salvala o copia il link
- 🔗 Anteprima con immagine e titolo quando il link finisce in un messaggio
- ♿ Navigabile da tastiera e con lettore di schermo, rispetta «Riduci movimento»

---

## 🛠️ Tecnologie

- **TypeScript** senza framework, eseguito direttamente da **Node 24+** per gli script
- **Vite** per la build, **Cloudflare Pages** con una **Function** per `/api/forecast` (cache di 3 ore)
- **Open-Meteo**: ICON-2I (2 km) per i primi giorni, ECMWF per il confronto e i giorni dopo; onde lette in mare aperto davanti a ogni spiaggia, quelle dell'Adriatico corrette con le boe ISPRA
- Esposizione delle spiagge e costa da **OpenStreetMap**, tempi in auto da **OSRM**
- **Vitest** per il motore e i testi, **Playwright** con **axe** per le prove nel browser, **oxlint**
- **Archivo Variable** ospitato in locale tramite Fontsource

---

## ⚡ Avviare il progetto

Serve Node.js **24** o più recente.

### 1. Clona la repository
```bash
git clone https://github.com/lorenzocaputodev/ionio-o-adriatico.git
cd ionio-o-adriatico
```

### 2. Installa le dipendenze
```bash
npm install
```

### 3. Avvia l'app
```bash
npm run dev
```
In sviluppo `/api/forecast` risponde da Node e chiede le previsioni a Open-Meteo.

### 4. Controlli e build
```bash
npm run check      # lint, tipi, test, build
npm run test:e2e   # prove nel browser
```

Per pubblicare su Cloudflare Pages: `npm run deploy` (serve l'accesso con `npx wrangler login`). Prima della build aggiorna la precisione misurata.

---

## 📂 Struttura essenziale

- `src/engine/` → il motore, puro: classi orarie, verdetto del giorno, sicurezza, sole, acqua; soglie con la loro fonte in `params.ts`
- `src/geo/` → costa, esposizione delle spiagge, distanze sul mare
- `src/data/` → client di Open-Meteo, ARPA, OpenStreetMap, OSRM; risposta e cache del server
- `src/app/` → interfaccia: stato, sezioni della pagina, mappa, card, testi in italiano e inglese
- `functions/api/forecast.ts` → la Function di Cloudflare
- `data/` → spiagge, località di partenza, lidi e precisione, generati dagli script in `scripts/`
- `public/` → service worker, manifest, icone, intestazioni di sicurezza
- `privacy.html`, `metodo.html` → pagine «Privacy» e «Come decidiamo», in italiano e inglese
- `test/`, `e2e/` → test del motore e prove nel browser con dati fissi

---

## 🔐 Privacy

- Nessun account, nessun cookie; solo conteggi anonimi delle visite (Cloudflare Web Analytics)
- La posizione serve solo sul momento per trovare la località più vicina, e non viene inviata
- Le scelte restano nel telefono; le previsioni arrivano dal server dell'app, mai direttamente da Open-Meteo
- Informativa completa su [/privacy](https://ionioadriatico.pages.dev/privacy); regole e fonti del verdetto su [/metodo](https://ionioadriatico.pages.dev/metodo)

---

## 📚 Dati e licenze

- Previsioni: [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0, uso non commerciale gratuito)
- Costa, spiagge e lidi: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Tempi in auto: [OSRM](https://project-osrm.org/) su dati OpenStreetMap
- Analisi delle acque di balneazione e alga tossica: [ARPA Puglia](https://www.arpa.puglia.it/) (CC BY 4.0)
- Correzione e controllo delle onde con le boe di Monopoli e Crotone: [ISPRA](https://www.isprambiente.gov.it/), Rete Ondametrica Nazionale (CC BY 4.0)

È una previsione: guarda sempre il mare prima di entrare in acqua e segui la bandiera del bagnino.

---

## ©️ Licenza

Codice sotto licenza [MIT](LICENSE). I dati restano sotto le licenze delle loro fonti.

---

## 👤 Autore

**Lorenzo Caputo**  
GitHub: [lorenzocaputodev](https://github.com/lorenzocaputodev)  
Portfolio: [lorenzocaputo.is-a.dev](https://lorenzocaputo.is-a.dev/)
