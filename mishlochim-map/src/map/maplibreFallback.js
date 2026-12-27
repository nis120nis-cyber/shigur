/* מצב חופשי: MapLibre עם צילום לוויין פתוח (אם הוגדר) ושכבת כבישים ושמות מ-OpenFreeMap. */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { CONFIG, ENV, MAP_STYLE } from '../config.js';
import { createRiderLayer } from './rider3d.js';
import { view } from './mapController.js';
import { isEox, satelliteCredit } from './credits.js';

maplibregl.setWorkerUrl(workerUrl);
export const hasSatellite = () => !!ENV.satellite;

const widths = (a, b, c) => ['interpolate', ['exponential', 1.6], ['zoom'], 10, a, 15, b, 19, c];
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
const LINE = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const H = ['to-number', ['coalesce', ['get', 'render_height'], 8], 8];
function buildStyle(layer, lang, abroad) {
  const sat = layer !== 'clean' && hasSatellite(), S = MAP_STYLE[sat ? 'hybrid' : 'clean'], round = { 'line-cap': 'round', 'line-join': 'round' };
  const label = lang === 'en' ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']] : ['coalesce', ['get', 'name:he'], ...(abroad ? [['get', 'name:latin']] : []), ['get', 'name']], area = lang === 'en' ? label : ['coalesce', ['get', 'name:he'], ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
  const road = (id, filter, w, color, edge, minzoom) => [
    { id: `${id}-edge`, type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom, filter: ['all', LINE, filter], layout: round, paint: { 'line-color': edge, 'line-width': widths(w[0] + 0.6, w[1] + 2.2, w[2] + 5), 'line-opacity': sat ? 0.6 : 1 } },
    { id, type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom, filter: ['all', LINE, filter], layout: round, paint: { 'line-color': color, 'line-width': widths(...w), 'line-opacity': S.opacity } },
  ];
  const minor = road('street', cls('minor'), [0.4, 3.4, 26], S.street, S.streetEdge, 12), mid = road('main', cls('secondary', 'tertiary'), [0.8, 6, 36], S.main, S.streetEdge, 9), high = road('highway', cls('motorway', 'trunk', 'primary'), [1.6, 9, 48], S.highway, S.highwayEdge, 6);
  const name = (id, filter, size, minzoom) => ({ id, type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom, filter: ['all', LINE, filter], layout: { 'symbol-placement': 'line', 'text-field': label, 'text-font': ['Noto Sans Bold'], 'text-size': size, 'text-max-angle': 32, 'symbol-spacing': 260, 'text-padding': 6 }, paint: { 'text-color': S.label, 'text-halo-color': S.halo, 'text-halo-width': sat ? 2 : 1.8 } });
  const place = (id, filter, size, minzoom, maxzoom) => ({ id, type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom, maxzoom, filter, layout: { 'text-field': area, 'text-font': ['Noto Sans Bold'], 'text-size': size, 'text-max-width': 8 }, paint: { 'text-color': S.label, 'text-halo-color': S.halo, 'text-halo-width': 1.8 } });
  const fill = (id, sl, color, extra = {}) => ({ id, type: 'fill', source: 'osm', 'source-layer': sl, paint: { 'fill-color': color }, ...extra });
  const base = sat ? [{ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-saturation': 0.08, 'raster-contrast': 0.06 } }] : [
    fill('green', 'landcover', S.green, { filter: cls('wood', 'grass') }), fill('park', 'park', S.green), fill('water', 'water', S.water), fill('building', 'building', S.building, { minzoom: 15 }),
  ];
  return {
    version: 8, glyphs: CONFIG.GLYPHS,
    sources: {
      osm: { type: 'vector', url: CONFIG.OPENFREEMAP },
      ...(sat ? { sat: { type: 'raster', tiles: [ENV.satellite], tileSize: 256, maxzoom: ENV.satelliteMaxZoom || (isEox() ? 15 : 19), attribution: satelliteCredit() } } : {}),
    },
    light: { anchor: 'viewport', color: '#FFFFFF', intensity: 0.2, position: [1.3, 215, 32] },
    sky: { 'sky-color': '#6FB9E8', 'horizon-color': '#DCEFF8', 'fog-color': '#DCEFF8', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75, 'atmosphere-blend': 0 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': sat ? '#3B463C' : S.land } }, ...base,
      { id: 'border', type: 'line', source: 'osm', 'source-layer': 'boundary', maxzoom: 14, filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': sat ? '#FFFFFF' : '#A7B0B9', 'line-width': 1.2, 'line-opacity': 0.8 } },
      { id: 'path', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 15, filter: ['all', LINE, cls('path', 'pedestrian', 'service', 'track')], layout: round, paint: { 'line-color': S.street, 'line-width': widths(0.2, 1, 9), 'line-opacity': S.opacity * 0.7 } },
      minor[0], mid[0], high[0], minor[1], mid[1], high[1],
      { id: 'buildings', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building', minzoom: 14, layout: { visibility: view.chase ? 'visible' : 'none' }, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], H, 3, '#FBF6EE', 18, '#EDE6DA', 60, '#DCE5EC'], 'fill-extrusion-height': ['max', H, 3], 'fill-extrusion-base': ['to-number', ['coalesce', ['get', 'render_min_height'], 0], 0], 'fill-extrusion-opacity': 0.95, 'fill-extrusion-vertical-gradient': true } }, // גבהים אמיתיים מהמפה
      name('street-name', cls('minor', 'service'), ['interpolate', ['linear'], ['zoom'], 14, 11, 18, 15], 14), name('main-name', cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), ['interpolate', ['linear'], ['zoom'], 12, 11.5, 18, 17], 12),
      place('hood', cls('suburb', 'neighbourhood', 'quarter', 'hamlet'), 13, 12.5, 15.5), place('town', cls('town', 'village'), ['interpolate', ['linear'], ['zoom'], 8, 11, 13, 16], 8, 15), place('country', cls('country'), ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 17], 1, 7), place('metro', ['all', cls('city'), ['<=', ['get', 'rank'], 4]], 12, 3, 5), place('city', cls('city'), ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 20], 5, 14),
    ],
  };
}

