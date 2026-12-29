export type Point = { lat: number; lng: number };

/** What a post remembers about where it was made. Coordinates exist when the place came from the map. */
export type Place = {
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
};

export type PinnedPlace = Place & {
  lat: number;
  lng: number;
  /**
   * The map's id for a named venue, which lets recs track the spot: OpenStreetMap's ("N123", "W45") or
   * Apple Maps' ("apple:I64EB217C811B5150") for places only Apple knows.
   */
  ref?: string;
  /** What the map says it serves and what kind of place it is, which helps label its cuisine. */
  cuisines?: string[];
  category?: string;
};

/** A search result, with how wide (in degrees) a map should be to show it comfortably. */
export type PlaceHit = PinnedPlace & { span: number };

export const PLACE_NAME_MAX = 120;
export const PLACE_ADDRESS_MAX = 200;
/** A tap this close to a named venue picks that venue instead of just the street. */
export const SNAP_METERS = 35;
export const UNNAMED_PIN = 'dropped pin';

const DEFAULT_SPAN = 0.008;
const OSM_REF = /^[NWR][0-9]{1,20}$/;
const APPLE_REF = /^apple:[A-Za-z0-9._:-]{1,128}$/;

/** Whether a ref names a venue recs can track: an OpenStreetMap id or an Apple Maps one. */
export function isPlaceRef(ref: unknown): ref is string {
  return typeof ref === 'string' && (OSM_REF.test(ref) || APPLE_REF.test(ref));
}

