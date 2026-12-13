// --- Parametri del modello (unico posto dove si tarano) ---

export type Curve = [number, number][];

export const PARAMS = {
  shelterFullKm: 8,
  shelterMinFactor: 0.2,
  angleMinFactor: 0.1,
  marineOffshoreKm: 4,
  marineMinKm: 0.5,
  marineFetchShare: 0.8,

  wavePenalty: [
    [0, 0],
    [0.25, 5],
    [0.5, 25],
    [0.8, 50],
    [1.2, 80],
    [1.8, 100],
  ] as Curve,
  windPenalty: [
    [15, 0],
    [25, 10],
    [35, 25],
    [50, 45],
  ] as Curve,

  rainPenalty: [
    [0, 0],
    [0.1, 10],
    [0.5, 35],
    [2, 60],
  ] as Curve,
  airTempPenalty: [
    [16, 40],
    [20, 20],
    [24, 5],
    [26, 0],
  ] as Curve,
  seaTempPenalty: [
    [16, 40],
    [19, 25],
    [22, 8],
    [24, 0],
  ] as Curve,
  thunderstormCodes: [95, 96, 99],
  thunderstormCap: 5,
  uvHigh: 6,
  uvVeryHigh: 8,
  uvExtreme: 11,

  dayWindow: { fromHour: 9, maxToHour: 19, lat: 40.353, lon: 18.172 },
  forecastDays: 7,
  preciseDays: 3,
  measuredMinDays: 20,
  measuredLevels: { high: 90, medium: 75 },
  resortMaxKm: 1.5,
  resortSameKm: 0.2,
  topSpotsPerSide: 3,
  minGoodScore: 40,
  tieMargin: 8,
  offshoreWarnKmh: 20,
  veryGoodScore: 60,
  lightWindKmh: 8,
  sideWindCos: 0.38,
  seaStateM: { flat: 0.15, slight: 0.5, rough: 1.25, veryRough: 2.5 },
  windShift: { minKmh: 12, minDeg: 60 },
  rainNotePenalty: 35,
  nearestPlaceMaxKm: 8,

  ripWaveM: 0.5,
  ripMaxAngleDeg: 45,
  ripMinHours: 2,
  stormSpotShare: 0.2,
  stormBathHours: 3,

  showWave: [
    [0.5, 0],
    [1, 35],
    [1.5, 60],
    [2.5, 90],
    [3.5, 100],
  ] as Curve,
  walkWindPenalty: [
    [15, 0],
    [25, 15],
    [35, 35],
    [50, 65],
  ] as Curve,
  walkRainPenalty: [
    [0, 0],
    [0.1, 15],
    [0.5, 45],
    [2, 80],
  ] as Curve,
  lowCloudPenalty: [
    [20, 0],
    [50, 30],
    [80, 65],
    [100, 85],
  ] as Curve,
  midCloudPenalty: [
    [30, 0],
    [70, 20],
    [100, 40],
  ] as Curve,
  skyCoverPct: { clear: 20, few: 50, cloudy: 80 },
  skyRainMm: 0.2,
  windWordKmh: { light: 12, breezy: 25, windy: 40 },
  sunSeaKm: 15,
  leucaSplitDeg: 180,
  surfWave: [
    [0.5, 0],
    [0.8, 40],
    [1.2, 80],
    [1.5, 95],
    [2.5, 100],
    [3.5, 60],
    [4.5, 20],
  ] as Curve,
  surfPeriodPenalty: [
    [4, 45],
    [6, 20],
    [8, 0],
  ] as Curve,
  surfUnknownPeriodS: 6,
  surfSwellMinM: 0.4,
  surfOnshorePenalty: [
    [10, 0],
    [20, 20],
    [30, 40],
    [40, 60],
  ] as Curve,
  surfOffshorePenalty: [
    [30, 0],
    [45, 40],
  ] as Curve,
  kiteWind: [
    [18.5, 0],
    [22, 40],
    [28, 100],
    [46, 100],
    [56, 40],
    [74, 0],
  ] as Curve,
  kiteGustLimit: [
    [46, 100],
    [56, 40],
    [74, 0],
  ] as Curve,
  kiteOnshorePenalty: 10,
  kiteBestHours: 3,

  waveScale: { adriatico: 1.22, ionio: 1 },
  waterMaxKm: 2,
  algaeMaxKm: 5,
  waterRecentDays: 30,
  algaeRecentDays: 30,

  confidence: { lowDirDeg: 45, midDirDeg: 25, lowSpeedRatio: 1.6, midSpeedRatio: 1.3, minKmh: 15 },
} as const;

// --- Curve: coppie [valore, penalità], interpolate tra i punti, costanti fuori ---

export function curve(points: Curve, x: number): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 0;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b && x <= b[0]) return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }
  return last[1];
}
