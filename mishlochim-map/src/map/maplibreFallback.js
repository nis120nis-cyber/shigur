/* מצב חופשי: MapLibre עם צילום לוויין פתוח (אם הוגדר) ושכבת כבישים ושמות מ-OpenFreeMap. */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { CONFIG, ENV, MAP_STYLE } from '../config.js';
import { isEox, satelliteCredit } from './credits.js';

maplibregl.setWorkerUrl(workerUrl);
export const hasSatellite = () => !!ENV.satellite;

const widths = (a, b, c) => ['interpolate', ['exponential', 1.6], ['zoom'], 10, a, 15, b, 19, c];
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
const LINE = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
function buildStyle(layer, lang) {
  const sat = layer !== 'clean' && hasSatellite(), S = MAP_STYLE[sat ? 'hybrid' : 'clean'], round = { 'line-cap': 'round', 'line-join': 'round' };
  const label = lang === 'en' ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']] : ['coalesce', ['get', 'name:he'], ['get', 'name']];
  const road = (id, filter, w, color, edge, minzoom) => [
    { id: `${id}-edge`, type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom, filter: ['all', LINE, filter], layout: round, paint: { 'line-color': edge, 'line-width': widths(w[0] + 0.6, w[1] + 2.2, w[2] + 5), 'line-opacity': sat ? 0.6 : 1 } },
    { id, type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom, filter: ['all', LINE, filter], layout: round, paint: { 'line-color': color, 'line-width': widths(...w), 'line-opacity': S.opacity } },
  ];
  const minor = road('street', cls('minor'), [0.4, 3.4, 26], S.street, S.streetEdge, 12), mid = road('main', cls('secondary', 'tertiary'), [0.8, 6, 36], S.main, S.streetEdge, 9), high = road('highway', cls('motorway', 'trunk', 'primary'), [1.6, 9, 48], S.highway, S.highwayEdge, 6);
  const name = (id, filter, size, minzoom) => ({ id, type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom, filter: ['all', LINE, filter], layout: { 'symbol-placement': 'line', 'text-field': label, 'text-font': ['Noto Sans Bold'], 'text-size': size, 'text-max-angle': 32, 'symbol-spacing': 260, 'text-padding': 6 }, paint: { 'text-color': S.label, 'text-halo-color': S.halo, 'text-halo-width': sat ? 2 : 1.8 } });
  const place = (id, filter, size, minzoom, maxzoom) => ({ id, type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom, maxzoom, filter, layout: { 'text-field': label, 'text-font': ['Noto Sans Bold'], 'text-size': size, 'text-max-width': 8 }, paint: { 'text-color': S.label, 'text-halo-color': S.halo, 'text-halo-width': 1.8 } });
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
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': sat ? '#3B463C' : S.land } }, ...base,
      { id: 'path', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 15, filter: ['all', LINE, cls('path', 'pedestrian', 'service', 'track')], layout: round, paint: { 'line-color': S.street, 'line-width': widths(0.2, 1, 9), 'line-opacity': S.opacity * 0.7 } },
      minor[0], mid[0], high[0], minor[1], mid[1], high[1],
      name('street-name', cls('minor', 'service'), ['interpolate', ['linear'], ['zoom'], 14, 11, 18, 15], 14), name('main-name', cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), ['interpolate', ['linear'], ['zoom'], 12, 11.5, 18, 17], 12),
      place('hood', cls('suburb', 'neighbourhood', 'quarter', 'hamlet'), 13, 12.5, 15.5), place('town', cls('town', 'village'), ['interpolate', ['linear'], ['zoom'], 8, 11, 13, 16], 8, 15), place('city', cls('city'), ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 20], 5, 14),
    ],
  };
}

export async function createMapLibre(el, { center, zoom, layer, lang }) {
  const now = { layer, lang };
  const map = new maplibregl.Map({ container: el, style: buildStyle(layer, lang), center, zoom: zoom - 1, attributionControl: false, maxPitch: 62, maxZoom: 19.5, minZoom: 4, fadeDuration: 120, dragRotate: true, keyboard: false });
  map.on('error', e => console.warn('map', e.error?.message || e));
  const restyle = () => map.setStyle(buildStyle(now.layer, now.lang), { diff: false });
  await new Promise((ok, no) => { const t = setTimeout(() => (map.isStyleLoaded() ? ok() : no(new Error('map timeout'))), 20000); map.once('load', () => { clearTimeout(t); ok(); }); });
  return {
    kind: 'maplibre', canTilt: () => true, hasHybrid: hasSatellite(),
    setCamera: c => map.jumpTo({ center: c.center, zoom: c.zoom - 1, bearing: c.heading, pitch: c.tilt }),
    getCamera: () => { const c = map.getCenter(); return { center: [c.lng, c.lat], zoom: map.getZoom() + 1, heading: (map.getBearing() + 360) % 360, tilt: map.getPitch() }; },
    project: p => { const q = map.project(p); return [q.x, q.y]; },
    setLayer: l => { if (l !== now.layer) { now.layer = l; restyle(); } }, setLabels: l => { if (l !== now.lang) { now.lang = l; restyle(); } return true; },
    onDraw: fn => map.on('render', fn), onClick: fn => map.on('click', e => fn([e.lngLat.lng, e.lngLat.lat], [e.point.x, e.point.y])),
    resize: () => map.resize(), destroy: () => map.remove(),
  };
}
