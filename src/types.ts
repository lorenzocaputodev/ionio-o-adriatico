// --- Spiagge ---

export type Side = 'adriatico' | 'ionio' | 'leuca';
export type Bottom = 'sabbia' | 'scoglio' | 'misto';

export interface Zone {
  id: string;
  name: string;
  side: Side;
}

export interface SeedSpot {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lon: number;
  bottom: Bottom;
  caves?: boolean;
}

export interface Spot extends SeedSpot {
  side: Side;
  seaLat: number;
  seaLon: number;
  facingDeg: number;
  fetchKm: number[];
  coastDistM: number;
}

export interface SpotsFile {
  generatedAt: string;
  source: string;
  stepDeg: number;
  maxFetchKm: number;
  zones: Zone[];
  spots: Spot[];
}

// --- Previsioni ---

export interface HourForecast {
  time: string;
  windKmh: number;
  gustKmh: number;
  windFromDeg: number;
  precipMm: number;
  weatherCode: number;
  tempC: number;
  waveM: number | null;
  waveFromDeg: number | null;
  wavePeriodS: number | null;
  seaTempC: number | null;
  altWindKmh: number | null;
  altWindFromDeg: number | null;
  cloudPct?: [number, number, number];
}

export interface SkyHour {
  time: string;
  cloudPct: [number, number, number];
  precipMm: number;
}

export interface SpotForecast {
  spotId: string;
  hours: HourForecast[];
}

// --- Punti di partenza ---

export interface Place {
  id: string;
  name: string;
  lat: number;
  lon: number;
  minutes: (number | null)[];
}

export interface PlacesFile {
  generatedAt: string;
  source: string;
  spotIds: string[];
  places: Place[];
}

export interface WaterSample {
  date: string;
  ok: boolean;
  place: string;
  km: number;
}

export interface AlgaeSample {
  date: string;
  abundant: boolean;
  place: string;
  km: number;
}
