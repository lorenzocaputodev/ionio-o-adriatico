// --- Inquadratura della mappa (condivisa da app e script) ---

export const PROJ_ORIGIN = { lat: 40.1, lon: 18.15 };
export const VIEW = { south: 39.76, north: 40.53, west: 17.68, east: 18.56 };

// --- Linea tra Ionio e Adriatico: sulla terra fino a Capo Santa Maria di Leuca (confine IHO), poi dritta a sud ---

export function divideBetween(north: number, south: number): [number, number][] {
  const at = (lat: number) => {
    for (let i = 1; i < SEA_DIVIDE.length; i++) {
      const [la, lo] = SEA_DIVIDE[i - 1]!;
      const [lb, lob] = SEA_DIVIDE[i]!;
      if ((la - lat) * (lb - lat) <= 0 && la !== lb) return lo + ((lob - lo) * (lat - la)) / (lb - la);
    }
    return SEA_DIVIDE.at(-1)![1];
  };
  return [[north, at(north)], ...SEA_DIVIDE.filter(([lat]) => lat < north && lat > south).map(([a, b]) => [a, b] as [number, number]), [south, at(south)]];
}

export const SEA_DIVIDE: readonly (readonly [number, number])[] = [
  [41.0, 17.05],
  [40.85, 17.25],
  [40.45, 17.75],
  [40.3, 18.0],
  [40.1, 18.17],
  [39.9, 18.3],
  [39.8, 18.356],
  [39.3, 18.356],
];
