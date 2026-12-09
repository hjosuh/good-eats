import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { MapFocus } from '@/components/PlaceMap.types';
import { MapWebView, type MapWebViewHandle, type WebMarker, type WebRegion } from '@/components/MapWebView';
import { leadScore } from '@/components/recs/kit';
import { useTheme } from '@/contexts/ThemeContext';
import { PIN, layoutPins, zoomOnto, type MapPin, type PinSpot, type Rect } from '@/lib/mapLabels';
import { boxAround, formatScore } from '@/lib/scores';
import { spotKind } from '@/lib/spotKind';
import { hasPill, type ExploreMapProps, type MapSpot } from './ExploreMap.types';

function regionOf({ lat, lng, span }: MapFocus): WebRegion {
  return { latitude: lat, longitude: lng, latitudeDelta: span, longitudeDelta: span };
}

function escape(text: string) {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function at(rect: Rect) {
  return `left:${rect.left}px;top:${rect.top}px;width:${rect.right - rect.left}px;height:${rect.bottom - rect.top}px`;
}

const LABEL_ALIGN = { below: 'center', above: 'center', right: 'flex-start', left: 'flex-end' } as const;

function pinHtml(pin: MapPin, place: MapSpot, active: boolean) {
  const { score } = leadScore(place);
  const more = pin.ids.length - 1;
  const great = score !== null && score >= 4;
  const body =
    pin.kind === 'pill'
      ? `<div class="wrap"><div class="pill${great ? ' great' : ''}${active ? ' on' : ''}">${
          score === null ? (place.want ? '♡' : '–') : escape(formatScore(score))
        }</div><div class="tail${great ? ' great' : ''}${active ? ' on' : ''}"></div></div>`
      : `<div class="badge${active ? ' on' : ''}">${spotKind(place).emoji}</div>`;
  return (
    `<div style="position:relative;width:${pin.width}px;height:${pin.height}px">` +
    `<div class="body" style="${at(pin.body)}">${body}</div>` +
    `<div class="row" style="${at(pin.label)};justify-content:${LABEL_ALIGN[pin.side]}">` +
    `<span class="name${active ? ' on' : ''}">${escape(pin.name)}</span>${more ? `<span class="more">&nbsp;+${more}</span>` : ''}` +
    `</div></div>`
  );
}

/**
 * Android's explore map: the same score pills and emoji badges as on iPhone, laid out by lib/mapLabels, drawn on an
 * OpenStreetMap map in a web view so it needs no Google Maps key.
 */
export function ExploreMap({
  places,
  focus,
  selected,
  onSelect,
  onCluster,
  onMove,
  showsUserLocation,
  bottomInset = 0,
  style,
}: ExploreMapProps) {
  const { colors: c, scheme } = useTheme();
  const map = useRef<MapWebViewHandle>(null);
  const first = useRef(focus);
  const start = useRef(regionOf(focus));
  const [region, setRegion] = useState<WebRegion>(start.current);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (focus !== first.current) map.current?.flyTo(regionOf(focus));
  }, [focus]);

  const spots = useMemo(
    () =>
      places.map((place): PinSpot => {
        const pill = hasPill(place);
        const { score } = leadScore(place);
        return {
          id: place.id,
          lat: place.lat,
          lng: place.lng,
          name: place.name,
          kind: pill ? 'pill' : 'badge',
          rank: pill ? 1 + (score ?? 0) : 0,
          z: pill ? (score !== null && score >= 4 ? 4 : 3) : 1,
        };
      }),
    [places]
  );
  const view = useMemo(() => ({ ...region, ...size }), [region, size]);
  const pins = useMemo(
    () => (size.width > 0 && size.height > 0 ? layoutPins(spots, view, selected) : []),
    [spots, view, selected, size]
  );
  const byId = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);

  useEffect(() => {
    const markers: WebMarker[] = [];
    for (const pin of pins) {
      const place = byId.get(pin.spot);
      if (!place) continue;
      const active = pin.spot === selected;
      const more = pin.ids.length - 1;
      markers.push({
        id: pin.id,
        lat: place.lat,
        lng: place.lng,
        anchor: pin.anchor,
        z: active ? 10 : pin.z,
        html: pinHtml(pin, place, active),
        label: more ? `${place.name} and ${more} more spots here` : place.name,
      });
    }
    map.current?.setMarkers(markers);
  }, [pins, byId, selected]);

  const live = useRef({ pins, view, byId, onSelect, onCluster, onMove });
  live.current = { pins, view, byId, onSelect, onCluster, onMove };

  const press = useCallback((id: string) => {
    const { pins, view, byId, onSelect, onCluster } = live.current;
    const pin = pins.find((p) => p.id === id);
    if (!pin) {
      if (!id.startsWith('group:')) onSelect(id);
      return;
    }
    if (pin.ids.length < 2) {
      onSelect(pin.spot);
      return;
    }
    if (onCluster) onCluster(pin.ids);
    else onSelect(pin.spot);
    const next = zoomOnto(
      pin.ids.flatMap((spotId) => byId.get(spotId) ?? []),
      view
    );
    if (next) map.current?.flyTo(next, 400);
  }, []);

  const moved = useCallback((next: WebRegion) => {
    setRegion(next);
    live.current.onMove(
      boxAround({ lat: next.latitude, lng: next.longitude }, next.latitudeDelta, next.longitudeDelta)
    );
  }, []);

  const css = useMemo(
    () => `
.body{position:absolute;display:flex;align-items:center;justify-content:center}
.row{position:absolute;display:flex;align-items:center;white-space:nowrap;overflow:hidden}
.name,.more{font:600 11px/${PIN.labelHeight}px sans-serif;color:${c.text};text-shadow:0 0 3px ${c.bg},0 0 3px ${c.bg};overflow:hidden;text-overflow:ellipsis}
.name.on{font-weight:700}.more{font-weight:700;color:${c.accent};flex-shrink:0}
.wrap{height:${PIN.pillHeight}px;display:flex;flex-direction:column;align-items:center;padding:2px 2px 0;box-sizing:border-box}
.pill{min-width:36px;height:24px;box-sizing:border-box;padding:0 7px;border-radius:12px;background:${c.surface};border:1px solid ${c.hairline};display:flex;align-items:center;justify-content:center;font:700 12px sans-serif;font-variant-numeric:tabular-nums;color:${c.text};box-shadow:0 1px 4px rgba(0,0,0,.14);position:relative;z-index:1}
.pill.great{background:${c.accent};border-color:${c.accent};color:${c.onAccent}}
.pill.on{background:${c.text};border-color:${c.text};color:${c.bg};transform:scale(1.12)}
.tail{width:8px;height:8px;margin-top:-5px;transform:rotate(45deg);background:${c.surface};border-right:1px solid ${c.hairline};border-bottom:1px solid ${c.hairline};box-sizing:border-box}
.tail.great{background:${c.accent};border-color:${c.accent}}.tail.on{background:${c.text};border-color:${c.text}}
.badge{width:${PIN.badge}px;height:${PIN.badge}px;border-radius:${PIN.badge / 2}px;background:${c.surface};border:1px solid ${c.hairline};box-sizing:border-box;display:flex;align-items:center;justify-content:center;font-size:12px;line-height:15px;box-shadow:0 1px 3px rgba(0,0,0,.14)}
.badge.on{border:2px solid ${c.text};transform:scale(1.15)}
`,
    [c]
  );

  return (
    <View
      style={style ?? { flex: 1 }}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
      }}
    >
      <MapWebView
        ref={map}
        initial={start.current}
        scheme={scheme}
        pinColor={c.accent}
        food="dots"
        css={css}
        bottomInset={bottomInset}
        showsUserLocation={showsUserLocation}
        onMove={moved}
        onMarker={press}
        onTap={() => onSelect(null)}
        style={{ flex: 1 }}
      />
    </View>
  );
}
