import { describe, expect, it } from 'vitest';
import { angleDiff, bearingVector, makeProjection, normDeg, vectorBearing } from '../src/geo/projection.ts';
import {
  facingFromFetch,
  fetchAt,
  fetchProfile,
  isSeaPoint,
  nearestOnCoast,
  rayDistance,
  seaPointFrom,
  segmentsFromLines,
} from '../src/geo/coast.ts';
import { choosePointInSea } from '../src/geo/spots.ts';

// --- Angoli ---

describe('angoli', () => {
  it('normalizza e misura la distanza più breve tra due direzioni', () => {
    expect(normDeg(-90)).toBe(270);
    expect(normDeg(725)).toBe(5);
    expect(angleDiff(350, 10)).toBe(20);
    expect(angleDiff(90, 270)).toBe(180);
  });

  it('converte direzione in vettore e ritorno', () => {
    const v = bearingVector(90);
    expect(v.x).toBeCloseTo(1, 9);
    expect(v.y).toBeCloseTo(0, 9);
    expect(vectorBearing(bearingVector(135))).toBeCloseTo(135, 9);
  });
});

// --- Proiezione ---

describe('proiezione', () => {
  it('un grado di latitudine vale circa 110,6 km', () => {
    const p = makeProjection(40, 18);
    expect(p.toXY(41, 18).y).toBeCloseTo(110.574, 3);
  });

  it('andata e ritorno restituiscono le stesse coordinate', () => {
    const p = makeProjection(40, 18);
    const back = p.toLatLon(p.toXY(40.2, 18.3));
    expect(back.lat).toBeCloseTo(40.2, 9);
    expect(back.lon).toBeCloseTo(18.3, 9);
  });
});

// --- Costa dritta da ovest a est: terra a nord, mare a sud ---

describe('costa dritta', () => {
  const segs = segmentsFromLines([
    [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ],
  ]);
  const nearest = nearestOnCoast(segs, { x: 0, y: 0.05 });
  if (!nearest) throw new Error('nessun tratto di costa');
  const sea = seaPointFrom(nearest, 0.15);

  it('il punto in mare sta a 150 m verso sud', () => {
    expect(sea.x).toBeCloseTo(0, 9);
    expect(sea.y).toBeCloseTo(-0.15, 9);
  });

  it('verso nord la terra è a 150 m, verso sud il mare è aperto', () => {
    expect(rayDistance(segs, sea, 0, 30)).toBeCloseTo(0.15, 9);
    expect(rayDistance(segs, sea, 180, 30)).toBe(30);
  });

  it('un raggio obliquo incontra la costa a 0,15 / cos(80°) km', () => {
    expect(rayDistance(segs, sea, 80, 30)).toBeCloseTo(0.15 / Math.cos((80 * Math.PI) / 180), 6);
  });

  it('la spiaggia guarda a sud', () => {
    expect(facingFromFetch(fetchProfile(segs, sea, 10, 30), 10)).toBeCloseTo(180, 6);
  });
});

// --- Mare o terra, e scelta del punto in mare ---

describe('punto in mare', () => {
  const segs = segmentsFromLines([
    [
      { x: -20, y: 0 },
      { x: 20, y: 0 },
    ],
  ]);

  it('riconosce mare (a sud) e terra (a nord) dal verso della costa', () => {
    expect(isSeaPoint(segs, { x: 0, y: -0.15 })).toBe(true);
    expect(isSeaPoint(segs, { x: 0, y: 0.15 })).toBe(false);
  });

  it('da una località 600 m nell\'entroterra sceglie un punto in mare vicino', () => {
    const p = choosePointInSea(segs, { x: 0, y: 0.6 }, { stepDeg: 10, maxFetchKm: 30, seaOffsetKm: 0.15 });
    expect(p).not.toBeNull();
    expect(p!.y).toBeLessThanOrEqual(-0.1);
    expect(Math.hypot(p!.x, p!.y - 0.6)).toBeLessThan(0.9);
  });

  it('scarta un bacino chiuso e sceglie il mare aperto', () => {
    // Laguna chiusa 0,6 x 0,6 km a nord della costa: anello in senso orario, acqua dentro.
    const lagoon = segmentsFromLines([
      [
        { x: -0.3, y: 0.3 },
        { x: -0.3, y: 0.9 },
        { x: 0.3, y: 0.9 },
        { x: 0.3, y: 0.3 },
        { x: -0.3, y: 0.3 },
      ],
    ]);
    const p = choosePointInSea(segs.concat(lagoon), { x: 0, y: 0.5 }, { stepDeg: 10, maxFetchKm: 30, seaOffsetKm: 0.15 });
    expect(p).not.toBeNull();
    expect(p!.y).toBeLessThan(-0.1);
  });
});

// --- Interpolazione del profilo ---

describe('fetchAt', () => {
  it('interpola tra due direzioni vicine e gira attorno a 360°', () => {
    const fetch = Array.from({ length: 36 }, (_, i) => i * 10);
    expect(fetchAt(fetch, 10, 15)).toBeCloseTo(15, 9);
    expect(fetchAt(fetch, 10, 355)).toBeCloseTo(175, 9);
  });
});
