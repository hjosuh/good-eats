import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { Point } from '@/lib/places';

// Android's in-app map: MapLibre drawing OpenFreeMap's OpenStreetMap tiles in a web view, so it needs no Google
// Maps key or billing account. iPhone keeps Apple Maps through react-native-maps.
const MAPLIBRE = 'https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl';
const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export type WebRegion = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

/** A pin drawn as HTML, already laid out by the caller (see lib/mapLabels). */
export type WebMarker = {
  id: string;
  lat: number;
  lng: number;
  /** Fraction of the marker's box that sits on the spot. */
  anchor: { x: number; y: number };
  z: number;
  html: string;
  label?: string;
};

/** A weighted point for the heat layer; `w` runs from 0 to 1. Tapping its dot, close in, reports `id` as a marker. */
export type HeatPoint = { id: string; lat: number; lng: number; w: number };

export type MapWebViewHandle = {
  flyTo: (region: WebRegion, duration?: number) => void;
  setMarkers: (markers: WebMarker[]) => void;
  setPin: (pin: Point | null, draggable: boolean) => void;
  setHeat: (points: HeatPoint[]) => void;
};

type Props = {
  initial: WebRegion;
  scheme: 'light' | 'dark';
  /** Pins can't be panned, zoomed or tapped, and touches fall through to whatever is behind the map. */
  still?: boolean;
  pinColor: string;
  /** Places to eat on the base map: named dots (tapping one snaps to it), bare dots, or none. */
  food?: 'named' | 'dots';
  /** Extra CSS for the markers. */
  css?: string;
  bottomInset?: number;
  showsUserLocation?: boolean;
  onReady?: () => void;
  /** The whole region the map shows, corner to corner, after each pan or zoom. */
  onMove?: (region: WebRegion) => void;
  onTap?: (point: Point) => void;
  onPinDragEnd?: (point: Point) => void;
  onMarker?: (id: string) => void;
  style?: StyleProp<ViewStyle>;
};

function boundsOf(r: WebRegion) {
  return [
    [r.longitude - r.longitudeDelta / 2, Math.max(-85, r.latitude - r.latitudeDelta / 2)],
    [r.longitude + r.longitudeDelta / 2, Math.min(85, r.latitude + r.latitudeDelta / 2)],
  ];
}

// OpenMapTiles' classes for places to eat and drink.
const FOOD = ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream', 'bakery'];

