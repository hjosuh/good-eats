// Pure helpers for the food map: plates with a location become spots, spots become heat. No imports, so
// `node --test` can load this file directly.

export type MapPlate = {
  id: string;
  eaten_on: string;
  place_id?: string | null;
  location_name: string | null;
  location_address?: string | null;
  location_lat: number | null;
  location_lng: number | null;
};

export type FoodSpot = {
  key: string;
  placeId: string | null;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  count: number;
  firstOn: string;
  lastOn: string;
  plateIds: string[];
};

export type MapRange = 'month' | 'year' | 'all';

export const MAP_RANGES: { value: MapRange; label: string }[] = [
  { value: 'month', label: 'this month' },
  { value: 'year', label: 'this year' },
  { value: 'all', label: 'all time' },
];

/** First day (YYYY-MM-DD) a range covers, or null for all time. */
export function rangeStart(range: MapRange, today: string): string | null {
  if (range === 'month') return `${today.slice(0, 7)}-01`;
  if (range === 'year') return `${today.slice(0, 4)}-01-01`;
  return null;
}

function usable(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Plates at the same rated spot, or the same name within about 100 m, count as one spot. */
export function spotKey(plate: MapPlate): string | null {
  if (!usable(plate.location_lat) || !usable(plate.location_lng)) return null;
  if (Math.abs(plate.location_lat) > 90 || Math.abs(plate.location_lng) > 180) return null;
  if (plate.place_id) return `place:${plate.place_id}`;
  const name = (plate.location_name ?? '').trim().toLowerCase();
  return `pin:${name}:${plate.location_lat.toFixed(3)}:${plate.location_lng.toFixed(3)}`;
}

/** Every spot with a location, most plates first (then most recent). */
export function foodSpots(plates: MapPlate[], unnamed = 'unnamed spot'): FoodSpot[] {
  const spots = new Map<string, FoodSpot>();
  for (const plate of plates) {
    const key = spotKey(plate);
    if (!key) continue;
    const lat = plate.location_lat as number;
    const lng = plate.location_lng as number;
    const spot = spots.get(key);
    if (!spot) {
      spots.set(key, {
        key,
        placeId: plate.place_id ?? null,
        name: plate.location_name?.trim() || unnamed,
        address: plate.location_address?.trim() || null,
        lat,
        lng,
        count: 1,
        firstOn: plate.eaten_on,
        lastOn: plate.eaten_on,
        plateIds: [plate.id],
      });
      continue;
    }
    // Keep a running average so a spot sits where its plates are, not where the first one was pinned.
    spot.lat += (lat - spot.lat) / (spot.count + 1);
    spot.lng += (lng - spot.lng) / (spot.count + 1);
    spot.count += 1;
    spot.plateIds.push(plate.id);
    if (plate.eaten_on < spot.firstOn) spot.firstOn = plate.eaten_on;
    if (plate.eaten_on > spot.lastOn) {
      spot.lastOn = plate.eaten_on;
      if (plate.location_name?.trim()) spot.name = plate.location_name.trim();
    }
  }
  return [...spots.values()].sort(
    (a, b) => b.count - a.count || (a.lastOn < b.lastOn ? 1 : a.lastOn > b.lastOn ? -1 : 0) || a.key.localeCompare(b.key)
  );
}

/** Heat points weighted 0–1 by how often you eat there. */
export function heatPoints(spots: FoodSpot[]): { id: string; lat: number; lng: number; w: number }[] {
  const most = spots.reduce((max, spot) => Math.max(max, spot.count), 0);
  if (!most) return [];
  return spots.map((spot) => ({ id: spot.key, lat: spot.lat, lng: spot.lng, w: Math.round((spot.count / most) * 1000) / 1000 }));
}

function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Where the map opens: around the spots near your most frequent one (within `radiusKm`), so one trip abroad
 * doesn't zoom the whole map out to the world. Null when there are no spots.
 */
export function mapFocus(spots: FoodSpot[], radiusKm = 80): { lat: number; lng: number; span: number } | null {
  const top = spots[0];
  if (!top) return null;
  const near = spots.filter((spot) => kmBetween(top, spot) <= radiusKm);
  const lats = near.map((spot) => spot.lat);
  const lngs = near.map((spot) => spot.lng);
  const north = Math.max(...lats);
  const south = Math.min(...lats);
  const east = Math.max(...lngs);
  const west = Math.min(...lngs);
  const span = Math.max(0.02, Math.max(north - south, east - west) * 1.35);
  return { lat: (north + south) / 2, lng: (east + west) / 2, span: Math.round(span * 1e5) / 1e5 };
}