/** Photon types for a street or a region: they say where something is, but nobody stops at them. */
const NOT_STOPS = new Set(['street', 'locality', 'district', 'city', 'county', 'state', 'country']);
/** Photon types too broad to be where a meal was. */
const REGIONS = new Set(['state', 'country']);
/** OpenStreetMap keys for roads and transit; a bus stop is named after the crossing it stands on. */
const TRANSIT_KEYS = new Set(['highway', 'railway', 'public_transport']);
/** OpenStreetMap tags for places to eat and drink, by key. */
const FOOD_TAGS: Record<string, Set<string>> = {
  amenity: new Set(['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'food_court', 'ice_cream', 'biergarten']),
  shop: new Set(['bakery', 'deli', 'pastry', 'confectionery', 'coffee', 'tea', 'ice_cream', 'chocolate', 'cheese']),
};

/** Apple Maps categories for places people go to eat and drink. */
const APPLE_EATERIES = new Set(
  ['Restaurant', 'Cafe', 'Bakery', 'Brewery', 'Winery', 'Distillery', 'Nightlife'].map((name) => `MKPOICategory${name}`)
);
/** Search also counts food markets as food, since people name the market they ate at. */
const APPLE_FOOD = new Set([...APPLE_EATERIES, 'MKPOICategoryFoodMarket']);

/**
 * How many times farther away a search result may be and still rank level with a place to eat whose
 * name matches the search. Results that match only partly (see `fit`) rank as if `partial` times
 * farther. Results that don't match at all are only shown when nothing matches.
 */
const REACH = { food: 1, venue: 3, other: 6, partial: 3, unmatched: 10 };
/**
 * Words that say what kind of place it is rather than which one. "lanxang star restaurant" means Lanxang
 * Star, so it must not match every restaurant around, nor miss a Lanxang Star whose sign skips the word.
 */
const GENERIC = new Set([
  'a',
  'and',
  'bar',
  'bistro',
  'cafe',
  'diner',
  'eatery',
  'food',
  'grill',
  'kitchen',
  'n',
  'of',
  'place',
  'restaurant',
  'restaurants',
  'the',
]);
/** Two maps' pins for one place can sit this far apart: one on the door, one mid-building. */
const MERGE_METERS = 150;
/** Added to every distance so the kind of place still counts when everything is close by. */
const NEARBY_METERS = 250;
/** The same name this close together is one place mapped twice, like a building and the shop inside it. */
const SAME_SPOT_METERS = 100;
/** Two area spots this close with one name (as two maps might spell it) are one storefront listed twice. */
const TWIN_METERS = 50;

type Feature = {
  point: Point;
  span: number;
  /** OpenStreetMap's id for the feature; one feature can come back once per address it has. */
  id: string;
  name: string;
  /** "7 Carmine Street", only when the feature sits on a street. */
  street: string;
  area: string;
  state: string;
  country: string;
  /** The feature is a street itself, so its name is the street's name. */
  road: boolean;
  /** A named place someone could have been at, as opposed to a street, a region or a transit stop. */
  venue: boolean;
  /** A place to eat or drink. */
  food: boolean;
  /** Apple Maps only: a restaurant, cafe, bakery or bar, rather than a market. */
  eatery?: boolean;
  /** What else the map knows about the place. */
  details?: SpotDetails;
  /** A whole state or country. */
  region: boolean;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function clip(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max
    ? value
    : `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Photon sends an extent as [west, north, east, south]. */
function spanOf(extent: unknown): number {
  if (
    !Array.isArray(extent) ||
    extent.length !== 4 ||
    !extent.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return DEFAULT_SPAN;
  }
  const [west, north, east, south] = extent as number[];
  const lngSpan = Math.abs(east - west);
  const widest = Math.max(Math.abs(north - south), lngSpan > 180 ? 360 - lngSpan : lngSpan);
  return clamp(widest * 1.6, 0.006, 40);
}

function readFeature(item: unknown): Feature | null {
  if (!item || typeof item !== 'object') return null;
  const { geometry, properties } = item as {
    geometry?: { coordinates?: unknown };
    properties?: Record<string, unknown>;
  };
  const coordinates = geometry?.coordinates;
  if (!Array.isArray(coordinates) || !properties || typeof properties !== 'object') return null;
  const [lng, lat] = coordinates;
  if (!isCoordinate(lat, 90) || !isCoordinate(lng, 180)) return null;
  const road = text(properties.street);
  const number = text(properties.housenumber);
  const name = text(properties.name);
  const kind = text(properties.type);
  const key = text(properties.osm_key);
  const venue = Boolean(name) && !NOT_STOPS.has(kind) && !TRANSIT_KEYS.has(key);
  const food = venue && Boolean(FOOD_TAGS[key]?.has(text(properties.osm_value)));
  const osmId = properties.osm_id;
  return {
    point: { lat, lng },
    span: spanOf(properties.extent),
    id: typeof osmId === 'number' || typeof osmId === 'string' ? `${text(properties.osm_type)}${osmId}` : '',
    name,
    street: road ? (number ? `${number} ${road}` : road) : '',
    area: text(properties.city) || text(properties.district) || text(properties.locality) || text(properties.county),
    state: text(properties.state),
    country: text(properties.country),
    road: kind === 'street',
    venue,
    food,
    details: food ? spotDetails({ category: properties.osm_value }) : undefined,
    region: REGIONS.has(kind),
  };
}

function readFeatures(body: unknown): Feature[] {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  return features.flatMap((item) => readFeature(item) ?? []);
}

/** One place from the iPhone's Apple Maps search (modules/place-search), checked like any outside data. */
function readAppleFeature(item: unknown): Feature | null {
  if (!item || typeof item !== 'object') return null;
  const spot = item as Record<string, unknown>;
  const { lat, lng } = spot;
  const name = text(spot.name);
  if (!name || !isCoordinate(lat, 90) || !isCoordinate(lng, 180)) return null;
  const street = text(spot.street);
  const area = text(spot.city);
  const state = text(spot.state);
  const country = text(spot.country);
  const category = text(spot.category);
  const ref = `apple:${text(spot.id)}`;
  const id = APPLE_REF.test(ref) ? ref : '';
  const key = name.toLowerCase();
  // Addresses, towns and countries come back named after themselves.
  const isPart = [street, area, state, country].some((part) => part.toLowerCase() === key);
  const venue = !isPart && Boolean(category || (id && street));
  const given = typeof spot.span === 'number' && Number.isFinite(spot.span) && spot.span > 0 ? spot.span : 0;
  return {
    point: { lat, lng },
    // A town or region without its own size still needs more room than a single building.
    span: given ? clamp(given * 1.6, 0.006, 40) : isPart && !street ? 0.08 : DEFAULT_SPAN,
    id,
    name,
    street,
    area,
    state,
    country,
    road: Boolean(street) && key === street.toLowerCase(),
    venue,
    food: venue && APPLE_FOOD.has(category),
    eatery: venue && APPLE_EATERIES.has(category),
    region: isPart && !street && !area,
    details: spotDetails({
      category: category.replace(/^MKPOICategory/, '').toLowerCase(),
      phone: spot.phone,
      website: spot.url,
    }),
  };
}

function readAppleFeatures(spots: unknown): Feature[] {
  if (!Array.isArray(spots)) return [];
  return spots.flatMap((item) => readAppleFeature(item) ?? []);
}

/** Joins address parts, dropping empty ones and any that merely repeat the name or the part before. */
function address(name: string, parts: string[]): string | null {
  const kept: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!part || key === name.toLowerCase() || key === kept[kept.length - 1]?.toLowerCase()) continue;
    kept.push(part);
  }
  return kept.length ? clip(kept.join(', '), PLACE_ADDRESS_MAX) : null;
}

/** A venue, landmark or other named place: "Joe's Pizza", "7 Carmine Street, New York, United States". */
function named(feature: Feature): PlaceHit | null {
  if (!feature.name) return null;
  const hit: PlaceHit = {
    name: clip(feature.name, PLACE_NAME_MAX),
    address: address(feature.name, [feature.street, feature.area, feature.state, feature.country]),
    ...feature.point,
    span: feature.span,
  };
  if (feature.venue && isPlaceRef(feature.id)) hit.ref = feature.id;
  if (feature.food && feature.details?.category) hit.category = feature.details.category;
  return hit;
}

/** The street a feature is on, or its own name when the feature is a street. */
function streetOf(feature: Feature): string {
  return feature.street || (feature.road ? feature.name : '');
}

/** Where a feature is, described by its street (or its town) rather than by a name. */
function located(feature: Feature): PlaceHit | null {
  const name = streetOf(feature) || feature.area;
  if (!name) return null;
  return {
    name: clip(name, PLACE_NAME_MAX),
    address: address(name, [feature.area, feature.state, feature.country]),
    ...feature.point,
    span: feature.span,
  };
}

/** Lowercase words without accents or apostrophes, so "McDonald's Café" is ["mcdonalds", "cafe"]. */
function words(value: string): string[] {
  const plain = typeof value.normalize === 'function' ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : value;
  return plain
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[\s!-/:-@[-`{-~]+/)
    .filter(Boolean);
}

/** Every searched word starts some word of the name, so a half-typed search still counts. */
function startsSome(word: string, candidates: string[]): boolean {
  return candidates.some((candidate) => candidate.startsWith(word));
}

/** A word that says what kind of place it is; the last one may still be half typed ("lanxang star rest"). */
function isGeneric(word: string, last: boolean): boolean {
  if (GENERIC.has(word)) return true;
  return last && word.length >= 3 && [...GENERIC].some((generic) => generic.startsWith(word));
}

/** The words of a name that tell it apart from others, or all of them when it's nothing but generic words. */
function telling(name: string): string[] {
  const all = words(name);
  const kept = all.filter((word) => !GENERIC.has(word));
  return kept.length ? kept : all;
}

/** Names of one place, as two maps spell it: "Lanxang Star" and "Lanxang Star Restaurant". */
function sameName(a: string, b: string): boolean {
  const [fewer, more] = [telling(a), telling(b)].sort((x, y) => x.length - y.length);
  return fewer.length > 0 && fewer.every((word) => more.includes(word));
}

type Candidate = { feature: Feature; hit: PlaceHit; order: number };
/** `full`: the name has every word typed. `partial`: it has the telling ones, maybe with the town in the address. */
type Fit = 'full' | 'partial' | 'none';

function candidates(features: Feature[], start: number): Candidate[] {
  return features.flatMap((feature, index) => {
    const hit = named(feature) ?? located(feature);
    return hit ? [{ feature, hit, order: start + index }] : [];
  });
}

function fit(search: string[], { feature, hit }: Candidate): Fit {
  if (!search.length) return 'full';
  const name = words(hit.name);
  if (search.every((word) => startsSome(word, name))) return 'full';
  const specific = search.filter((word, index) => !isGeneric(word, index === search.length - 1));
  // "cafe" or "restaurants" alone: any place to eat nearby will do.
  if (!specific.length) return feature.food ? 'partial' : 'none';
  const around = [...name, ...words(hit.address ?? '')];
  const inName = specific.some((word) => startsSome(word, name));
  return inName && specific.every((word) => startsSome(word, around)) ? 'partial' : 'none';
}

/**
 * Sorts results nearest first, weighing each by how likely it is to be what was meant: a place to eat
 * named like the search beats any other kind of place three times closer. States and countries go last.
 */
function reach({ feature, hit }: Candidate, match: Fit, near: Point): number {
  if (feature.region) return Number.POSITIVE_INFINITY;
  const kind =
    match === 'none' ? REACH.unmatched : feature.food ? REACH.food : feature.venue ? REACH.venue : REACH.other;
  return (distanceMeters(near, hit) + NEARBY_METERS) * kind * (match === 'partial' ? REACH.partial : 1);
}

export type PlaceSearch = {
  /** What was typed. Only results that match it are shown, unless none do. */
  query?: string;
  /** Where the person is (or is looking). When known, the closest results come first. */
  near?: Point | null;
  /** The iPhone's Apple Maps results for the same search, which know places OpenStreetMap is missing. */
  apple?: unknown;
};

/**
 * Turns a Photon (OpenStreetMap) search response, plus Apple Maps results on iPhone, into places a post can
 * store, best first. A place both maps know keeps OpenStreetMap's ref, so it is the same spot on Android.
 */
export function parsePlaces(body: unknown, { query = '', near = null, apple }: PlaceSearch = {}): PlaceHit[] {
  const search = words(query);
  const fromApple = candidates(readAppleFeatures(apple), 0);
  const fromOsm = candidates(readFeatures(body), fromApple.length).filter((theirs) => {
    const ours = fromApple.find(
      ({ feature, hit }) =>
        feature.venue &&
        theirs.feature.venue &&
        distanceMeters(hit, theirs.hit) <= MERGE_METERS &&
        sameName(hit.name, theirs.hit.name)
    );
    if (!ours) return true;
    if (theirs.hit.ref && !OSM_REF.test(ours.hit.ref ?? '')) ours.hit.ref = theirs.hit.ref;
    ours.feature.food ||= theirs.feature.food;
    ours.hit.category ??= theirs.hit.category;
    return false;
  });
  const fitted = [...fromApple, ...fromOsm].map((candidate) => ({ ...candidate, match: fit(search, candidate) }));
  const anyMatch = fitted.some(({ match }) => match !== 'none');
  const ranked = fitted
    .filter(({ match }) => !anyMatch || match !== 'none')
    .map((candidate) => ({ ...candidate, rank: near ? reach(candidate, candidate.match, near) : candidate.order }))
    // Infinity - Infinity is NaN, which falls through to the maps' own order.
    .sort((a, b) => a.rank - b.rank || a.order - b.order);
  const hits: PlaceHit[] = [];
  const seen = new Set<string>();
  for (const { feature, hit } of ranked) {
    const key = `${hit.name}|${hit.address ?? ''}`.toLowerCase();
    if (seen.has(key) || (feature.id && seen.has(feature.id))) continue;
    const name = hit.name.toLowerCase();
    if (hits.some((kept) => kept.name.toLowerCase() === name && distanceMeters(kept, hit) < SAME_SPOT_METERS)) continue;
    seen.add(key);
    if (feature.id) seen.add(feature.id);
    hits.push(hit);
  }
  return hits;
}

/** What a map knows about a place to eat beyond where it is, for its card on the explore map. */
export type SpotDetails = {
  /** Apple Maps' category ("cafe", "nightlife") or OpenStreetMap's amenity ("fast_food"). */
  category?: string;
  /** OpenStreetMap's cuisine tags ("pizza", "coffee_shop"), most specific first. */
  cuisines?: string[];
  phone?: string;
  /** Always http or https. */
  website?: string;
};

/** A place to eat on the explore map, which may not be rated (or even tracked) yet. */
export type Spot = PinnedPlace & { ref: string } & SpotDetails;

const PHONE_MAX = 32;
const WEBSITE_MAX = 300;

/** A phone number someone could dial: digits with the usual punctuation, no formatting marks. */
function phoneOf(value: unknown): string | undefined {
  const phone = text(value)
    .split(';')[0]
    .replace(/[^\d+()./ -]/g, '')
    .trim();
  const digits = phone.replace(/\D/g, '').length;
  return digits >= 5 && digits <= 17 && phone.length <= PHONE_MAX ? phone : undefined;
}

/** A website to open, as an http(s) link; maps often skip the scheme ("www.example.com"). */
function websiteOf(value: unknown): string | undefined {
  const site = text(value).split(';')[0].trim();
  if (!site || site.length > WEBSITE_MAX || /\s/.test(site)) return undefined;
  const url = /^https?:\/\//i.test(site) ? site : /^[a-z]+:/i.test(site) ? '' : `https://${site}`;
  return /^https?:\/\/[^/?#.]+\.[^/?#]+/i.test(url) ? url : undefined;
}

/** Only the details that are there, so a spot without any carries no empty fields. */
function spotDetails(raw: { category?: unknown; cuisines?: unknown; phone?: unknown; website?: unknown }): SpotDetails {
  const details: SpotDetails = {};
  const category = text(raw.category).toLowerCase();
  if (/^[a-z_]{2,30}$/.test(category)) details.category = category;
  const cuisines = text(raw.cuisines)
    .toLowerCase()
    .split(';')
    .map((tag) => tag.trim())
    .filter((tag) => /^[a-z][a-z _-]{1,30}$/.test(tag))
    .slice(0, 4);
  if (cuisines.length) details.cuisines = cuisines;
  const phone = phoneOf(raw.phone);
  if (phone) details.phone = phone;
  const website = websiteOf(raw.website);
  if (website) details.website = website;
  return details;
}

/** A `tel:` link for a spot's phone number. */
export function telLink(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** "joespizza.com" for "https://www.joespizza.com/menu". */
export function websiteHost(url: string): string {
  return url
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/[/?#].*$/, '')
    .toLowerCase();
}

/** Places to eat from the iPhone's Apple Maps area search. Only ones with a ref, so each can be rated. */
export function appleSpots(spots: unknown): Spot[] {
  const kept: Spot[] = [];
  for (const feature of readAppleFeatures(spots)) {
    const hit = feature.eatery ? named(feature) : null;
    if (!hit?.ref) continue;
    const { span: _span, ...spot } = hit;
    // Apple can list one storefront twice ("Artisan Chef Catering" and "Artisan Chef Catering Co.").
    if (kept.some((other) => distanceMeters(other, spot) <= TWIN_METERS && sameName(other.name, spot.name))) continue;
    kept.push({ ...spot, ref: hit.ref, ...feature.details });
  }
  return kept;
}

/** Overpass (OpenStreetMap) tags for places to eat, for asking which ones are inside a box. */
export const OVERPASS_FOOD =
  'nwr["amenity"~"^(restaurant|fast_food|cafe|bar|pub|food_court|ice_cream|biergarten)$"]["name"]';
const OVERPASS_TYPES: Record<string, string> = { node: 'N', way: 'W', relation: 'R' };

/** Places to eat from an Overpass response (`out center`), with OpenStreetMap refs like Photon's. */
export function overpassSpots(body: unknown): Spot[] {
  const elements = (body as { elements?: unknown } | null)?.elements;
  if (!Array.isArray(elements)) return [];
  const seen = new Set<string>();
  return elements.flatMap((item): Spot[] => {
    if (!item || typeof item !== 'object') return [];
    const element = item as {
      type?: unknown;
      id?: unknown;
      lat?: unknown;
      lon?: unknown;
      center?: { lat?: unknown; lon?: unknown };
      tags?: Record<string, unknown>;
    };
    const kind = typeof element.type === 'string' ? OVERPASS_TYPES[element.type] : undefined;
    const ref = `${kind ?? ''}${typeof element.id === 'number' && Number.isSafeInteger(element.id) ? element.id : ''}`;
    const at = element.type === 'node' ? element : element.center;
    const name = text(element.tags?.name);
    if (!name || !OSM_REF.test(ref) || seen.has(ref) || !isCoordinate(at?.lat, 90) || !isCoordinate(at?.lon, 180)) {
      return [];
    }
    seen.add(ref);
    const tags = element.tags ?? {};
    const road = text(tags['addr:street']);
    const number = text(tags['addr:housenumber']);
    return [
      {
        name: clip(name, PLACE_NAME_MAX),
        address: address(name, [road ? (number ? `${number} ${road}` : road) : '', text(tags['addr:city'])]),
        lat: at.lat,
        lng: at.lon,
        ref,
        ...spotDetails({
          category: tags.amenity,
          cuisines: tags.cuisine,
          phone: tags.phone ?? tags['contact:phone'],
          website: tags.website ?? tags['contact:website'],
        }),
      },
    ];
  });
}

/** Drops spots that are already among `places`, even when the two maps spell the name a little differently. */
export function untracked<T extends Spot>(spots: T[], places: { name: string; lat: number; lng: number }[]): T[] {
  return spots.filter(
    (spot) => !places.some((place) => distanceMeters(spot, place) <= MERGE_METERS && sameName(spot.name, place.name))
  );
}

type MapBox = { south: number; west: number; north: number; east: number };

/** "search this area" covers at most this wide a map, in degrees; any wider and the spots thin out to a few. */
export const SPOTS_MAX_WIDTH = 0.25;

/** The wider side of a map box in degrees of latitude, so a box measures the same at any latitude. */
export function boxWidth(box: MapBox): number {
  const lngSpan = box.east >= box.west ? box.east - box.west : box.east - box.west + 360;
  const lat = (box.north + box.south) / 2;
  return Math.max(box.north - box.south, lngSpan * Math.cos((lat * Math.PI) / 180));
}

/** Asks Overpass for the places to eat inside a box. A box across the antimeridian is asked in two halves. */
export function overpassQuery(box: MapBox, limit: number): string {
  const edges = (west: number, east: number) =>
    `${OVERPASS_FOOD}(${[box.south, west, box.north, east].map((n) => n.toFixed(5)).join(',')});`;
  const parts = box.east >= box.west ? edges(box.west, box.east) : edges(box.west, 180) + edges(-180, box.east);
  return `[out:json][timeout:15];(${parts});out center ${limit};`;
}

/** Nearest the middle of the box first, so a capped list keeps the spots people are looking at. */
export function byCenter<T extends Point>(spots: T[], box: MapBox): T[] {
  const lngSpan = box.east >= box.west ? box.east - box.west : box.east - box.west + 360;
  const center = { lat: (box.north + box.south) / 2, lng: box.west + lngSpan / 2 };
  if (center.lng > 180) center.lng -= 360;
  return spots
    .map((spot) => ({ spot, meters: distanceMeters(center, spot) }))
    .sort((a, b) => a.meters - b.meters)
    .map(({ spot }) => spot);
}

/** A map box reaching `meters` from a point in each direction. */
export function boxAround(point: Point, meters: number): MapBox {
  const lat = meters / 111_320;
  const lng = lat / Math.max(0.05, Math.cos((point.lat * Math.PI) / 180));
  return { south: point.lat - lat, north: point.lat + lat, west: point.lng - lng, east: point.lng + lng };
}

/** The nearest few spots to a point, closest first, leaving out any farther than `meters`. */
export function closestSpots<T extends Point>(spots: T[], point: Point, count: number, meters: number): T[] {
  return spots
    .map((spot) => ({ spot, away: distanceMeters(point, spot) }))
    .filter(({ away }) => away <= meters)
    .sort((a, b) => a.away - b.away)
    .slice(0, count)
    .map(({ spot }) => spot);
}

/** Places that sign road distances in miles. */
const MILE_REGIONS = new Set(['US', 'GB', 'LR', 'MM']);
const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;

/** Whether distances should read in miles, from a locale tag like "en-US". With no region, like the US. */
export function usesMiles(locale?: string): boolean {
  const region = /[-_]([A-Za-z]{2})(?=$|[-_])/.exec(locale ?? '')?.[1];
  return MILE_REGIONS.has((region ?? 'US').toUpperCase());
}

function amount(value: number): string {
  if (value < 9.95) return value.toFixed(1).replace(/\.0$/, '');
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "300 ft", "0.8 mi", "12 mi", "1,204 km". `spoken` spells out the unit for screen readers. */
export function formatDistance(meters: number, miles: boolean, spoken = false): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  const unit = (short: string, long: string) => (spoken ? long : short);
  if (miles) {
    const feet = meters * FEET_PER_METER;
    // Under a tenth of a mile; the cutoff keeps "550 ft" from rounding up past "0.1 mi".
    if (feet < 525) return `${Math.max(50, Math.round(feet / 50) * 50)} ${unit('ft', 'feet')}`;
    return `${amount(meters / METERS_PER_MILE)} ${unit('mi', 'miles')}`;
  }
  if (meters < 995) return `${Math.max(10, Math.round(meters / 10) * 10)} ${unit('m', 'meters')}`;
  return `${amount(meters / 1000)} ${unit('km', 'kilometers')}`;
}

export function distanceMeters(a: Point, b: Point): number {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLng = (b.lng - a.lng) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Describes a tapped point from a Photon reverse-geocoding response. A named venue within a few steps of the
 * tap wins and the pin snaps onto it. Otherwise the pin stays put and takes the nearest street as its label,
 * or the town when no street is known. Streets, regions and transit stops are never snapped to.
 */
export function placeAt(body: unknown, point: Point): PinnedPlace {
  const features = readFeatures(body);
  let spot: PlaceHit | null = null;
  let nearest = SNAP_METERS;
  for (const feature of features) {
    if (!feature.venue) continue;
    const meters = distanceMeters(point, feature.point);
    const hit = meters <= nearest ? named(feature) : null;
    if (hit) {
      spot = hit;
      nearest = meters;
    }
  }
  if (spot) {
    const { span: _span, ...place } = spot;
    return place;
  }
  const onStreet = features.find((feature) => streetOf(feature));
  const hit = (onStreet && located(onStreet)) ?? features.map(located).find(Boolean);
  return { name: hit?.name ?? UNNAMED_PIN, address: hit?.address ?? null, ...point };
}

export function isPinned(place: Place): place is PinnedPlace {
  return place.lat !== null && place.lng !== null;
}

/** The place a post was made at, or null. Older posts only carry a name. */
export function placeOfPost(post: {
  location_name: string | null;
  location_address?: string | null;
  location_lat?: number | null;
  location_lng?: number | null;
}): Place | null {
  if (!post.location_name) return null;
  const { location_lat: lat, location_lng: lng } = post;
  const pinned = typeof lat === 'number' && typeof lng === 'number';
  return {
    name: post.location_name,
    address: post.location_address ?? null,
    lat: pinned ? lat : null,
    lng: pinned ? lng : null,
  };
}

function encode(value: string) {
  return encodeURIComponent(value).replace(/[()]/g, (char) => (char === '(' ? '%28' : '%29'));
}

/**
 * Links that show a place in the phone's maps app, best first: Apple Maps on iPhone, the default maps app
 * on Android (a `geo:` link), with Google Maps in the browser as the fallback everywhere else.
 */
export function mapLinks(place: Place, os: string): string[] {
  const label = encode(place.name);
  const point = isPinned(place) ? `${place.lat.toFixed(6)},${place.lng.toFixed(6)}` : null;
  if (os === 'ios') {
    return [point ? `https://maps.apple.com/?ll=${point}&q=${label}` : `https://maps.apple.com/?q=${label}`];
  }
  const web = `https://www.google.com/maps/search/?api=1&query=${point ?? label}`;
  if (os === 'android') return [point ? `geo:${point}?q=${point}(${label})` : `geo:0,0?q=${label}`, web];
  return [web];
}

/**
 * Links that open a place's own page in a maps app, with its rating, photos and reviews, best first: Apple
 * Maps searches for the name right where the place is on iPhone; elsewhere Google Maps looks up the name
 * and address (Android opens these in the Google Maps app).
 */
export function reviewLinks(place: Place, os: string): string[] {
  const point = isPinned(place) ? `${place.lat.toFixed(6)},${place.lng.toFixed(6)}` : null;
  if (os === 'ios') {
    return [`https://maps.apple.com/?q=${encode(place.name)}${point ? `&sll=${point}&z=18` : ''}`];
  }
  const query = encode([place.name, place.address].filter(Boolean).join(', '));
  return [`https://www.google.com/maps/search/?api=1&query=${query}`];
}

const PHOTON_LANGUAGES = ['de', 'en', 'fr'];

/** Photon rejects languages it doesn't know, so only ask for ones it lists. */
export function photonLanguage(locale?: string): string {
  const language = /^[A-Za-z]{2}/.exec(locale ?? '')?.[0].toLowerCase() ?? '';
  return PHOTON_LANGUAGES.includes(language) ? language : 'en';
}
