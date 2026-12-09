/** Pin sizes on the explore map, in points, shared by the pins and their layout so both agree. */
export const PIN = {
  /** A score pill: 2 of padding, a 24 tall pill, then its tail; its tip sits on the spot. */
  pillHeight: 29,
  pillHalfWidth: 20,
  /** How far above the tip the middle of the pill is. */
  pillMiddle: 15,
  /** A spot nobody rated yet: a round emoji badge centred on the spot, with room to grow when picked. */
  badge: 22,
  badgeBox: 26,
  labelGap: 1,
  labelHeight: 14,
  labelMaxWidth: 140,
};

export type PinKind = 'pill' | 'badge';
export type Side = 'below' | 'right' | 'left' | 'above';
export type Rect = { left: number; top: number; right: number; bottom: number };

export type PinSpot = {
  id: string;
  lat: number;
  lng: number;
  name: string;
  kind: PinKind;
  /** Higher goes first and wins the room, e.g. its score. */
  rank: number;
  /** Which pin draws on top where two touch. */
  z: number;
};

export type MapViewport = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
  /** Size of the map on screen, in points. */
  width: number;
  height: number;
};

/** A pin on the map: a spot and its name, or a spot that also stands for the crowded spots around it. */
export type MapPin = {
  /** The marker's id: the spot's own, or `group:` and the spot's when it stands for others too. */
  id: string;
  /** The spot drawn. */
  spot: string;
  /** Every spot the pin stands for, the drawn one first. */
  ids: string[];
  kind: PinKind;
  side: Side;
  /** The spot's name, lower case. */
  name: string;
  /** Where the spot is on screen. */
  x: number;
  y: number;
  z: number;
  /** Size of the pin's view, and where its body and name sit inside it. */
  width: number;
  height: number;
  body: Rect;
  label: Rect;
  /** Where the spot is in the view: Android takes a fraction of the view, iOS an offset of its centre. */
  anchor: { x: number; y: number };
  centerOffset: { x: number; y: number };
  /** Changes with the view's size: a pin on iPhone can only grow in place, so a new size mounts afresh. */
  key: string;
};

const SIDES: Side[] = ['below', 'right', 'left', 'above'];
const PAD = 2;
/** A spot with no room for its name joins the nearest pin this close, which then says "+1". */
const GROUP_REACH = 96;

/** DM Sans semibold advance widths per 1000 of the font size, for the characters from space to "~". */
const ADVANCES = [
  244, 291, 344, 841, 597, 868, 767, 186, 395, 395, 503, 571, 227, 565, 236, 417, 698, 348, 577, 599, 638, 618, 633,
  536, 625, 633, 239, 263, 571, 571, 571, 534, 1034, 696, 628, 732, 701, 578, 550, 772, 704, 261, 529, 633, 549, 873,
  718, 781, 604, 781, 620, 597, 587, 676, 695, 1003, 650, 618, 567, 358, 417, 358, 661, 706, 228, 574, 646, 596, 646,
  592, 362, 585, 605, 264, 265, 556, 254, 926, 604, 605, 646, 646, 397, 523, 421, 604, 554, 803, 549, 590, 481, 458,
  261, 458, 571,
];
const OTHER_ADVANCES: Record<string, number> = {
  '’': 186,
  '‘': 186,
  '“': 344,
  '”': 344,
  '–': 565,
  '—': 1000,
  '·': 236,
};

/** About how wide some text is in DM Sans semibold, in points. */
export function textWidth(text: string, size = 11) {
  let sum = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    sum += code >= 32 && code <= 126 ? ADVANCES[code - 32] : (OTHER_ADVANCES[ch] ?? 600);
  }
  return (sum * size) / 1000;
}

/** How wide a pin's name label is, with room for the halo around its letters. */
export function labelWidth(text: string) {
  return Math.min(PIN.labelMaxWidth, Math.max(16, Math.ceil(textWidth(text) + 6)));
}

