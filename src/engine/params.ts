// --- Parametri del modello (unico posto dove si tarano) ---
// Le curve sono coppie [valore, penalità]: tra due punti si interpola, fuori si prende l'estremo.

export type Curve = [number, number][];

export const PARAMS = {
  // Onde: quanta parte dell'onda del largo arriva a riva.
  shelterFullKm: 8,
  shelterMinFactor: 0.2,
  angleMinFactor: 0.1,
  // Punto in cui leggere le onde: verso il largo, lungo la direzione della spiaggia.
  marineOffshoreKm: 4,

  // Penalità (0-100) per il mare calmo.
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

  // Penalità aggiuntive per il bagno.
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

  // Verdetto.
  dayWindow: { fromHour: 10, toHour: 17 },
  topSpotsPerSide: 3,
  minGoodScore: 40,
  tieMargin: 8,
  offshoreWarnKmh: 20,

  // Affidabilità: confronto tra due modelli.
  confidence: { lowDirDeg: 45, midDirDeg: 25, lowSpeedRatio: 1.6, midSpeedRatio: 1.3, minKmh: 15 },
} as const;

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
