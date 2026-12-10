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

const SEA_WORD_EN: Record<string, string> = {
  piatto: 'flat',
  'poco mosso': 'slightly choppy',
  mosso: 'choppy',
  'molto mosso': 'rough',
  agitato: 'very rough',
};

export function seaWord(m: number, lang: Lang): string {
  const it = seaState(m);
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

export function windName(name: string, lang: Lang): string {
  return lang === 'it' ? name : `${name} (${WIND_DIR_EN[name] ?? ''} wind)`;
}

export const cap = (s: string) => `${s[0]?.toUpperCase() ?? ''}${s.slice(1)}`;

export function windText(w: WindSummary, lang: Lang): string {
  if (w.kmh < PARAMS.lightWindKmh) return lang === 'it' ? 'Vento debole' : 'Light wind';
  return lang === 'it' ? `${cap(w.name)} a ${w.kmh}\u00a0km/h` : `${cap(windName(w.name, lang))} at ${w.kmh}\u00a0km/h`;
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
    activityGroup: 'Cosa vuoi fare',
    bath: 'Bagno',
    calm: 'Mare calmo',
    waves: 'Mareggiata',
    walk: 'Passeggiata',
    caves: 'Grotte in barca',
    sun: 'Alba e tramonto',
    sunrise: 'alba',
    sunset: 'tramonto',
    wind: 'vento',
    langButton: 'English',
    langLabel: 'Read in English',
    duelLabel: 'I due mari a confronto',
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
    window: 'Calcolato sulle ore 10-17.',
    staleNote: 'Aggiornamento non riuscito: questi sono gli ultimi dati scaricati.',
    forecasts: 'Previsioni:',
    models: 'modelli ICON-2I ed ECMWF.',
    waterData: 'analisi delle acque:',
    mapData: 'Costa, località e strade:',
    driveTimes: 'tempi in auto:',
    privacy: 'Privacy',
    bottomGroup: 'Tipo di spiaggia',
    allBeaches: 'Tutte',
    sand: 'Sabbia',
    rocks: 'Scogli',
    windowSun: 'Nuvole all’ora dell’alba e del tramonto.',
    votesTitle: 'In arrivo',
    votesText: 'Surf, kite e pesca arriveranno se interessano. Tocca quelle che faresti: il voto è anonimo.',
    voteSurf: 'Surf',
    voteKite: 'Kite e windsurf',
    voteFish: 'Pesca',
    voteThanks: 'Grazie, voto ricevuto.',
    voteError: 'Voto non inviato: riprova più tardi.',
    share: 'Condividi',
    shareError: 'Condivisione non riuscita.',
    shareReady: 'Immagine pronta: tocca di nuovo Condividi.',
    sunrisePast: 'alba già passata',
    sunsetPast: 'tramonto già passato',
    noSky: 'Mancano i dati del cielo',
    noSkyText: 'Per alba e tramonto servono le previsioni delle nuvole, non ancora scaricate. Controlla la connessione e riprova.',
    cardWhere: 'Dove:',
    cardCredit: 'Previsioni: Open-Meteo.com (CC BY 4.0)',
    install: 'Aggiungi alla schermata Home',
    installIos: 'Tocca il pulsante Condividi del browser (il quadrato con la freccia in su), poi «Aggiungi alla schermata Home».',
  },
  en: {
    skip: 'Skip to the verdict',
    dayGroup: 'Day',
    activityGroup: 'What do you want to do',
    bath: 'Swim',
    calm: 'Calm sea',
    waves: 'Big waves',
    walk: 'Coastal walk',
    caves: 'Boat to the caves',
    sun: 'Sunrise and sunset',
    sunrise: 'sunrise',
    sunset: 'sunset',
    wind: 'wind',
    langButton: 'Italiano',
    langLabel: 'Leggi in italiano',
    duelLabel: 'The two seas compared',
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
    startNote: 'Your location never leaves your phone: the app only keeps the nearest place. Driving times assume no traffic.',
    locating: 'Looking for your location…',
    nearest: 'Nearest place:',
    outside: 'You are outside Salento: pick a place from the list.',
    noGeo: 'This device does not provide a location: pick a place from the list.',
    safety: 'This is a forecast: always look at the sea before going in and follow the lifeguard’s flag.',
    emergency: 'Emergencies at sea:',
    coastGuard: 'Coast Guard',
    or: 'or',
    window: 'Based on the hours from 10:00 to 17:00.',
    staleNote: 'Update failed: this is the last data downloaded.',
    forecasts: 'Forecast:',
    models: 'ICON-2I and ECMWF models.',
    waterData: 'water tests:',
    mapData: 'Coast, places and roads:',
    driveTimes: 'driving times:',
    privacy: 'Privacy',
    bottomGroup: 'Type of beach',
    allBeaches: 'All',
    sand: 'Sand',
    rocks: 'Rocks',
    windowSun: 'Clouds at the time of sunrise and sunset.',
    votesTitle: 'Coming soon',
    votesText: 'Surf, kite and fishing will come if people want them. Tap the ones you would do: voting is anonymous.',
    voteSurf: 'Surf',
    voteKite: 'Kite and windsurf',
    voteFish: 'Fishing',
    voteThanks: 'Thanks, vote received.',
    voteError: 'Vote not sent: try again later.',
    share: 'Share',
    shareError: 'Could not share.',
    shareReady: 'Image ready: tap Share again.',
    sunrisePast: 'sunrise is over',
    sunsetPast: 'sunset is over',
    noSky: 'No cloud forecast yet',
    noSkyText: 'Sunrise and sunset need the cloud forecast, which has not been downloaded yet. Check your connection and try again.',
    cardWhere: 'Where:',
    cardCredit: 'Forecast: Open-Meteo.com (CC BY 4.0)',
    install: 'Add to Home Screen',
    installIos: 'Tap the browser’s Share button (the square with the up arrow), then “Add to Home Screen”.',
  },
} as const satisfies Record<Lang, Record<string, string>>;
