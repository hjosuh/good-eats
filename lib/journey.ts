// Pure helpers for the world in the yearly wrapped: spots become stops, one a city, in the order you first ate there.
// No imports, so `node --test` can load this file directly.

export type City = { name: string; country: string; lat: number; lng: number; people: number };

export type JourneySpot = { lat: number; lng: number; count: number; firstOn: string };

export type JourneyStop = {
  key: string;
  /** Null when the nearest city is too far away to mean anything. */
  city: string | null;
  country: string | null;
  lat: number;
  lng: number;
  plates: number;
  pins: { lat: number; lng: number; count: number }[];
};

export type Journey = {
  spots: number;
  /** Cities and countries that could be named. */
  cities: number;
  countries: number;
  /** In the order you first ate there. */
  stops: JourneyStop[];
};

/** Stops the camera visits. Any others get their pins at the end, all at once. */
export const MAX_TOUR = 6;
/** Pins drawn for one city, busiest spots first. More than this and they hide each other. */
const MAX_PINS = 40;
/** How far apart pins in one city are pushed, in degrees, so each can be seen from as close as the camera gets. */
const PIN_GAP = 0.95;
/** Further than this from the middle of a city isn't in it. */
const CITY_KM = 60;

/** Reads the packed list in `lib/globe/cities`. */
export function parseCities(packed: string): City[] {
  return packed.split('\n').flatMap((line) => {
    const [, country, list] = line.split('|');
    return list.split(';').map((entry) => {
      const [name, lat, lng, people] = entry.split(',');
      return { name, country, lat: Number(lat) / 100, lng: Number(lng) / 100, people: Number(people) };
    });
  });
}

const RAD = Math.PI / 180;

export function kmApart(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const h =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The city someone would say a spot is in: big ones reach further, so Santa Monica counts as Los Angeles. */
export function cityAt(cities: City[], at: { lat: number; lng: number }): City | null {
  let best: City | null = null;
  let pull = 0;
  for (const city of cities) {
    // Most of the world is nowhere near, and this is far cheaper than measuring.
    if (Math.abs(city.lat - at.lat) > 0.6) continue;
    const km = kmApart(city, at);
    if (km > CITY_KM) continue;
    const p = city.people / (km + 8) ** 2;
    if (p > pull) {
      pull = p;
      best = city;
    }
  }
  return best;
}

/** Nudges pins that would cover each other apart, keeping each on its own side of the middle. */
export function spreadPins<T extends { lat: number; lng: number }>(pins: T[], middle: { lat: number; lng: number }): T[] {
  if (pins.length < 2) return pins;
  // A crowded city packs them a little closer.
  const gap = PIN_GAP * Math.min(1, Math.sqrt(14 / pins.length));
  const squash = Math.max(0.2, Math.cos(middle.lat * RAD));
  const at = pins.map((pin, i) => {
    // Spots in one building still need somewhere to start.
    const turn = i * 2.39996;
    const x = wrap(pin.lng - middle.lng) * squash + Math.cos(turn) * 0.01 * (i + 1);
    const y = pin.lat - middle.lat + Math.sin(turn) * 0.01 * (i + 1);
    return { x, y };
  });
  for (let round = 0; round < 80; round++) {
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const dx = at[j].x - at[i].x;
        const dy = at[j].y - at[i].y;
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d >= gap) continue;
        const push = (gap - d) / 2 / d;
        at[i].x -= dx * push;
        at[i].y -= dy * push;
        at[j].x += dx * push;
        at[j].y += dy * push;
      }
    }
  }
  return pins.map((pin, i) => ({
    ...pin,
    lat: Math.max(-89, Math.min(89, middle.lat + at[i].y)),
    lng: wrap(middle.lng + at[i].x / squash),
  }));
}

const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** A year's spots as a trip from city to city. */
export function buildJourney(spots: JourneySpot[], cities: City[]): Journey {
  type Group = Omit<JourneyStop, 'pins'> & { firstOn: string; spots: JourneySpot[] };
  const groups = new Map<string, Group>();
  for (const spot of spots) {
    const city = cityAt(cities, spot);
    // Somewhere remote, spots near each other still make one stop.
    const near = city ? undefined : [...groups.values()].find((group) => !group.city && kmApart(group, spot) < CITY_KM);
    const key = city ? `${city.name}, ${city.country}, ${city.lat}` : (near?.key ?? `${spot.lat.toFixed(2)}, ${spot.lng.toFixed(2)}`);
    const group = groups.get(key);
    if (group) {
      group.spots.push(spot);
      group.plates += spot.count;
      if (spot.firstOn < group.firstOn) group.firstOn = spot.firstOn;
    } else {
      const { lat, lng } = city ?? spot;
      groups.set(key, {
        key,
        city: city?.name.toLowerCase() ?? null,
        country: city?.country.toLowerCase() ?? null,
        lat,
        lng,
        plates: spot.count,
        firstOn: spot.firstOn,
        spots: [spot],
      });
    }
  }
  const ordered = [...groups.values()].sort((a, b) => a.firstOn.localeCompare(b.firstOn) || b.plates - a.plates || a.key.localeCompare(b.key));
  return {
    spots: spots.length,
    cities: ordered.filter((group) => group.city).length,
    countries: new Set(ordered.flatMap((group) => group.country ?? [])).size,
    stops: ordered.map(({ firstOn: _, spots: eaten, ...stop }) => ({
      ...stop,
      pins: spreadPins(
        [...eaten]
          .sort((a, b) => b.count - a.count)
          .slice(0, MAX_PINS)
          .map(({ lat, lng, count }) => ({ lat, lng, count })),
        stop
      ),
    })),
  };
}

/** Which stops the camera goes to, by index: the busiest ones, still in the order you went. */
export function tourOf(stops: JourneyStop[]): number[] {
  return stops
    .map((stop, i) => ({ i, plates: stop.plates }))
    .sort((a, b) => b.plates - a.plates || a.i - b.i)
    .slice(0, MAX_TOUR)
    .map(({ i }) => i)
    .sort((a, b) => a - b);
}

/** Before the first city, at each one with the flight there, and pulling back at the end. */
export const TOUR = { intro: 900, stop: 2600, quickStop: 2100, outro: 1700 } as const;

export const stopMs = (stops: number) => (stops > 3 ? TOUR.quickStop : TOUR.stop);

/** How long the whole trip takes to play. */
export function tourMs(stops: number) {
  const visited = Math.min(stops, MAX_TOUR);
  return TOUR.intro + visited * stopMs(visited) + (stops > 1 ? TOUR.outro : 0);
}
