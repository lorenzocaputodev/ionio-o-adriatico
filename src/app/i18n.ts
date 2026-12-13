import { PARAMS } from '../engine/params.ts';
import { seaState, type WindSummary } from '../engine/verdict.ts';
import type { Lang } from './lang.ts';

export type { Lang } from './lang.ts';
export type Sea = 'ionio' | 'adriatico';

// --- Numeri, mari, venti ---

const num1Format: Partial<Record<Lang, Intl.NumberFormat>> = {};

export function num1(m: number, lang: Lang): string {
  num1Format[lang] ??= new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return num1Format[lang].format(m);
}

export const SEA_NAME: Record<Lang, Record<Sea, string>> = {
  it: { ionio: 'Ionio', adriatico: 'Adriatico' },
  en: { ionio: 'Ionian', adriatico: 'Adriatic' },
};

// --- Classe del mare in parole: sotto 0,5 m «calmo», piatto e poco mosso insieme (ADR 0046) ---

const SEA_WORD_EN: Record<string, string> = {
  calmo: 'calm',
  mosso: 'choppy',
  'molto mosso': 'rough',
  agitato: 'very rough',
};

export function seaWord(m: number, lang: Lang): string {
  const st = seaState(m);
  const it = st === 'piatto' || st === 'poco mosso' ? 'calmo' : st;
  return lang === 'it' ? it : (SEA_WORD_EN[it] ?? it);
}

const WIND_DIR_EN: Record<string, string> = {
  tramontana: 'north',
  grecale: 'north-east',
  levante: 'east',
  scirocco: 'south-east',
  ostro: 'south',
  libeccio: 'south-west',
  ponente: 'west',
  maestrale: 'north-west',
};

const LOCAL_NAME: Record<string, string> = { ostro: 'scirocco' };

export function windName(name: string, lang: Lang): string {
  const local = LOCAL_NAME[name] ?? name;
  return lang === 'it' ? local : `${local} (${WIND_DIR_EN[name] ?? ''} wind)`;
}

export const cap = (s: string) => `${s[0]?.toUpperCase() ?? ''}${s.slice(1)}`;

export function windText(w: WindSummary, lang: Lang): string {
  if (w.kmh < PARAMS.lightWindKmh) return lang === 'it' ? 'Vento debole' : 'Light wind';
  return lang === 'it' ? `${cap(windName(w.name, lang))} a ${w.kmh}\u00a0km/h` : `${cap(windName(w.name, lang))} at ${w.kmh}\u00a0km/h`;
}

const ZONE_EN: Record<string, string> = {
  'adriatico-nord': 'North Adriatic',
  'roca-otranto': 'Roca to Otranto',
  'otranto-leuca': 'Otranto to Leuca',
  leuca: 'Cape Leuca',
  'ionio-sud': 'South Ionian',
  gallipoli: 'Gallipoli',
  'ionio-nord': 'North Ionian',
};

export function zoneLabel(id: string, italian: string, lang: Lang): string {
  return lang === 'it' ? italian : (ZONE_EN[id] ?? italian);
}

// --- Testi fissi della pagina ---