export async function createMapLibre(el, { center, zoom, layer, lang }) {
  const now = { layer, lang, abroad: false };
  const map = new maplibregl.Map({ container: el, style: buildStyle(layer, lang), center, zoom: zoom - 1, attributionControl: false, maxPitch: 75, maxZoom: 21.5, canvasContextAttributes: { antialias: true }, minZoom: 1, fadeDuration: 120, dragRotate: true, keyboard: false });
  map.setCenterClampedToGround(false); // המצלמה עולה עם הרחפן
  map.on('error', e => console.warn('map', e.error?.message || e));
  const restyle = () => map.setStyle(buildStyle(now.layer, now.lang, now.abroad), { diff: false });
  await new Promise((ok, no) => { const t = setTimeout(() => (map.isStyleLoaded() ? ok() : no(new Error('map timeout'))), 20000); map.once('load', () => { clearTimeout(t); ok(); }); });
  const rider = () => { if (!map.getLayer('rider-3d')) map.addLayer(createRiderLayer(maplibregl, map)); }; rider(); map.on('style.load', rider);
  return {
    kind: 'maplibre', chase: on => map.getLayer('buildings') && map.setLayoutProperty('buildings', 'visibility', on ? 'visible' : 'none'), repaint: () => map.triggerRepaint(), setFov: f => map.setVerticalFieldOfView(f), canTilt: () => true, hasHybrid: hasSatellite(),
    setCamera: c => map.jumpTo({ center: c.center, zoom: c.zoom - 1, bearing: c.heading, pitch: c.tilt, elevation: c.rise || 0 }),
    getCamera: () => { const c = map.getCenter(); return { center: [c.lng, c.lat], zoom: map.getZoom() + 1, heading: (map.getBearing() + 360) % 360, tilt: map.getPitch() }; },
    project: p => { const q = map.project(p); return [q.x, q.y]; },
    setLayer: l => { if (l !== now.layer) { now.layer = l; restyle(); } }, setLabels: l => { if (l !== now.lang) { now.lang = l; restyle(); } return true; },
    setAbroad: a => { if (a !== now.abroad) { now.abroad = a; restyle(); } },
    onDraw: fn => map.on('render', fn), onClick: fn => map.on('click', e => fn([e.lngLat.wrap().lng, e.lngLat.lat], [e.point.x, e.point.y])),
    resize: () => map.resize(), destroy: () => map.remove(),
  };
}
