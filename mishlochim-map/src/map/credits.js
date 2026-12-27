/* הקרדיט של ספק הלוויין, בקובץ נפרד כדי שלא לטעון את MapLibre כשמשתמשים ב-Google */
import { ENV } from '../config.js';
export const isEox = () => /maps\.eox\.at/.test(ENV.satellite);
export const satelliteCredit = () => ENV.satelliteCredit || (isEox() ? 'Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data)' : '');
