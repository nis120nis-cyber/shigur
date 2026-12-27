import { Viewer, Ion, Cartesian3, Math as CMath, Rectangle, SkyAtmosphere, createGooglePhotorealistic3DTileset } from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { CONFIG, QUALITY } from '../config.js';
import { $ } from '../util.js';
import { store } from '../geo/cache.js';

export const isPhone = () => matchMedia('(pointer: coarse)').matches || innerWidth < 820;
export const quality = { key: store.get('quality', null) || (isPhone() ? 'low' : 'mid') };
if (!QUALITY[quality.key]) quality.key = 'mid';
export const Q = () => QUALITY[quality.key];

export function createViewer() {
  Ion.defaultAccessToken = ''; // בלי אסימון ברירת המחדל של Cesium: משתמשים רק במפתח של השחקן
  const viewer = new Viewer('scene', {
    globe: false, baseLayer: false, // כדור הארץ של Cesium כבוי: Google מספקת את הקרקע, וכך אין הבהוב והורדה כפולה
    skyAtmosphere: new SkyAtmosphere(),
    animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
    navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false, projectionPicker: false,
    scene3DOnly: true, useDefaultRenderLoop: false, msaaSamples: 1, creditContainer: $('credits'), creditViewport: $('creditBox'),
    contextOptions: { webgl: { powerPreference: 'high-performance', alpha: false } },
  });
  const s = viewer.scene;
  s.skyAtmosphere.show = true;
  s.fog.enabled = true; s.fog.density = 2e-4;
  s.postProcessStages.fxaa.enabled = true;
  s.screenSpaceCameraController.minimumZoomDistance = 40;
  s.screenSpaceCameraController.maximumZoomDistance = 3e6;
  s.camera.percentageChanged = 0.05;
  frameIsrael(viewer);
  return viewer;
}
export function frameIsrael(viewer) {
  const [w, so, e, n] = CONFIG.BBOX, narrow = innerWidth < 820;
  // בטלפון לוח החיפוש תופס את החצי התחתון, לכן מרחיבים דרומה
  viewer.camera.setView({ destination: Rectangle.fromDegrees(narrow ? w : w - 0.2, narrow ? so - 3.6 : so, narrow ? e : e + 1.8, n) });
}
export function setFov(viewer, deg) {
  const f = viewer.camera.frustum, a = viewer.canvas.clientWidth / viewer.canvas.clientHeight;
  // fov של Cesium הוא של הציר הארוך. שומרים זווית אנכית קבועה, מרוככת בטלפון עומד.
  const v = CMath.toRadians(deg * (a < 1 ? 1.12 : 0.86));
  f.fov = a > 1 ? 2 * Math.atan(Math.tan(v / 2) * a) : v;
  f.near = 0.3;
}
export function applyQuality(viewer, tileset) {
  const q = Q();
  viewer.resolutionScale = q.scale * (isPhone() && devicePixelRatio > 1 ? 1.15 : 1);
  if (!tileset) return;
  tileset.maximumScreenSpaceError = q.sse;
  tileset.cacheBytes = q.cache * 1048576; tileset.maximumCacheOverflowBytes = q.overflow * 1048576;
  tileset.dynamicScreenSpaceError = true; tileset.dynamicScreenSpaceErrorDensity = q.density; tileset.dynamicScreenSpaceErrorFactor = 24;
}

/* creds: { google } או { ion }. בקשת root אחת לכל קריאה, והיא היחידה שנספרת לחיוב אצל Google. */
export async function loadPhotorealistic(viewer, creds, onDead) {
  const q = Q(), opts = {
    maximumScreenSpaceError: q.sse, cacheBytes: q.cache * 1048576, maximumCacheOverflowBytes: q.overflow * 1048576,
    dynamicScreenSpaceError: true, dynamicScreenSpaceErrorDensity: q.density, showCreditsOnScreen: true, enableCollision: false, preloadFlightDestinations: false,
  };
  if (creds.ion) Ion.defaultAccessToken = creds.ion;
  // onlyUsingWithGoogleGeocoder לא מועבר בכוונה: החיפוש במשחק הוא OpenStreetMap, ואסור להצהיר אחרת. ראו CLAUDE.md.
  const tileset = await createGooglePhotorealistic3DTileset(creds.google ? { key: creds.google } : undefined, opts);
  viewer.scene.primitives.add(tileset);
  let good = 0, bad = 0;
  tileset.tileLoad.addEventListener(() => { good++; bad = 0; });
  tileset.tileFailed.addEventListener(e => { console.warn('tile', String(e.message).replace(/key=[^&\s]+/g, 'key=…')); if (++bad >= (good ? 60 : 6)) { bad = -1e9; onDead(e.message); } });
  return tileset;
}
export const eastNorthPoint = (p, h) => Cartesian3.fromDegrees(p[0], p[1], h);