function mercator(lat: number) {
  const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

/** Where a spot lands on the map, in points from its top left. */
export function project(view: MapViewport, lat: number, lng: number) {
  const top = mercator(view.latitude + view.latitudeDelta / 2);
  const bottom = mercator(view.latitude - view.latitudeDelta / 2);
  const left = view.longitude - view.longitudeDelta / 2;
  let east = lng - left;
  if (east < -180) east += 360;
  if (east > 180) east -= 360;
  return {
    x: (east / view.longitudeDelta) * view.width,
    y: ((top - mercator(lat)) / (top - bottom)) * view.height,
  };
}

/** A pin's body around its spot: a pill stands on it, a badge is centred on it. */
function bodyOf(kind: PinKind): Rect {
  if (kind === 'pill') return { left: -PIN.pillHalfWidth, top: -PIN.pillHeight, right: PIN.pillHalfWidth, bottom: 0 };
  const half = PIN.badgeBox / 2;
  return { left: -half, top: -half, right: half, bottom: half };
}

/** A name label beside a pin's body, on one side of it. */
function labelOf(kind: PinKind, side: Side, width: number): Rect {
  const body = bodyOf(kind);
  const { labelGap: gap, labelHeight: height } = PIN;
  const middle = kind === 'pill' ? -PIN.pillMiddle : 0;
  const centred = -Math.floor(width / 2);
  switch (side) {
    case 'below':
      return { left: centred, top: body.bottom + gap, right: centred + width, bottom: body.bottom + gap + height };
    case 'above':
      return { left: centred, top: body.top - gap - height, right: centred + width, bottom: body.top - gap };
    case 'right':
      return {
        left: body.right + gap,
        top: middle - height / 2,
        right: body.right + gap + width,
        bottom: middle + height / 2,
      };
    case 'left':
      return {
        left: body.left - gap - width,
        top: middle - height / 2,
        right: body.left - gap,
        bottom: middle + height / 2,
      };
  }
}

function shift(rect: Rect, x: number, y: number): Rect {
  return { left: rect.left + x, top: rect.top + y, right: rect.right + x, bottom: rect.bottom + y };
}

function overlaps(a: Rect, b: Rect) {
  return a.left < b.right + PAD && b.left < a.right + PAD && a.top < b.bottom + PAD && b.top < a.bottom + PAD;
}

function within(rect: Rect, view: MapViewport) {
  return rect.left >= 0 && rect.top >= 0 && rect.right <= view.width && rect.bottom <= view.height;
}

function gapTo(rect: Rect, x: number, y: number) {
  return Math.hypot(Math.max(rect.left - x, 0, x - rect.right), Math.max(rect.top - y, 0, y - rect.bottom));
}

type Draft = {
  spot: PinSpot;
  x: number;
  y: number;
  ids: string[];
  name: string;
  side: Side;
  width: number;
  /** Where its body and label are on screen. */
  body: Rect;
  label: Rect;
};

/**
 * Lays out every spot in and around view as a pin with its name, the way a maps app labels places: higher ranked
 * spots first, each name below its pin, else to the right, left or above, wherever it covers nothing and stays on
 * screen. A spot with no room on any side joins the nearest pin, which then says "+1" and opens up when tapped;
 * the selected spot always keeps its own pin. Spots far off screen are left out until the map moves to them.
 */
export function layoutPins(spots: PinSpot[], view: MapViewport, selected: string | null = null): MapPin[] {
  if (!(view.width > 0 && view.height > 0 && view.latitudeDelta > 0 && view.longitudeDelta > 0)) return [];
  const { width: w, height: h } = view;
  const near = spots
    .map((spot) => ({ spot, ...project(view, spot.lat, spot.lng) }))
    .filter(({ x, y }) => x >= -w / 2 && x <= w * 1.5 && y >= -h / 2 && y <= h * 1.5)
    .sort((a, b) => b.spot.rank - a.spot.rank || (a.spot.id < b.spot.id ? -1 : a.spot.id > b.spot.id ? 1 : 0));

  const drafts: Draft[] = [];
  const at = (kind: PinKind, side: Side, width: number, x: number, y: number) => ({
    body: shift(bodyOf(kind), x, y),
    label: shift(labelOf(kind, side, width), x, y),
  });
  const onScreen = (x: number, y: number) => x >= 0 && x <= w && y >= 0 && y <= h;
  const free = (spot: { body: Rect; label: Rect }, skip?: Draft) =>
    drafts.every(
      (d) =>
        d === skip ||
        (!overlaps(spot.body, d.body) &&
          !overlaps(spot.body, d.label) &&
          !overlaps(spot.label, d.body) &&
          !overlaps(spot.label, d.label))
    );

  for (const { spot, x, y } of near) {
    const name = spot.name.trim().toLowerCase();
    const width = labelWidth(name);
    const shown = onScreen(x, y);
    const side = SIDES.find((s) => {
      const rects = at(spot.kind, s, width, x, y);
      return (!shown || within(rects.label, view)) && free(rects);
    });
    if (side) {
      drafts.push({ spot, x, y, ids: [spot.id], name, side, width, ...at(spot.kind, side, width, x, y) });
      continue;
    }
    if (spot.id !== selected) {
      let host: Draft | null = null;
      let best = GROUP_REACH;
      for (const d of drafts) {
        const gap = Math.hypot(d.x - x, d.y - y);
        if (gap <= best) [host, best] = [d, gap];
      }
      if (host) {
        host.ids.push(spot.id);
        continue;
      }
    }
    const fallback = SIDES.find((s) => !shown || within(at(spot.kind, s, width, x, y).label, view)) ?? 'below';
    drafts.push({
      spot,
      x,
      y,
      ids: [spot.id],
      name,
      side: fallback,
      width,
      ...at(spot.kind, fallback, width, x, y),
    });
  }

  // A pin standing for others says how many ("+2"), so its label grows; find it room again if it can.
  for (const d of drafts) {
    if (d.ids.length < 2) continue;
    const width = labelWidth(`${d.name} +${d.ids.length - 1}`);
    const shown = onScreen(d.x, d.y);
    const side =
      [d.side, ...SIDES.filter((s) => s !== d.side)].find((s) => {
        const rects = at(d.spot.kind, s, width, d.x, d.y);
        return (!shown || within(rects.label, view)) && free(rects, d);
      }) ?? d.side;
    Object.assign(d, { side, width, ...at(d.spot.kind, side, width, d.x, d.y) });
  }

  return drafts.map((d) => {
    const { kind } = d.spot;
    const body = bodyOf(kind);
    const label = labelOf(kind, d.side, d.width);
    const left = Math.min(body.left, label.left);
    const top = Math.min(body.top, label.top);
    const width = Math.max(body.right, label.right) - left;
    const height = Math.max(body.bottom, label.bottom) - top;
    const id = d.ids.length > 1 ? `group:${d.spot.id}` : d.spot.id;
    return {
      id,
      spot: d.spot.id,
      ids: d.ids,
      kind,
      side: d.side,
      name: d.name,
      x: d.x,
      y: d.y,
      z: d.spot.id === selected ? 10 : d.spot.z,
      width,
      height,
      body: shift(body, -left, -top),
      label: shift(label, -left, -top),
      anchor: { x: -left / width, y: -top / height },
      centerOffset: { x: width / 2 + left, y: height / 2 + top },
      key: `${id}:${kind}:${d.side}:${width}x${height}`,
    };
  });
}

/**
 * The pin under a tap at `x`, `y` on screen, if any: the nearest within `slop` points of its body or name, and the
 * one drawn on top where two touch. The map hands every tap to this, since iOS doesn't always tell a pin it was hit.
 */
export function hitTest(pins: MapPin[], x: number, y: number, slop = 8): MapPin | null {
  let hit: MapPin | null = null;
  let best = Infinity;
  for (const pin of pins) {
    const left = pin.x - pin.anchor.x * pin.width;
    const top = pin.y - pin.anchor.y * pin.height;
    const gap = Math.min(gapTo(shift(pin.body, left, top), x, y), gapTo(shift(pin.label, left, top), x, y));
    if (gap > slop) continue;
    if (gap < best - 0.5 || (gap <= best + 0.5 && hit && pin.z > hit.z)) [hit, best] = [pin, Math.min(gap, best)];
  }
  return hit;
}

/**
 * Where to zoom so the spots of a group spread apart, with them about a third of the way across the map; null
 * when that is hardly any closer, as for spots in the same building.
 */
export function zoomOnto(points: { lat: number; lng: number }[], view: MapViewport, minSpan = 0.0015) {
  if (!points.length || !(view.latitudeDelta > 0 && view.longitudeDelta > 0)) return null;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
  const scale = Math.max((north - south) / view.latitudeDelta, (east - west) / view.longitudeDelta) * 3;
  const latitudeDelta = Math.max(minSpan, view.latitudeDelta * scale);
  if (latitudeDelta >= view.latitudeDelta * 0.8) return null;
  return {
    latitude: (north + south) / 2,
    longitude: (east + west) / 2,
    latitudeDelta,
    longitudeDelta: (view.longitudeDelta * latitudeDelta) / view.latitudeDelta,
  };
}