export const UI = {
  it: {
    skip: 'Vai al verdetto',
    dayGroup: 'Giorno',
    activityGroup: 'Cosa vuoi fare?',
    bath: 'Fare il bagno',
    calm: 'Mare piatto',
    waves: 'Vedere le onde',
    walk: 'Passeggiare',
    caves: 'Grotte in barca',
    sun: 'Alba e tramonto',
    surf: 'Surf',
    kite: 'Kite',
    sunrise: 'alba',
    sunset: 'tramonto',
    wind: 'vento',
    langButton: 'English',
    langLabel: 'Read in English',
    wave: 'onda',
    sea: 'mare',
    hoursTitle: 'Ora per ora',
    hourWord: 'ore',
    allDay: 'per tutta la giornata.',
    warningsLabel: 'Avvisi di sicurezza',
    officialAlerts: 'Allerte ufficiali:',
    go: 'Vai',
    directionsTo: 'indicazioni per',
    noData: 'Niente dati.',
    noDataText: 'Le previsioni per questo giorno non sono state scaricate. Controlla la connessione e riprova.',
    retry: 'Riprova',
    waiting: 'Un momento…',
    waitingText: 'Previsioni di vento e mare in arrivo…',
    notDownloaded: 'Previsioni non scaricate.',
    map: 'Mappa del Salento',
    mapSpots: 'Spiagge indicate:',
    startFrom: 'Parti da',
    choosePlace: 'Scegli una località',
    useLocation: 'Usa la mia posizione',
    maxDrive: 'Al massimo in auto',
    maxDriveGroup: 'Tempo massimo in auto',
    noLimit: 'Nessun limite',
    startNote: 'La posizione non lascia il telefono: l’app tiene solo la località più vicina. Tempi in auto senza traffico.',
    locating: 'Cerco la posizione…',
    nearest: 'Località più vicina:',
    outside: 'Sei fuori dal Salento: scegli una località dall’elenco.',
    noGeo: 'Questo dispositivo non dà la posizione: scegli una località dall’elenco.',
    safety: 'È una previsione: guarda sempre il mare prima di entrare in acqua e segui la bandiera del bagnino.',
    emergency: 'Emergenze in mare:',
    coastGuard: 'Guardia Costiera',
    or: 'o',
    window: 'Calcolato sulle ore {from}–{to}.',
    staleNote: 'Aggiornamento non riuscito: questi sono gli ultimi dati scaricati.',
    sources: 'Dati:',
    privacy: 'Privacy',
    method: 'Come decidiamo',
    bottomGroup: 'Tipo di spiaggia',
    allBeaches: 'Tutte',
    sand: 'Sabbia',
    rocks: 'Scogli',
    windowSun: 'Nuvole all’ora dell’alba e del tramonto.',
    share: 'Condividi',
    shareError: 'Condivisione non riuscita.',
    shareTitle: 'Condividi la previsione',
    shareLink: 'Condividi il link',
    shareLinkOnly: 'Questo browser condivide solo il link: per mandare l’immagine salvala e allegala.',
    saveImage: 'Salva immagine',
    copyLink: 'Copia link',
    linkCopied: 'Link copiato.',
    copyFailed: 'Copia non riuscita. Il link è:',
    cardAlt: 'Immagine da condividere:',
    close: 'Chiudi',
    sunrisePast: 'alba già passata',
    sunsetPast: 'tramonto già passato',
    noSky: 'Mancano i dati del cielo',
    noSkyText: 'Per alba e tramonto servono le previsioni delle nuvole, non ancora scaricate. Controlla la connessione e riprova.',
    cardCredit: 'Previsioni: Open-Meteo.com (CC BY 4.0)',
    install: 'Aggiungi alla schermata Home',
    installIos: 'Tocca il pulsante Condividi del browser (il quadrato con la freccia in su), poi «Aggiungi alla schermata Home».',
  },
  en: {
    skip: 'Skip to the verdict',
    dayGroup: 'Day',
    activityGroup: 'What do you want to do?',
    bath: 'Swim',
    calm: 'Flat sea',
    waves: 'Watch the waves',
    walk: 'Walk',
    caves: 'Boat to the caves',
    sun: 'Sunrise and sunset',
    surf: 'Surf',
    kite: 'Kitesurf',
    sunrise: 'sunrise',
    sunset: 'sunset',
    wind: 'wind',
    langButton: 'Italiano',
    langLabel: 'Leggi in italiano',
    wave: 'waves',
    sea: 'sea',
    hoursTitle: 'Hour by hour',
    hourWord: 'at',
    allDay: 'all day long.',
    warningsLabel: 'Safety warnings',
    officialAlerts: 'Official alerts (in Italian):',
    go: 'Go',
    directionsTo: 'directions to',
    noData: 'No data.',
    noDataText: 'The forecast for this day has not been downloaded. Check your connection and try again.',
    retry: 'Try again',
    waiting: 'One moment…',
    waitingText: 'Wind and sea forecast on its way…',
    notDownloaded: 'Forecast not downloaded.',
    map: 'Map of Salento',
    mapSpots: 'Beaches shown:',
    startFrom: 'Start from',
    choosePlace: 'Choose a place',
    useLocation: 'Use my location',
    maxDrive: 'Maximum drive',
    maxDriveGroup: 'Maximum driving time',
    noLimit: 'No limit',
    startNote: 'Your location never leaves your phone. The app keeps only the nearest place. Driving times assume no traffic.',
    locating: 'Looking for your location…',
    nearest: 'Nearest place:',
    outside: 'You are outside Salento. Pick a place from the list.',
    noGeo: 'This device does not share a location. Pick a place from the list.',
    safety: 'This is a forecast. Always check the sea before going in, and follow the lifeguard’s flag.',
    emergency: 'Emergencies at sea:',
    coastGuard: 'Coast Guard',
    or: 'or',
    window: 'Based on the hours from {from}:00 to {to}:00.',
    staleNote: 'Could not update. This is the last forecast downloaded.',
    sources: 'Data:',
    privacy: 'Privacy',
    method: 'How we decide',
    bottomGroup: 'Type of beach',
    allBeaches: 'All',
    sand: 'Sand',
    rocks: 'Rocks',
    windowSun: 'Clouds at the time of sunrise and sunset.',
    share: 'Share',
    shareError: 'Could not share.',
    shareTitle: 'Share the forecast',
    shareLink: 'Share the link',
    shareLinkOnly: 'This browser can only share the link. To send the image, save it and attach it.',
    saveImage: 'Save image',
    copyLink: 'Copy link',
    linkCopied: 'Link copied.',
    copyFailed: 'Could not copy. The link is:',
    cardAlt: 'Image to share:',
    close: 'Close',
    sunrisePast: 'sunrise is over',
    sunsetPast: 'sunset is over',
    noSky: 'No cloud forecast yet',
    noSkyText: 'Sunrise and sunset need the cloud forecast, which has not been downloaded yet. Check your connection and try again.',
    cardCredit: 'Forecast: Open-Meteo.com (CC BY 4.0)',
    install: 'Add to Home Screen',
    installIos: 'Tap the browser’s Share button (the square with the up arrow), then “Add to Home Screen”.',
  },
} as const satisfies Record<Lang, Record<string, string>>;