function page(
  props: Pick<Props, 'initial' | 'scheme' | 'still' | 'pinColor' | 'food' | 'css' | 'bottomInset' | 'showsUserLocation'>
) {
  const config = {
    style: STYLES[props.scheme],
    bounds: boundsOf(props.initial),
    still: !!props.still,
    pinColor: props.pinColor,
    user: !!props.showsUserLocation,
    food: props.food ?? null,
    foodClasses: FOOD,
    dot: '#E8743B',
    ink: props.scheme === 'dark' ? '#E6E9E7' : '#3A3F3C',
    halo: props.scheme === 'dark' ? '#101814' : '#FFFFFF',
  };
  const bg = props.scheme === 'dark' ? '#101814' : '#eef0ec';
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${MAPLIBRE}.css">
<style>
html,body,#map{margin:0;padding:0;width:100%;height:100%;background:${bg};overflow:hidden}
body{font-family:sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right{margin-bottom:${Math.round(props.bottomInset ?? 0)}px}
.ge-pin{position:absolute;left:0;top:0;cursor:pointer}
.ge-me{width:14px;height:14px;border-radius:7px;background:#2f80ed;border:2px solid #fff;box-shadow:0 0 0 6px rgba(47,128,237,.2)}
${props.css ?? ''}
</style>
<script src="${MAPLIBRE}.js"></script>
</head><body><div id="map"></div><script>
(function(){
var C=${JSON.stringify(config)};
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
if(!window.maplibregl){send({type:'error',message:'map library did not load'});return;}
var map=new maplibregl.Map({container:'map',style:C.style,bounds:C.bounds,interactive:!C.still,attributionControl:{compact:true},dragRotate:false,pitchWithRotate:false,touchPitch:false,fadeDuration:0});
if(!C.still&&map.touchZoomRotate)map.touchZoomRotate.disableRotation();
var markers={},pin=null,markerAt=0;
function region(){var b=map.getBounds(),n=b.getNorth(),s=b.getSouth(),w=b.getWest(),e=b.getEast();return{latitude:(n+s)/2,longitude:(w+e)/2,latitudeDelta:n-s,longitudeDelta:e-w};}
function addFood(){
  if(!C.food||!map.getSource('openmaptiles'))return;
  // The light style draws every kind of place from close in and the dark style none, so food gets its own layers.
  map.getStyle().layers.forEach(function(l){if(l['source-layer']==='poi'&&l.id.indexOf('poi_r')===0)map.setLayoutProperty(l.id,'visibility','none');});
  var food=['match',['get','class'],C.foodClasses,true,false];
  map.addLayer({id:'ge-food-dot',type:'circle',source:'openmaptiles','source-layer':'poi',minzoom:14,filter:food,paint:{'circle-color':C.dot,'circle-radius':['interpolate',['linear'],['zoom'],14,3,17,5.5],'circle-stroke-color':C.halo,'circle-stroke-width':1.5}});
  if(C.food==='named')map.addLayer({id:'ge-food-name',type:'symbol',source:'openmaptiles','source-layer':'poi',minzoom:15.5,filter:food,layout:{'text-field':['coalesce',['get','name:latin'],['get','name']],'text-font':['Noto Sans Regular'],'text-size':11,'text-anchor':'top','text-offset':[0,0.6],'text-max-width':8,'text-optional':true},paint:{'text-color':C.ink,'text-halo-color':C.halo,'text-halo-width':1.4}});
}
function foodAt(pt){
  if(!C.food||!map.getLayer('ge-food-dot'))return null;
  var f=map.queryRenderedFeatures([[pt.x-14,pt.y-14],[pt.x+14,pt.y+14]],{layers:['ge-food-dot']});
  var best=null,bd=1e9;
  f.forEach(function(x){var c=x.geometry.coordinates,p=map.project(c),d=(p.x-pt.x)*(p.x-pt.x)+(p.y-pt.y)*(p.y-pt.y);if(d<bd){bd=d;best=c;}});
  return best;
}
map.on('load',function(){try{addFood();}catch(e){send({type:'error',message:'food layer: '+e.message});}send({type:'ready',region:region()});});
map.on('moveend',function(){send({type:'move',region:region()});});
map.on('error',function(e){send({type:'error',message:String(e&&e.error&&e.error.message||e)});});
if(!C.still){
  map.on('click',function(e){if(Date.now()-markerAt<350)return;var hit=C.food==='named'?foodAt(e.point):null;send(hit?{type:'tap',lat:hit[1],lng:hit[0]}:{type:'tap',lat:e.lngLat.lat,lng:e.lngLat.lng});});
  map.on('contextmenu',function(e){send({type:'tap',lat:e.lngLat.lat,lng:e.lngLat.lng});});
}
function setMarkers(list){
  var keep={};
  list.forEach(function(m){
    keep[m.id]=1;var old=markers[m.id];
    if(old&&old.html===m.html){old.marker.setLngLat([m.lng,m.lat]);old.el.style.zIndex=m.z;return;}
    if(old)old.marker.remove();
    var el=document.createElement('div');el.className='ge-pin';el.innerHTML=m.html;el.style.zIndex=m.z;
    if(m.label)el.setAttribute('aria-label',m.label);
    var w=el.firstElementChild?parseFloat(el.firstElementChild.style.width)||0:0,h=el.firstElementChild?parseFloat(el.firstElementChild.style.height)||0:0;
    el.addEventListener('click',function(ev){ev.stopPropagation();markerAt=Date.now();send({type:'marker',id:m.id});});
    var marker=new maplibregl.Marker({element:el,anchor:'top-left',offset:[-m.anchor.x*w,-m.anchor.y*h]}).setLngLat([m.lng,m.lat]).addTo(map);
    markers[m.id]={marker:marker,el:el,html:m.html};
  });
  Object.keys(markers).forEach(function(id){if(!keep[id]){markers[id].marker.remove();delete markers[id];}});
}
function setPin(p,draggable){
  if(!p){if(pin){pin.remove();pin=null;}return;}
  if(!pin){
    pin=new maplibregl.Marker({color:C.pinColor,draggable:draggable}).setLngLat([p.lng,p.lat]).addTo(map);
    pin.on('dragend',function(){var l=pin.getLngLat();send({type:'drag',lat:l.lat,lng:l.lng});});
  }else{pin.setLngLat([p.lng,p.lat]);pin.setDraggable(draggable);}
}
if(C.user&&navigator.geolocation){
  var me=null,dot=document.createElement('div');dot.className='ge-me';
  navigator.geolocation.watchPosition(function(pos){var at=[pos.coords.longitude,pos.coords.latitude];if(!me)me=new maplibregl.Marker({element:dot}).setLngLat(at).addTo(map);else me.setLngLat(at);},function(){},{enableHighAccuracy:false,maximumAge:30000});
}
function setHeat(points){
  var data={type:'FeatureCollection',features:points.map(function(p){return{type:'Feature',properties:{id:p.id,w:p.w},geometry:{type:'Point',coordinates:[p.lng,p.lat]}};})};
  var src=map.getSource('ge-heat');
  if(src){src.setData(data);return;}
  map.addSource('ge-heat',{type:'geojson',data:data});
  // Warm glow where you eat most; it fades into dots you can tap once you're close enough to see streets.
  map.addLayer({id:'ge-heat',type:'heatmap',source:'ge-heat',maxzoom:17,paint:{
    'heatmap-weight':['interpolate',['linear'],['get','w'],0,0.2,1,1],
    'heatmap-intensity':['interpolate',['linear'],['zoom'],0,0.8,10,1.4,15,2.4],
    'heatmap-radius':['interpolate',['linear'],['zoom'],0,6,6,14,10,22,13,34,16,56],
    'heatmap-color':['interpolate',['linear'],['heatmap-density'],0,'rgba(255,196,87,0)',0.15,'rgba(255,205,104,0.5)',0.35,'rgba(250,166,72,0.7)',0.6,'rgba(232,116,59,0.82)',0.85,'rgba(214,72,52,0.9)',1,'rgba(176,32,48,0.95)'],
    'heatmap-opacity':['interpolate',['linear'],['zoom'],12,0.95,16,0.45]
  }});
  map.addLayer({id:'ge-spot',type:'circle',source:'ge-heat',minzoom:11.5,paint:{
    'circle-color':C.dot,
    'circle-radius':['interpolate',['linear'],['get','w'],0,5,1,11],
    'circle-stroke-color':C.halo,'circle-stroke-width':2,
    'circle-opacity':['interpolate',['linear'],['zoom'],11.5,0,13,1],
    'circle-stroke-opacity':['interpolate',['linear'],['zoom'],11.5,0,13,1]
  }});
  map.on('click','ge-spot',function(e){var f=e.features&&e.features[0];if(!f)return;markerAt=Date.now();send({type:'marker',id:String(f.properties.id)});});
  map.on('mouseenter','ge-spot',function(){map.getCanvas().style.cursor='pointer';});
  map.on('mouseleave','ge-spot',function(){map.getCanvas().style.cursor='';});
}
window.__ge=function(m){
  if(m.type==='heat'){setHeat(m.points);return;}
  if(m.type==='fly'){map.fitBounds(m.bounds,{duration:m.duration,padding:0});}
  else if(m.type==='markers'){setMarkers(m.markers);}
  else if(m.type==='pin'){setPin(m.pin,m.draggable);}
};
})();
</script></body></html>`;
}

export const MapWebView = forwardRef<MapWebViewHandle, Props>(function MapWebView(
  { initial, scheme, still, pinColor, food, css, bottomInset, showsUserLocation, onReady, onMove, onTap, onPinDragEnd, onMarker, style },
  ref
) {
  const web = useRef<WebView<object>>(null);
  const ready = useRef(false);
  const queue = useRef<object[]>([]);

  // The page is built once per look; later changes go through messages so the map keeps its camera.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => page({ initial, scheme, still, pinColor, food, css, bottomInset, showsUserLocation }), [scheme, still, showsUserLocation, food]);

  const post = useCallback((message: object) => {
    if (!ready.current) {
      queue.current.push(message);
      return;
    }
    web.current?.injectJavaScript(`window.__ge&&window.__ge(${JSON.stringify(message)});true;`);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (region, duration = 450) => post({ type: 'fly', bounds: boundsOf(region), duration }),
      setMarkers: (markers) => post({ type: 'markers', markers }),
      setPin: (pin, draggable) => post({ type: 'pin', pin, draggable }),
      setHeat: (points) => post({ type: 'heat', points }),
    }),
    [post]
  );

  const handlers = useRef({ onReady, onMove, onTap, onPinDragEnd, onMarker });
  handlers.current = { onReady, onMove, onTap, onPinDragEnd, onMarker };

  const receive = useCallback(
    (event: WebViewMessageEvent) => {
      let message: { type: string; region?: WebRegion; lat?: number; lng?: number; id?: string; message?: string };
      try {
        message = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      const h = handlers.current;
      if (message.type === 'ready') {
        ready.current = true;
        const pending = queue.current;
        queue.current = [];
        pending.forEach(post);
        h.onReady?.();
        if (message.region) h.onMove?.(message.region);
      } else if (message.type === 'move' && message.region) h.onMove?.(message.region);
      else if (message.type === 'tap' && message.lat != null && message.lng != null) h.onTap?.({ lat: message.lat, lng: message.lng });
      else if (message.type === 'drag' && message.lat != null && message.lng != null)
        h.onPinDragEnd?.({ lat: message.lat, lng: message.lng });
      else if (message.type === 'marker' && message.id) h.onMarker?.(message.id);
      else if (message.type === 'error') console.warn('Map error:', message.message);
    },
    [post]
  );

  return (
    <View style={style ?? { flex: 1 }} pointerEvents={still ? 'none' : 'auto'}>
      <WebView<object>
        ref={web}
        source={{ html, baseUrl: 'https://good-eats.app/' }}
        originWhitelist={['*']}
        onMessage={receive}
        onLoadStart={() => {
          ready.current = false;
        }}
        javaScriptEnabled
        geolocationEnabled={!!showsUserLocation}
        nestedScrollEnabled
        overScrollMode="never"
        scrollEnabled={false}
        setBuiltInZoomControls={false}
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        style={StyleSheet.absoluteFill}
        containerStyle={StyleSheet.absoluteFill}
      />
    </View>
  );
});
