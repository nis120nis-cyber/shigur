/* מתאם אופציונלי ל־Google Places / Geocoding בתשלום. כבוי כברירת מחדל ואינו מכיל נתונים.
 *
 * המשחק משתמש ב־OpenStreetMap בלבד. כדי לעבור ל־Google:
 *   1. ב־Google Cloud מפעילים את Places API (New) ואת Geocoding API באותו פרויקט.
 *   2. קוראים ל־registerPlacesProvider(provider) ב־src/main.js לפני boot().
 *   3. provider הוא אובייקט עם שתי פונקציות אסינכרוניות:
 *        search(text)     → [{ title, sub, at: [lng, lat] }]
 *        reverse([lng, lat]) → { road, city, cc }      cc הוא קוד מדינה באותיות קטנות
 *   geocoder.js פונה אליו ראשון, וחוזר ל־OpenStreetMap אם הוא נכשל.
 * תנאי השימוש של Google אוסרים שמירה קבועה של רוב התוכן, ולכן אין לשמור את התוצאות ב־cache.js.
 */
let provider = null;
export function registerPlacesProvider(p) {
  if (p && (typeof p.search !== 'function' || typeof p.reverse !== 'function')) throw new TypeError('provider must implement search() and reverse()');
  provider = p || null;
}
export const placesProvider = () => provider;
